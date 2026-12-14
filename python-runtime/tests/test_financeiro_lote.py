import unittest

from pydantic import TypeAdapter, ValidationError

from core.nutricao.financeiro_lote import LancamentosLote, LancamentoLote, calcular_financeiro_lote


class FinanceiroLoteTest(unittest.TestCase):
    def test_motor_pi_consolida_os_lancamentos_com_precisao(self):
        lancamentos = [
            LancamentoLote(tipo="receita", valor="1250.10"),
            LancamentoLote(tipo="despesa", valor="320.90"),
            LancamentoLote(tipo="despesa", valor="179.20"),
        ]
        self.assertEqual(calcular_financeiro_lote(lancamentos), {
            "receitas_rs": "1250.10",
            "custos_despesas_rs": "500.10",
            "resultado_rs": "750.00",
            "margem_pct": "60.00",
        })

    def test_margem_fica_indisponivel_sem_receita_e_despesa(self):
        resultado = calcular_financeiro_lote([LancamentoLote(tipo="despesa", valor="19.99")])
        self.assertEqual(resultado["custos_despesas_rs"], "19.99")
        self.assertIsNone(resultado["receitas_rs"])
        self.assertIsNone(resultado["resultado_rs"])
        self.assertIsNone(resultado["margem_pct"])

    def test_limite_e_natureza_do_payload(self):
        adapter = TypeAdapter(LancamentosLote)
        with self.assertRaises(ValidationError):
            adapter.validate_python([{"tipo": "assinatura", "valor": "10.00"}])
        with self.assertRaises(ValidationError):
            adapter.validate_python([{"tipo": "receita", "valor": "1.00"}] * 501)
