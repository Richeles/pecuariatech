"use client";

import {
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";

type Usuario = {
  id: string;
  nome?: string | null;
  email: string | null;
  created_at: string;
};

type PlanoConcessao =
  | "basico"
  | "profissional"
  | "ultra"
  | "empresarial"
  | "premium_dominus";

type Concessao = {
  id: string;
  plano: string;
  data_inicio: string;
  data_fim: string;
};

const PLANOS: {
  value: PlanoConcessao;
  label: string;
}[] = [
  { value: "basico", label: "Básico" },
  { value: "profissional", label: "Profissional" },
  { value: "ultra", label: "Ultra" },
  { value: "empresarial", label: "Empresarial" },
  { value: "premium_dominus", label: "Premium Dominus" },
];

const ERROS: Record<string, string> = {
  no_session: "Sessão não autenticada.",
  not_admin_master: "Acesso exclusivo do Admin Master.",
  admin_authorization_failed: "Falha na autorização administrativa.",
  invalid_json: "Dados enviados em formato inválido.",
  invalid_user_id: "Selecione um usuário válido.",
  invalid_plan: "Selecione um plano válido.",
  invalid_duration: "A duração deve ser de 15 a 365 dias.",
  target_user_not_found: "Usuário não encontrado.",
  active_concession_exists:
    "Este usuário já possui uma concessão ativa ou agendada.",
  invalid_concession_parameters:
    "Os parâmetros da concessão são inválidos.",
  concession_failed: "Não foi possível criar a concessão.",
  users_query_failed: "Não foi possível carregar os usuários.",
};

function formatarData(valor: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Campo_Grande",
  }).format(new Date(valor));
}

export default function ConcessaoUsuarioClient() {
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [busca, setBusca] = useState("");
  const [userId, setUserId] = useState("");
  const [plano, setPlano] = useState<PlanoConcessao>("basico");
  const [dias, setDias] = useState(15);

  const [carregandoUsuarios, setCarregandoUsuarios] = useState(true);
  const [salvando, setSalvando] = useState(false);

  const [erro, setErro] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [resultado, setResultado] = useState<Concessao | null>(null);

  useEffect(() => {
    let montado = true;

    async function carregarUsuarios() {
      try {
        const response = await fetch("/api/admin/usuarios", {
          cache: "no-store",
          credentials: "same-origin",
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            ERROS[data.error] ??
              "Não foi possível carregar os usuários."
          );
        }

        if (!Array.isArray(data)) {
          throw new Error("Resposta de usuários inválida.");
        }

        if (montado) {
          setUsuarios(data);
        }
      } catch (error) {
        if (montado) {
          setErro(
            error instanceof Error
              ? error.message
              : "Erro ao carregar usuários."
          );
        }
      } finally {
        if (montado) {
          setCarregandoUsuarios(false);
        }
      }
    }

    void carregarUsuarios();

    return () => {
      montado = false;
    };
  }, []);

  const usuariosFiltrados = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase("pt-BR");

    if (!termo) return usuarios;

    return usuarios.filter((usuario) => {
      const nome = usuario.nome ?? "";
      const email = usuario.email ?? "";
      const identificador = usuario.id;

      return [nome, email, identificador].some((valor) =>
        valor.toLocaleLowerCase("pt-BR").includes(termo)
      );
    });
  }, [usuarios, busca]);

  async function concederAcesso(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!userId) {
      setErro("Selecione o usuário beneficiado.");
      return;
    }

    if (!Number.isInteger(dias) || dias < 15 || dias > 365) {
      setErro("Informe uma duração entre 15 e 365 dias.");
      return;
    }

    setSalvando(true);
    setErro("");
    setMensagem("");
    setResultado(null);

    try {
      const response = await fetch("/api/admin/usuarios", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          user_id: userId,
          plano,
          dias,
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          ERROS[data.error] ??
            `Falha ao conceder acesso (HTTP ${response.status}).`
        );
      }

      setResultado(data.concessao);
      setMensagem("Concessão gratuita criada com sucesso.");
    } catch (error) {
      setErro(
        error instanceof Error
          ? error.message
          : "Falha de comunicação com o servidor."
      );
    } finally {
      setSalvando(false);
    }
  }

  return (
    <section className="rounded-xl border border-emerald-300 bg-white p-6 text-[#173222] shadow-sm">
      <div className="mb-5">
        <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">
          Acesso gratuito individual
        </p>

        <h2 className="mt-2 text-xl font-bold text-[#173222]">
          Conceder gratuidade
        </h2>

        <p className="mt-1 text-sm text-gray-600">
          Liberação temporária vinculada a um usuário e a um plano,
          sem gerar cobrança no Mercado Pago.
        </p>
      </div>

      <form onSubmit={concederAcesso} className="space-y-4">
        <div>
          <label
            htmlFor="concessao-busca"
            className="mb-2 block text-sm font-semibold text-gray-700"
          >
            Localizar produtor por nome, e-mail ou UUID
          </label>

          <input
            id="concessao-busca"
            type="search"
            value={busca}
            onChange={(event) => {
              setBusca(event.target.value);
              setUserId("");
            }}
            placeholder="Digite o nome, e-mail ou UUID do produtor"
            disabled={carregandoUsuarios || salvando}
            className="w-full rounded-lg border border-gray-300 bg-white p-3 text-sm text-[#173222] placeholder:text-gray-500 caret-[#173222] outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20"
          />
        </div>

        <div>
          <label
            htmlFor="concessao-usuario"
            className="mb-2 block text-sm font-semibold text-gray-700"
          >
            Usuário beneficiado
          </label>

          <select
            id="concessao-usuario"
            value={userId}
            onChange={(event) => setUserId(event.target.value)}
            required
            disabled={carregandoUsuarios || salvando}
            className="w-full rounded-lg border border-gray-300 bg-white p-3 text-sm text-[#173222] outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 [color-scheme:light]"
          >
            <option value="">
              {carregandoUsuarios
                ? "Carregando usuários..."
                : "Selecione um usuário"}
            </option>

            {usuariosFiltrados.map((usuario) => (
              <option key={usuario.id} value={usuario.id}>
                {usuario.nome ? `${usuario.nome} — ` : ""}{usuario.email ?? "Sem e-mail"} — {usuario.id.slice(0, 8)}
              </option>
            ))}
          </select>

          {!carregandoUsuarios && usuariosFiltrados.length === 0 && (
            <p className="mt-2 text-xs text-amber-700">
              Nenhum usuário encontrado para essa pesquisa.
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="concessao-plano"
            className="mb-2 block text-sm font-semibold text-gray-700"
          >
            Plano a conceder
          </label>

          <select
            id="concessao-plano"
            value={plano}
            onChange={(event) =>
              setPlano(event.target.value as PlanoConcessao)
            }
            disabled={salvando}
            className="w-full rounded-lg border border-gray-300 bg-white p-3 text-sm"
          >
            {PLANOS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="concessao-dias"
            className="mb-2 block text-sm font-semibold text-gray-700"
          >
            Duração da gratuidade em dias
          </label>

          <input
            id="concessao-dias"
            type="number"
            min={15}
            max={365}
            step={1}
            required
            value={dias}
            onChange={(event) => setDias(Number(event.target.value))}
            disabled={salvando}
            className="w-full rounded-lg border border-gray-300 bg-white p-3 text-sm"
          />

          <p className="mt-1 text-xs text-gray-500">
            Mínimo de 15 dias e máximo de 365 dias.
          </p>
        </div>

        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <p>
            Desconto da concessão: <strong>100%</strong>
          </p>
          <p>
            Tipo: <strong>Gratuidade individual</strong>
          </p>
          <p>
            Cobrança no Mercado Pago: <strong>Não será criada</strong>
          </p>
        </div>

        <button
          type="submit"
          disabled={
            salvando ||
            carregandoUsuarios ||
            usuarios.length === 0 ||
            !userId
          }
          className="w-full rounded-lg bg-[#173222] px-5 py-3 font-semibold text-white transition hover:bg-[#244b34] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {salvando ? "Processando concessão..." : "Conceder acesso gratuito"}
        </button>
      </form>

      {erro && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {erro}
        </div>
      )}

      {mensagem && resultado && (
        <div
          role="status"
          className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
        >
          <strong>{mensagem}</strong>

          <p className="mt-2">Plano: {resultado.plano}</p>
          <p>Início: {formatarData(resultado.data_inicio)}</p>
          <p>Término: {formatarData(resultado.data_fim)}</p>

          <p className="mt-2 break-all text-xs">
            Registro: {resultado.id}
          </p>
        </div>
      )}
    </section>
  );
}