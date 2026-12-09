import sys
import types
import unittest
from unittest.mock import patch

# PersistenceMotor is tested with an in-memory Supabase double.
# This prevents credentials, network access and real database writes.
supabase_stub = types.ModuleType("supabase_client")
supabase_stub.supabase = None
sys.modules["supabase_client"] = supabase_stub

from core.omega.motors import persistence as persistence_module


class FakeCenter:
    def __init__(self, values):
        self.values = dict(values)

    def read(self, key, default=None):
        return self.values.get(key, default)

    def publish(self, key, value, **kwargs):
        self.values[key] = value


class FakeQuery:
    def __init__(self, client, table):
        self.client = client
        self.table_name = table
        self.operation = None
        self.filters = {}
        self.ids = []
        self.payload = None

    def select(self, _columns):
        # PostgREST 0.13 não permite .select() depois de iniciar um INSERT.
        if self.operation == "insert":
            raise AttributeError(
                "'SyncQueryRequestBuilder' object has no attribute 'select'"
            )
        if self.operation is None:
            self.operation = "select"
        self.columns = _columns
        return self

    def eq(self, column, value):
        self.filters[column] = value
        return self

    def in_(self, column, values):
        if column == "id":
            self.ids = [str(value) for value in values]
        return self

    def upsert(self, payload, **_kwargs):
        self.operation = "upsert"
        self.payload = payload
        return self

    def insert(self, payload):
        self.operation = "insert"
        self.payload = payload
        return self

    def single(self):
        self.single_result = True
        return self

    def execute(self):
        rows = self.client.rows.setdefault(self.table_name, [])

        if self.operation == "select":
            selected = []
            columns = [
                column.strip()
                for column in str(getattr(self, "columns", "id")).split(",")
                if column.strip()
            ]
            for row in rows:
                if any(row.get(column) != value for column, value in self.filters.items()):
                    continue
                if self.ids and str(row.get("id")) not in self.ids:
                    continue
                selected.append({
                    column: str(row.get(column)) if column == "id" and row.get(column) is not None else row.get(column)
                    for column in columns
                })
            return types.SimpleNamespace(data=selected)

        if self.operation == "insert":
            records = self.payload if isinstance(self.payload, list) else [self.payload]
            inserted = []
            for record in records:
                stored = dict(record)
                if not stored.get("id"):
                    stored["id"] = f"fake-{self.table_name}-{len(rows) + 1}"
                rows.append(stored)
                inserted.append(stored)
            data = inserted[0] if getattr(self, "single_result", False) else inserted
            return types.SimpleNamespace(data=data)

        if self.operation != "upsert":
            raise AssertionError(f"Operação inesperada: {self.operation}")

        self.client.upsert_calls[self.table_name] = (
            self.client.upsert_calls.get(self.table_name, 0) + 1
        )

        if self.client.fail_before_commit_once:
            self.client.fail_before_commit_once = False
            raise RuntimeError("socket timeout before commit")

        records = self.payload if isinstance(self.payload, list) else [self.payload]
        for record in records:
            if self.table_name == "animais":
                brinco = str(record.get("brinco") or "").strip().casefold()
                conflict = next(
                    (
                        row for row in rows
                        if str(row.get("brinco") or "").strip().casefold() == brinco
                        and str(row.get("id")) != str(record.get("id"))
                    ),
                    None,
                )
                if conflict:
                    raise RuntimeError(
                        '23505 duplicate key value violates unique constraint "animais_brinco_key"'
                    )

            same_id = next(
                (row for row in rows if str(row.get("id")) == str(record.get("id"))),
                None,
            )
            if not same_id:
                rows.append(dict(record))

        if self.client.fail_after_commit_once:
            self.client.fail_after_commit_once = False
            raise RuntimeError("socket timeout after commit")

        return types.SimpleNamespace(data=[])


class FakeSupabase:
    def __init__(self):
        self.rows = {"movimentacoes": [], "animais": [], "engorda": [], "pastagem": [], "piquetes": []}
        self.upsert_calls = {}
        self.fail_before_commit_once = False
        self.fail_after_commit_once = False

    def table(self, table_name):
        return FakeQuery(self, table_name)


class PersistenceMotorTests(unittest.TestCase):
    USER_ID = "11111111-1111-4111-8111-111111111111"

    def center(self, tipo, canonical, conteudo=b"fixture-file-v1", beneficios=None):
        if beneficios is None:
            beneficios = {
                "financeiro": True,
                "rebanho": True,
                "pastagem": False,
                "engorda_base": False,
            }
        return FakeCenter({
            "canonical_model": canonical,
            "tipo": tipo,
            "user_id": self.USER_ID,
            "conteudo": conteudo,
            "beneficios": beneficios,
        })

    def test_financeiro_reenvio_do_mesmo_arquivo_nao_duplica(self):
        fake = FakeSupabase()
        motor = persistence_module.PersistenceMotor()
        canonical = [{
            "descricao": "Venda de bovinos",
            "tipo": "receita",
            "valor": 1500.00,
            "categoria": "Venda",
            "data_lancamento": "2026-12-01",
        }]

        with patch.object(persistence_module, "supabase", fake):
            first = self.center("financeiro", canonical)
            motor.execute(first)
            self.assertEqual(first.read("persistence.status"), "done")
            self.assertEqual(first.read("inseridos"), 1)
            self.assertEqual(len(fake.rows["movimentacoes"]), 1)

            second = self.center("financeiro", canonical)
            motor.execute(second)
            self.assertEqual(second.read("persistence.status"), "done")
            self.assertEqual(second.read("persistence.reutilizados"), 1)
            self.assertEqual(second.read("persistence.novos_confirmados"), 0)
            self.assertEqual(len(fake.rows["movimentacoes"]), 1)
            self.assertEqual(fake.upsert_calls.get("movimentacoes", 0), 1)

    def test_rebanho_isola_brinco_duplicado_global_e_persiste_os_demais(self):
        fake = FakeSupabase()
        fake.rows["animais"].append({
            "id": "22222222-2222-4222-8222-222222222222",
            "user_id": "33333333-3333-4333-8333-333333333333",
            "brinco": "BRINCO-OCUPADO",
        })
        canonical = [
            {"brinco": "BRINCO-OCUPADO", "lote": "A", "peso_entrada": 400},
            {"brinco": "BRINCO-LIVRE", "lote": "A", "peso_entrada": 410},
        ]
        center = self.center("rebanho", canonical)

        with patch.object(persistence_module, "supabase", fake):
            persistence_module.PersistenceMotor().execute(center)

        self.assertEqual(center.read("persistence.status"), "partial")
        self.assertEqual(center.read("inseridos"), 1)
        self.assertEqual(center.read("erros"), 1)
        self.assertEqual(len(fake.rows["animais"]), 2)
        self.assertEqual(fake.rows["animais"][0]["user_id"], "33333333-3333-4333-8333-333333333333")
        self.assertEqual(fake.rows["animais"][1]["brinco"], "BRINCO-LIVRE")
        self.assertNotIn("33333333-3333-4333-8333-333333333333", str(center.read("persistence.errors")))

    def test_engorda_reimportada_com_outro_arquivo_reutiliza_lote_existente(self):
        fake = FakeSupabase()
        fake.rows["engorda"].append({
            "id": "44444444-4444-4444-8444-444444444444",
            "user_id": self.USER_ID,
            "lote": "Lote A",
            "peso_inicial": 350,
        })
        center = self.center(
            "engorda",
            [{
                "lote": "Lote A",
                "peso_inicial": 350,
                "peso_final": 410,
                "gmd": 1.2,
            }],
            conteudo=b"outro-arquivo-com-o-mesmo-lote",
            beneficios={
                "financeiro": True,
                "rebanho": True,
                "pastagem": True,
                "engorda_base": True,
            },
        )

        with patch.object(persistence_module, "supabase", fake):
            persistence_module.PersistenceMotor().execute(center)

        self.assertEqual(center.read("persistence.status"), "done")
        self.assertEqual(center.read("inseridos"), 1)
        self.assertEqual(center.read("persistence.reutilizados"), 1)
        self.assertEqual(center.read("persistence.novos_confirmados"), 0)
        self.assertEqual(fake.upsert_calls.get("engorda", 0), 0)
        self.assertEqual(len(fake.rows["engorda"]), 1)
        self.assertEqual(fake.rows["engorda"][0]["peso_inicial"], 350)

    def test_beneficio_ausente_bloqueia_persistencia(self):
        fake = FakeSupabase()
        center = self.center(
            "financeiro",
            [{"descricao": "Teste", "tipo": "receita", "valor": 10, "data_lancamento": "2026-12-01"}],
            beneficios={"financeiro": False, "rebanho": True},
        )

        with patch.object(persistence_module, "supabase", fake):
            persistence_module.PersistenceMotor().execute(center)

        self.assertEqual(center.read("persistence.status"), "blocked")
        self.assertEqual(center.read("inseridos"), 0)
        self.assertEqual(fake.upsert_calls, {})
        self.assertEqual(fake.rows["movimentacoes"], [])

    def test_timeout_apos_commit_e_confirmado_sem_segundo_upsert(self):
        fake = FakeSupabase()
        fake.fail_after_commit_once = True
        center = self.center(
            "financeiro",
            [{"descricao": "Venda", "tipo": "receita", "valor": 20, "data_lancamento": "2026-12-02"}],
        )

        with patch.object(persistence_module, "supabase", fake):
            persistence_module.PersistenceMotor().execute(center)

        self.assertEqual(center.read("persistence.status"), "done")
        self.assertEqual(center.read("inseridos"), 1)
        self.assertEqual(len(fake.rows["movimentacoes"]), 1)
        self.assertEqual(fake.upsert_calls.get("movimentacoes"), 1)

    def test_timeout_sem_confirmacao_marca_unknown_sem_retry(self):
        fake = FakeSupabase()
        fake.fail_before_commit_once = True
        center = self.center(
            "financeiro",
            [{"descricao": "Venda", "tipo": "receita", "valor": 20, "data_lancamento": "2026-12-03"}],
        )

        with patch.object(persistence_module, "supabase", fake):
            persistence_module.PersistenceMotor().execute(center)

        self.assertEqual(center.read("persistence.status"), "unknown")
        self.assertEqual(center.read("inseridos"), 0)
        self.assertEqual(fake.rows["movimentacoes"], [])
        self.assertEqual(fake.upsert_calls.get("movimentacoes"), 1)
        self.assertIn("não reenvie automaticamente", center.read("persistence.block_reason").lower())


    def test_pastagem_e_piquete_sao_persistidos_com_vinculo_e_titularidade(self):
        fake = FakeSupabase()
        center = self.center(
            "pastagem",
            [
                {
                    "tipo_registro": "pastagem",
                    "nome": "Pasto Norte",
                    "area": 18.5,
                    "tipo_forragem": "Brachiaria brizantha",
                },
                {
                    "tipo_registro": "piquete",
                    "pastagem_nome": "Pasto Norte",
                    "numero": 1,
                    "nome": "Piquete Norte 01",
                    "area_ha": 4.5,
                    "capacidade_ua": 12,
                },
            ],
            beneficios={
                "financeiro": True,
                "rebanho": True,
                "pastagem": True,
                "engorda_base": True,
            },
        )

        with patch.object(persistence_module, "supabase", fake):
            persistence_module.PersistenceMotor().execute(center)

        self.assertEqual(center.read("persistence.status"), "done")
        self.assertEqual(center.read("inseridos"), 2)
        self.assertEqual(center.read("persistence.novos_confirmados"), 2)
        self.assertEqual(len(fake.rows["pastagem"]), 1)
        self.assertEqual(len(fake.rows["piquetes"]), 1)

        parent = fake.rows["pastagem"][0]
        paddock = fake.rows["piquetes"][0]
        self.assertEqual(parent["user_id"], self.USER_ID)
        self.assertEqual(paddock["user_id"], self.USER_ID)
        self.assertEqual(paddock["pastagem_id"], parent["id"])
        self.assertEqual(paddock["numero"], 1)



if __name__ == "__main__":
    unittest.main()
