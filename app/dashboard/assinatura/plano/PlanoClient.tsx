
"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/app/lib/supabase-browser";

const supabase = createClient();

type Periodo = "mensal" | "trimestral" | "anual";

type PlanoId =
  | "basico"
  | "profissional"
  | "ultra"
  | "empresarial"
  | "dominus";

type PrecoPlano = {
  plano_codigo: string;
  preco_mensal: number | string | null;
  preco_trimestral: number | string | null;
  preco_anual: number | string | null;
};

type Plano = {
  id: PlanoId;
  codigoPreco: string;
  codigoCheckout: string;
  nome: string;
  descricao: string;
};

type Precos = Record<
  string,
  Partial<Record<Periodo, number>>
>;

type StatusAssinatura = {
  ativo?: boolean;
  plano?: string;
  origem?: string | null;
  dias_restantes?: number;
  assinatura_paga_ativa?: boolean;
  is_admin?: boolean;
};

type UpgradeQuote = {
  upgrade_id: string;
  requires_payment: boolean;
  init_point: string | null;
  quote: {
    plano_atual: string;
    plano_novo: string;
    periodo: Periodo;
    dias_restantes: number;
    credito_utilizado: number;
    valor_destino_proporcional: number;
    valor_a_pagar: number;
    desconto_percentual: number;
    data_fim: string;
    expira_em: string;
  };
};

const PLANOS: Plano[] = [
  {
    id: "basico",
    codigoPreco: "basico",
    codigoCheckout: "basico",
    nome: "Básico",
    descricao:
      "Dashboard simples e intuitivo, controle básico de rebanho, controle essencial de pastagem e relatório mensal automático.",
  },
  {
    id: "profissional",
    codigoPreco: "profissional",
    codigoCheckout: "profissional",
    nome: "Profissional",
    descricao:
      "Relatórios avançados, exportação Excel, indicadores financeiros e alertas inteligentes.",
  },
  {
    id: "ultra",
    codigoPreco: "ultra",
    codigoCheckout: "ultra",
    nome: "Ultra",
    descricao:
      "IA operacional, análises avançadas, alertas estratégicos e motor analítico.",
  },
  {
    id: "empresarial",
    codigoPreco: "empresarial",
    codigoCheckout: "empresarial",
    nome: "Empresarial",
    descricao:
      "Gestão de equipes, governança operacional, relatórios personalizados e multioperações.",
  },
  {
    id: "dominus",
    codigoPreco: "premium_dominus",
    codigoCheckout: "premium_dominus",
    nome: "Dominus 360°",
    descricao:
      "CFO Autônomo, IA preditiva, relatórios financeiros e suporte prioritário.",
  },
];

const PERIODOS: {
  id: Periodo;
  nome: string;
  descricao: string;
}[] = [
  {
    id: "mensal",
    nome: "Mensal",
    descricao: "Pagamento mensal",
  },
  {
    id: "trimestral",
    nome: "Trimestral",
    descricao: "Pagamento a cada 3 meses",
  },
  {
    id: "anual",
    nome: "Anual",
    descricao: "Pagamento anual",
  },
];

const ORDEM_PLANOS = PLANOS.map((p) => p.id);

function normalizarPlano(valor?: string | null): PlanoId | "master" | null {
  const plano = String(valor ?? "")
    .trim()
    .toLowerCase();

  if (plano === "premium_dominus") return "dominus";
  if (plano === "master") return "master";

  if (ORDEM_PLANOS.includes(plano as PlanoId)) {
    return plano as PlanoId;
  }

  return null;
}

function formatarMoeda(valor: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(valor);
}

function extrairPreco(valor: unknown): number | null {
  const numero = Number(valor);

  if (!Number.isFinite(numero) || numero <= 0) {
    return null;
  }

  return numero;
}

export default function PlanoClient() {
  const [loading, setLoading] = useState<string | null>(null);

  const [user, setUser] = useState<{ id: string } | null>(null);

  const [planoAtual, setPlanoAtual] = useState<
    PlanoId | "master" | null
  >(null);

  const [periodo, setPeriodo] = useState<Periodo>("mensal");

  const [precos, setPrecos] = useState<Precos>({});

  const [precosCarregando, setPrecosCarregando] = useState(true);

  const [precosErro, setPrecosErro] = useState("");

  const [statusPronto, setStatusPronto] = useState(false);

  const [statusErro, setStatusErro] = useState("");

  const [assinaturaPagaAtiva, setAssinaturaPagaAtiva] =
    useState(false);

  const [origemAcesso, setOrigemAcesso] = useState<string | null>(null);

  const [adminMaster, setAdminMaster] = useState(false);

  const [mensagem, setMensagem] = useState("");
  const [upgradeQuote, setUpgradeQuote] = useState<UpgradeQuote | null>(null);

  // =====================================================
  // AUTENTICAÇÃO
  // X -> Z
  // =====================================================

  useEffect(() => {
    let ativo = true;

    async function carregarUsuario() {
      try {
        const { data, error } = await supabase.auth.getUser();

        if (error) throw error;

        if (ativo) {
          setUser(data.user ? { id: data.user.id } : null);
        }
      } catch (error) {
        console.error("[PLANOS][AUTH]", error);

        if (ativo) {
          setUser(null);
        }
      }
    }

    void carregarUsuario();

    return () => {
      ativo = false;
    };
  }, []);

  // =====================================================
  // PREÇOS OFICIAIS
  // Y -> planos_precos
  // =====================================================

  useEffect(() => {
    let ativo = true;

    async function carregarPrecos() {
      try {
        setPrecosCarregando(true);
        setPrecosErro("");

        const { data, error } = await supabase
          .from("planos_precos")
          .select(
            "plano_codigo, preco_mensal, preco_trimestral, preco_anual"
          )
          .eq("ativo", true);

        if (error) {
          throw error;
        }

        const mapa: Precos = {};

        for (const registro of (data ?? []) as PrecoPlano[]) {
          const codigo = registro.plano_codigo;

          mapa[codigo] = {
            mensal: extrairPreco(registro.preco_mensal) ?? undefined,
            trimestral:
              extrairPreco(registro.preco_trimestral) ?? undefined,
            anual: extrairPreco(registro.preco_anual) ?? undefined,
          };
        }

        if (ativo) {
          setPrecos(mapa);
        }
      } catch (error) {
        console.error("[PLANOS][PREÇOS]", error);

        if (ativo) {
          setPrecosErro(
            "Não foi possível consultar os preços oficiais. Tente novamente."
          );
        }
      } finally {
        if (ativo) {
          setPrecosCarregando(false);
        }
      }
    }

    void carregarPrecos();

    return () => {
      ativo = false;
    };
  }, []);

  // =====================================================
  // STATUS DA ASSINATURA
  // Z -> Y
  // =====================================================

  useEffect(() => {
    if (!user?.id) return;

    let ativo = true;

    async function carregarPlanoAtual() {
      try {
        setStatusPronto(false);
        setStatusErro("");

        const res = await fetch(
          `/api/assinaturas/status?ts=${Date.now()}`,
          {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store",
          }
        );

        if (!res.ok) {
          throw new Error("Falha ao consultar a assinatura.");
        }

        const data: StatusAssinatura = await res.json();

        if (!ativo) return;

        const plano = normalizarPlano(data.plano);

        setPlanoAtual(plano);

        setAssinaturaPagaAtiva(
          data.assinatura_paga_ativa === true
        );

        setOrigemAcesso(data.origem ?? null);

        setAdminMaster(
          data.is_admin === true || plano === "master"
        );

        setStatusPronto(true);
      } catch (error) {
        console.error("[PLANOS][STATUS]", error);

        if (ativo) {
          setStatusErro(
            "Não foi possível confirmar seu plano atual. Nenhuma cobrança será iniciada."
          );
          setStatusPronto(false);
        }
      }
    }

    void carregarPlanoAtual();

    return () => {
      ativo = false;
    };
  }, [user]);

  // =====================================================
  // CONSULTA DO PREÇO SELECIONADO
  // =====================================================

  function obterPreco(plano: Plano): number | null {
    const tabela = precos[plano.codigoPreco];

    if (!tabela) return null;

    return tabela[periodo] ?? null;
  }

  const planoAtualInfo = PLANOS.find(
    (p) => p.id === planoAtual
  );

  const indiceAtual = planoAtual
    ? ORDEM_PLANOS.indexOf(planoAtual as PlanoId)
    : -1;

  const planoRecomendado =
    !adminMaster
      ? indiceAtual === -1
        ? "basico"
        : ORDEM_PLANOS[indiceAtual + 1] ?? null
      : null;

  // =====================================================
  // CHECKOUT CANÔNICO
  // X -> API -> MERCADO PAGO
  // =====================================================

  async function handleAssinar(plano: Plano) {
    if (!user) {
      window.alert("Faça login para contratar um plano.");
      window.location.href = "/pt/login";
      return;
    }

    if (!statusPronto || statusErro) {
      setMensagem(
        "Não foi possível confirmar sua assinatura atual. Tente novamente."
      );
      return;
    }

    if (adminMaster) {
      setMensagem(
        "Sua conta possui acesso administrativo Master. Não é necessário contratar outro plano."
      );
      return;
    }

    if (planoAtual === plano.id) {
      setMensagem("Este já é o seu plano atual.");
      return;
    }

    if (assinaturaPagaAtiva) {
      const indiceDestino = ORDEM_PLANOS.indexOf(plano.id);
      if (indiceAtual < 0 || indiceDestino <= indiceAtual) {
        setMensagem("A migração proporcional está disponível somente para um plano superior. A redução de plano não está habilitada nesta etapa.");
        return;
      }

      setLoading(plano.id);
      setMensagem("");
      setUpgradeQuote(null);

      try {
        const res = await fetch("/api/assinaturas/upgrade", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ novo_plano: plano.codigoCheckout }),
        });

        const data = await res.json().catch(() => null);
        if (!res.ok || data?.ok !== true) {
          throw new Error(
            data?.message ||
            data?.error ||
            "Não foi possível calcular a migração proporcional."
          );
        }

        if (
          typeof data.upgrade_id !== "string" ||
          !data.upgrade_id ||
          !data.quote ||
          typeof data.requires_payment !== "boolean" ||
          (data.requires_payment && (typeof data.init_point !== "string" || !data.init_point))
        ) {
          throw new Error("A cotação de migração retornou dados incompletos.");
        }

        setUpgradeQuote(data as UpgradeQuote);
      } catch (error) {
        console.error("[PLANOS][UPGRADE]", error);
        setMensagem(
          error instanceof Error
            ? error.message
            : "Erro ao preparar a migração. Nenhuma alteração foi aplicada."
        );
      } finally {
        setLoading(null);
      }
      return;
    }

    const preco = obterPreco(plano);

    if (preco === null) {
      setMensagem(
        "O preço deste plano e período não está disponível. Nenhuma cobrança foi iniciada."
      );
      return;
    }

    setLoading(plano.id);
    setMensagem("");

    try {
      const res = await fetch("/api/checkout/preference", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
        },
        // O servidor identifica o usuário pela sessão SSR.
        // O cliente não envia user_id, email ou preço.
        body: JSON.stringify({
          plano: plano.codigoCheckout,
          periodo,
        }),
      });

      const data = await res.json().catch(() => null);

      if (
        !res.ok ||
        data?.ok !== true ||
        typeof data?.init_point !== "string" ||
        !data.init_point
      ) {
        const detalhe =
          data?.message ||
          data?.error ||
          data?.detalhe ||
          "Não foi possível criar o checkout.";

        throw new Error(detalhe);
      }

      window.location.assign(data.init_point);
    } catch (error) {
      console.error("[PLANOS][CHECKOUT]", error);

      setMensagem(
        error instanceof Error
          ? error.message
          : "Erro ao iniciar pagamento. Tente novamente."
      );

      setLoading(null);
    }
  }

  async function confirmarUpgradeComCredito() {
    if (!upgradeQuote || upgradeQuote.requires_payment) return;

    setLoading(upgradeQuote.quote.plano_novo);
    setMensagem("");

    try {
      const response = await fetch("/api/assinaturas/upgrade", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirm_upgrade_id: upgradeQuote.upgrade_id,
        }),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok || data?.ok !== true || data?.upgraded_without_charge !== true) {
        throw new Error(
          data?.message ||
          data?.error ||
          "Não foi possível confirmar a evolução sem cobrança."
        );
      }

      setUpgradeQuote(null);
      window.location.reload();
    } catch (error) {
      console.error("[PLANOS][UPGRADE_CONFIRM]", error);
      setMensagem(
        error instanceof Error
          ? error.message
          : "A evolução não foi confirmada. Seu plano atual permanece ativo."
      );
    } finally {
      setLoading(null);
    }
  }

  // =====================================================
  // INTERFACE
  // =====================================================

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0F2A1A] via-[#1A3F2A] to-[#0F2A1A] p-4 md:p-8">
      <div className="max-w-7xl mx-auto">

        {/* CABEÇALHO */}

        <div className="text-center mb-10">
          <h1 className="text-3xl md:text-5xl font-black text-white mb-4">
            Escolha o Plano Ideal
          </h1>

          <p className="text-[#A7F3D0]/60 max-w-2xl mx-auto">
            {assinaturaPagaAtiva
              ? "Evolua para um plano superior com crédito proporcional do ciclo já pago."
              : "Evolua sua propriedade com os recursos da PecuariaTech. Escolha o plano e o período de contratação."}
          </p>

          {planoAtualInfo && (
            <p className="mt-3 text-sm text-[#34D399]">
              Plano atual:{" "}
              <span className="font-bold uppercase">
                {planoAtualInfo.nome}
              </span>

              {!assinaturaPagaAtiva && obterPreco(planoAtualInfo) !== null && (
                <span>
                  {" – "}
                  {formatarMoeda(obterPreco(planoAtualInfo)!)}
                  {" / "}
                  {periodo}
                </span>
              )}
            </p>
          )}

          {adminMaster && (
            <div className="mt-5 rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-4 text-emerald-300">
              Sua conta possui acesso administrativo Admin Master.
            </div>
          )}

          {origemAcesso === "concessao_gratuita" && (
            <div className="mt-5 rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-4 text-sm text-emerald-200">
              Seu plano atual foi concedido gratuitamente.
              A contratação de outro plano utilizará o preço integral
              selecionado. A gratuidade não gera crédito financeiro.
            </div>
          )}

          {assinaturaPagaAtiva && (
            <div className="mt-5 rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-4 text-sm text-emerald-100">
              Sua assinatura paga está ativa. Escolha um plano superior para solicitar uma cotação proporcional calculada no servidor. O ciclo e a data final são preservados; o novo plano só é ativado após confirmação do pagamento. Históricos antigos, ciclos acumulados ou pagamentos com reembolso ficam bloqueados para conferência, sem cobrança automática.
            </div>
          )}

          {mensagem && (
            <div
              role="alert"
              className="mt-5 rounded-xl border border-red-400/30 bg-red-400/10 p-4 text-sm text-red-200"
            >
              {mensagem}
            </div>
          )}
        </div>

        {/* SELEÇÃO DO PERÍODO */}

        {!assinaturaPagaAtiva ? (
          <div className="max-w-3xl mx-auto mb-10">
            <h2 className="text-center text-white font-bold mb-4">
              Escolha o período de contratação
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {PERIODOS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setPeriodo(item.id);
                    setMensagem("");
                  }}
                  disabled={loading !== null}
                  aria-pressed={periodo === item.id}
                  className={`rounded-xl border p-4 text-center transition ${
                    periodo === item.id
                      ? "border-[#34D399] bg-[#34D399]/15 ring-2 ring-[#34D399]/30"
                      : "border-[#34D399]/20 bg-[#1A3F2A]/50 hover:border-[#34D399]/50"
                  }`}
                >
                  <span
                    className={`block font-bold ${
                      periodo === item.id
                        ? "text-[#34D399]"
                        : "text-white"
                    }`}
                  >
                    {item.nome}
                  </span>

                  <span className="block text-xs text-[#A7F3D0]/50 mt-1">
                    {item.descricao}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto mb-10 max-w-3xl rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-4 text-center text-sm text-emerald-100">
            O período mensal, trimestral ou anual será identificado pelo pagamento vigente e preservado na migração.
          </div>
        )}

        {/* PLANOS */}

        {precosErro && (
          <div
            role="alert"
            className="mb-6 rounded-xl border border-red-400/30 bg-red-400/10 p-4 text-center text-red-200"
          >
            {precosErro}
          </div>
        )}

        {precosCarregando ? (
          <div className="text-center text-[#A7F3D0]/70 py-12">
            Consultando preços oficiais...
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-6">
            {PLANOS.map((p) => {
              const isActive = planoAtual === p.id;

              const indicePlano = ORDEM_PLANOS.indexOf(p.id);
              const podeUpgrade =
                assinaturaPagaAtiva &&
                indiceAtual >= 0 &&
                indicePlano > indiceAtual;

              const isRecommended =
                planoRecomendado === p.id;

              const preco = obterPreco(p);

              const indisponivel = preco === null;

              const bloqueado =
                loading !== null ||
                !user ||
                !statusPronto ||
                !!statusErro ||
                adminMaster ||
                (assinaturaPagaAtiva && !podeUpgrade) ||
                indisponivel;

              return (
                <div
                  key={p.id}
                  className={`relative rounded-2xl border p-6 shadow-xl transition-all duration-200 hover:scale-[1.02] ${
                    isActive
                      ? "border-[#34D399] bg-[#1A3F2A]/80 ring-2 ring-[#34D399]/50"
                      : isRecommended
                        ? "border-amber-400/70 bg-[#1A3F2A]/80"
                        : "border-[#34D399]/20 bg-[#1A3F2A]/60 hover:border-[#34D399]/40"
                  }`}
                >
                  {isRecommended && (
                    <span className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-amber-400 px-3 py-1 text-xs font-bold text-[#0F2A1A]">
                      Recomendado
                    </span>
                  )}

                  <h2 className="text-2xl font-bold text-white">
                    {p.nome}
                  </h2>

                  <p className="text-[#A7F3D0]/60 text-sm mt-2 min-h-24">
                    {p.descricao}
                  </p>

                  <div className="my-4">
                    {assinaturaPagaAtiva ? (
                      <div className="min-h-14">
                        <span className="block text-sm font-bold text-emerald-300">
                          {isActive
                            ? "Plano vigente"
                            : podeUpgrade
                              ? "Cotação proporcional"
                              : "Indisponível nesta etapa"}
                        </span>
                        {podeUpgrade && (
                          <span className="mt-1 block text-xs leading-relaxed text-[#A7F3D0]/60">
                            Crédito calculado pelo pagamento e pelos dias restantes
                          </span>
                        )}
                      </div>
                    ) : preco !== null ? (
                      <>
                        <span className="text-3xl font-bold text-white">
                          {formatarMoeda(preco)}
                        </span>
                        <span className="text-[#A7F3D0]/50 text-xs ml-1">
                          / {periodo}
                        </span>
                      </>
                    ) : (
                      <span className="text-sm text-amber-300">
                        Preço indisponível
                      </span>
                    )}
                  </div>

                  {isActive ? (
                    <button
                      disabled
                      className="w-full py-3 rounded-xl bg-[#34D399]/20 text-[#34D399] font-bold cursor-default border border-[#34D399]/30"
                    >
                      ✓ Plano Atual
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleAssinar(p)}
                      disabled={bloqueado}
                      className={`w-full py-3 rounded-xl font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                        isRecommended
                          ? "bg-[#FBBF24] text-[#0F2A1A] hover:bg-[#F59E0B]"
                          : "bg-[#34D399] text-[#0F2A1A] hover:bg-[#10B981]"
                      }`}
                    >
                      {loading === p.id
                        ? assinaturaPagaAtiva
                          ? "⏳ Calculando crédito..."
                          : "⏳ Processando..."
                        : assinaturaPagaAtiva
                          ? podeUpgrade
                            ? "Evoluir com crédito"
                            : "Redução indisponível nesta etapa"
                          : isRecommended
                            ? "⬆ Evoluir para este plano"
                            : "Escolher este plano"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* RODAPÉ */}

        <div className="mt-12 text-center text-xs text-[#A7F3D0]/40 space-y-2">
          <p>
            Os preços são consultados na tabela oficial de planos da PecuariaTech.
          </p>

          <p>
            {assinaturaPagaAtiva
              ? "O período e a data final do ciclo atual são preservados na cotação."
              : "O valor exibido corresponde ao período selecionado."}
          </p>

          <p>
            {assinaturaPagaAtiva
              ? "A evolução só é aplicada após pagamento aprovado ou confirmação explícita de crédito suficiente."
              : "A contratação só é efetivada após confirmação do pagamento pelo Mercado Pago e processamento do webhook."}
          </p>
        </div>

      </div>

      {upgradeQuote && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-black/75 p-3 backdrop-blur-sm sm:items-center sm:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="upgrade-quote-title"
            className="my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-xl overflow-y-auto overscroll-contain rounded-3xl border border-emerald-400/30 bg-[#102b1d] p-4 text-white shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.18em] text-emerald-300">
                  Migração com crédito
                </p>
                <h2 id="upgrade-quote-title" className="mt-2 text-xl font-black sm:text-2xl">
                  Confirmar evolução de plano
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setUpgradeQuote(null)}
                className="rounded-lg px-3 py-1 text-xl text-emerald-100/70 hover:bg-white/10"
                aria-label="Fechar cotação"
              >
                ×
              </button>
            </div>

            <p className="mt-3 text-sm text-emerald-100/70">
              O ciclo contratado e a data final são preservados. O crédito considera o valor líquido já pago e somente os dias ainda não utilizados.
            </p>

            <div className="mt-5 rounded-2xl border border-emerald-400/20 bg-black/15 p-4">
              <div className="flex justify-between gap-4 text-sm">
                <span className="text-emerald-100/60">De</span>
                <strong>{PLANOS.find((item) => item.id === planoAtual)?.nome ?? upgradeQuote.quote.plano_atual}</strong>
              </div>
              <div className="mt-2 flex justify-between gap-4 text-sm">
                <span className="text-emerald-100/60">Para</span>
                <strong>{PLANOS.find((item) => item.id === upgradeQuote.quote.plano_novo)?.nome ?? upgradeQuote.quote.plano_novo}</strong>
              </div>
              <div className="mt-2 flex justify-between gap-4 text-sm">
                <span className="text-emerald-100/60">Período preservado</span>
                <strong>{upgradeQuote.quote.periodo}</strong>
              </div>
              <div className="mt-2 flex justify-between gap-4 text-sm">
                <span className="text-emerald-100/60">Dias restantes</span>
                <strong>{upgradeQuote.quote.dias_restantes}</strong>
              </div>
              <div className="mt-2 flex justify-between gap-4 text-sm">
                <span className="text-emerald-100/60">Fim do ciclo</span>
                <strong>{new Date(`${upgradeQuote.quote.data_fim}T00:00:00`).toLocaleDateString("pt-BR")}</strong>
              </div>
              <div className="my-4 border-t border-emerald-400/15" />
              <div className="flex justify-between gap-4 text-sm">
                <span className="text-emerald-100/60">Valor proporcional do novo plano</span>
                <strong>{formatarMoeda(upgradeQuote.quote.valor_destino_proporcional)}</strong>
              </div>
              <div className="mt-2 flex justify-between gap-4 text-sm">
                <span className="text-emerald-100/60">Crédito do plano atual</span>
                <strong className="text-emerald-300">− {formatarMoeda(upgradeQuote.quote.credito_utilizado)}</strong>
              </div>
              {upgradeQuote.quote.desconto_percentual > 0 && (
                <div className="mt-2 flex justify-between gap-4 text-sm">
                  <span className="text-emerald-100/60">Promoção atual</span>
                  <strong>{upgradeQuote.quote.desconto_percentual}%</strong>
                </div>
              )}
              <div className="my-4 border-t border-emerald-400/15" />
              <div className="flex justify-between gap-4">
                <span className="font-bold">Diferença a pagar</span>
                <strong className="break-words text-xl text-emerald-300 sm:text-2xl">{formatarMoeda(upgradeQuote.quote.valor_a_pagar)}</strong>
              </div>
            </div>

            {mensagem && (
              <div role="alert" className="mt-3 rounded-xl border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-200">
                {mensagem}
              </div>
            )}

            <p className="mt-3 text-xs text-emerald-100/50">
              {upgradeQuote.requires_payment
                ? "A cotação expira em " + new Date(upgradeQuote.quote.expira_em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) + ". O plano só muda após a confirmação do Mercado Pago."
                : "Cotação sem cobrança adicional. O plano só muda depois que você confirmar esta evolução."}
            </p>

            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setUpgradeQuote(null)}
                className="rounded-xl border border-emerald-200/20 px-5 py-3 text-sm font-bold text-emerald-100 hover:bg-white/5"
              >
                Voltar
              </button>
              {upgradeQuote.requires_payment ? (
                <button
                  type="button"
                  onClick={() => {
                    if (upgradeQuote.init_point) {
                      window.location.assign(upgradeQuote.init_point);
                    }
                  }}
                  className="min-h-12 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-black text-[#062017] hover:bg-emerald-400"
                >
                  Continuar ao Mercado Pago
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void confirmarUpgradeComCredito()}
                  disabled={loading !== null}
                  className="min-h-12 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-black text-[#062017] hover:bg-emerald-400 disabled:cursor-wait disabled:opacity-60"
                >
                  {loading ? "Confirmando evolução..." : "Confirmar evolução sem cobrança"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
