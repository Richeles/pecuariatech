
"use client";

import { useCallback, useEffect, useState } from "react";
import { useOfertasComerciais } from "@/app/lib/planos/useOfertasComerciais";


type Periodo = "mensal" | "trimestral" | "anual";

type PlanoId =
  | "basico"
  | "profissional"
  | "ultra"
  | "empresarial"
  | "dominus";

type Plano = {
  id: PlanoId;
  codigoPreco: string;
  codigoCheckout: string;
  nome: string;
  descricao: string;
};

type StatusAssinatura = {
  ativo?: boolean;
  plano?: string;
  origem?: string | null;
  dias_restantes?: number;
  assinatura_paga_ativa?: boolean;
  plano_pago?: string | null;
  is_admin?: boolean;
};

type Cotacao = {
  plano: Plano;
  periodo: Periodo;
  preco_centavos: number;
  credito_centavos: number;
  total_centavos: number;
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

export default function PlanoClient() {
  const [loading, setLoading] = useState<string | null>(null);

  const [sessaoValida, setSessaoValida] = useState(false);

  const [planoAtual, setPlanoAtual] = useState<
    PlanoId | "master" | null
  >(null);

  const [periodo, setPeriodo] = useState<Periodo>("mensal");

  const { ofertas, carregando: precosCarregando, erro: precosErro, atualizar } =
    useOfertasComerciais();

  const [statusPronto, setStatusPronto] = useState(false);

  const [statusErro, setStatusErro] = useState("");

  const [planoPago, setPlanoPago] = useState<PlanoId | "master" | null>(null);
  const assinaturaPagaAtiva = planoPago !== null;
  const [cotacao, setCotacao] = useState<Cotacao | null>(null);

  const [origemAcesso, setOrigemAcesso] = useState<string | null>(null);

  const [adminMaster, setAdminMaster] = useState(false);

  const [mensagem, setMensagem] = useState("");

  const carregarPlanoAtual = useCallback(async (signal?: AbortSignal) => {
    setStatusPronto(false);
    setStatusErro("");

    try {
      const res = await fetch("/api/assinaturas/status", {
        credentials: "same-origin",
        cache: "no-store",
        signal,
      });
      if (res.status === 401) {
        setSessaoValida(false);
        setPlanoAtual(null);
        setPlanoPago(null);
        setOrigemAcesso(null);
        setAdminMaster(false);
        setStatusPronto(true);
        return;
      }
      if (!res.ok) throw new Error("Falha ao consultar a assinatura.");

      const data: StatusAssinatura = await res.json();
      if (signal?.aborted) return;

      const plano = normalizarPlano(data.plano);
      const pago = data.assinatura_paga_ativa === true ? normalizarPlano(data.plano_pago) : null;
      setSessaoValida(true);
      setPlanoAtual(plano);
      setPlanoPago(pago);
      setOrigemAcesso(data.origem ?? null);
      setAdminMaster(data.is_admin === true || plano === "master");
      setStatusPronto(true);
    } catch {
      if (signal?.aborted) return;
      setStatusErro("Não foi possível confirmar seu plano atual. Tente novamente.");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void carregarPlanoAtual(controller.signal);
    return () => controller.abort();
  }, [carregarPlanoAtual]);

  // =====================================================
  // CONSULTA DO PREÇO SELECIONADO
  // =====================================================

  function obterOferta(plano: Plano) {
    return ofertas[plano.codigoPreco]?.[periodo];
  }

  const planoAtualInfo = PLANOS.find(
    (p) => p.id === planoAtual
  );

  const indiceAtual = planoAtual
    ? ORDEM_PLANOS.indexOf(planoAtual as PlanoId)
    : -1;

  const indicePago = ORDEM_PLANOS.indexOf(planoPago as PlanoId);
  const podeMigrar = (plano: Plano) =>
    indicePago >= 0 && ORDEM_PLANOS.indexOf(plano.id) > indicePago;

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
    if (!statusPronto || statusErro) {
      setMensagem("Não foi possível confirmar sua assinatura atual. Tente novamente.");
      return;
    }

    if (!sessaoValida) {
      window.location.href = "/pt/login";
      return;
    }

    if (adminMaster) {
      setMensagem(
        "Sua conta possui acesso administrativo Master. Não é necessário contratar outro plano."
      );
      return;
    }

    if ((assinaturaPagaAtiva ? planoPago : planoAtual) === plano.id) {
      setMensagem("Este já é o seu plano atual.");
      return;
    }

    if (assinaturaPagaAtiva) {
      if (!podeMigrar(plano)) return;
      setCotacao(null);
      setMensagem("");
      setLoading(plano.id);
      try {
        const params = new URLSearchParams({ plano: plano.codigoCheckout, periodo });
        const res = await fetch(`/api/assinaturas/upgrade?${params}`, {
          credentials: "same-origin",
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok || data?.ok !== true) {
          if (res.status === 401 || data?.error === "assinatura_paga_necessaria") {
            await carregarPlanoAtual();
          }
          throw new Error(
            res.status === 401 ? "Sua sessão expirou. Entre novamente para consultar o crédito." :
              data?.message ?? "Não foi possível consultar o crédito."
          );
        }
        setCotacao({
          plano, periodo, preco_centavos: data.preco_centavos,
          credito_centavos: data.credito_centavos, total_centavos: data.total_centavos,
        });
      } catch (error) {
        setMensagem(error instanceof Error ? error.message : "Não foi possível consultar o crédito.");
      } finally {
        setLoading(null);
      }
      return;
    }

    const oferta = obterOferta(plano);

    if (precosCarregando || !oferta) {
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
        // O preço exibido serve apenas para detectar alterações no catálogo.
        body: JSON.stringify({
          plano: plano.codigoCheckout,
          periodo,
          preco_exibido_centavos: oferta.precoFinalCentavos,
        }),
      });

      const data = await res.json().catch(() => null);

      if (res.status === 409 && data?.error === "oferta_atualizada") {
        atualizar();
        setMensagem(data.message);
        return;
      }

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

  async function confirmarMigracao() {
    if (!cotacao || loading !== null) return;
    setLoading(cotacao.plano.id);
    setMensagem("");
    try {
      const res = await fetch("/api/checkout/preference", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plano: cotacao.plano.codigoCheckout,
          periodo: cotacao.periodo,
          migracao: true,
          total_migracao_centavos: cotacao.total_centavos,
        }),
      });
      const data = await res.json();
      if (!res.ok || data?.ok !== true || typeof data.init_point !== "string") {
        if (data?.error === "cotacao_alterada" || data?.error === "assinatura_paga_necessaria" || res.status === 401) {
          setCotacao(null);
        }
        if (data?.error === "assinatura_paga_necessaria" || res.status === 401) {
          await carregarPlanoAtual();
        }
        throw new Error(data?.message ?? "Não foi possível abrir o pagamento da diferença.");
      }
      window.location.assign(data.init_point);
    } catch (error) {
      setMensagem(error instanceof Error ? error.message : "Não foi possível abrir o pagamento da diferença.");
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
            Evolua sua propriedade com os recursos da PecuariaTech.
            Escolha o plano e o período de contratação.
          </p>

          {planoAtualInfo && (
            <p className="mt-3 text-sm text-[#34D399]">
              Plano atual:{" "}
              <span className="font-bold uppercase">
                {planoAtualInfo.nome}
              </span>

            </p>
          )}

          {adminMaster && (
            <div className="mt-5 rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-4 text-emerald-300">
              Sua conta possui acesso administrativo Admin Master.
            </div>
          )}

          {origemAcesso === "concessao_gratuita" && !assinaturaPagaAtiva && (
            <div className="mt-5 rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-4 text-sm text-emerald-200">
              Seu plano atual foi concedido gratuitamente.
              Uma nova contratação usa o valor exibido para o período escolhido.
              A gratuidade não gera crédito financeiro.
            </div>
          )}

          {origemAcesso === "trial" && !assinaturaPagaAtiva && (
            <p className="mt-4 text-sm text-emerald-200">
              Seu plano atual é de avaliação. O crédito de migração fica disponível após a contratação paga.
            </p>
          )}

          {assinaturaPagaAtiva && indicePago >= 0 && indicePago < PLANOS.length - 1 && (
            <p className="mt-4 text-sm text-emerald-200">
              Selecione um plano superior para consultar o crédito pelo período restante.
            </p>
          )}

          {statusErro && (
            <p role="alert" className="mt-4 text-sm text-red-200">
              {statusErro}{" "}
              <button type="button" onClick={() => void carregarPlanoAtual()} className="underline">
                Atualizar assinatura
              </button>
            </p>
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
                  setCotacao(null);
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

        {cotacao && (
          <section aria-live="polite" className="mx-auto mb-8 max-w-xl rounded-xl border border-emerald-400/30 bg-[#1A3F2A] p-5 text-emerald-100">
            <h2 className="text-lg font-bold">{cotacao.plano.nome} · {cotacao.periodo}</h2>
            <dl className="my-3 grid grid-cols-[1fr_auto] gap-2 text-sm">
              <dt>Preço do novo ciclo</dt>
              <dd>{formatarMoeda(cotacao.preco_centavos / 100)}</dd>
              <dt>Crédito pelo período restante</dt>
              <dd>− {formatarMoeda(cotacao.credito_centavos / 100)}</dd>
              <dt className="font-bold">Total a pagar</dt>
              <dd className="font-bold">{formatarMoeda(cotacao.total_centavos / 100)}</dd>
            </dl>
            <p className="text-sm">O novo ciclo começa após a aprovação do pagamento.</p>
            <button
              type="button"
              disabled={loading !== null}
              onClick={() => void confirmarMigracao()}
              className="mt-4 rounded-lg bg-emerald-400 px-4 py-2 font-bold text-[#0F2A1A] disabled:opacity-40"
            >
              {loading ? "Processando…" : "Pagar diferença"}
            </button>
          </section>
        )}

        {/* PLANOS */}

        {precosErro && (
          <div
            role="alert"
            className="mb-6 rounded-xl border border-red-400/30 bg-red-400/10 p-4 text-center text-red-200"
          >
            {precosErro}
            <button type="button" className="ml-2 underline" onClick={atualizar}>
              Tentar novamente
            </button>
          </div>
        )}

        {precosCarregando ? (
          <div className="text-center text-[#A7F3D0]/70 py-12">
            Consultando preços oficiais...
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-6">
            {PLANOS.map((p) => {
              const isActive = (assinaturaPagaAtiva ? planoPago : planoAtual) === p.id;

              const isRecommended =
                planoRecomendado === p.id;

              const oferta = obterOferta(p);

              const indisponivel = !oferta;

              const bloqueado =
                loading !== null ||
                !sessaoValida ||
                !statusPronto ||
                !!statusErro ||
                adminMaster ||
                (assinaturaPagaAtiva && !podeMigrar(p)) ||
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
                    {oferta ? (
                      <>
                        {oferta.promocao && (
                          <p className="mb-1 text-xs text-[#A7F3D0]/70">
                            <span className="line-through">{formatarMoeda(oferta.precoBaseCentavos / 100)}</span>
                            {" · "}{oferta.promocao.desconto}% de desconto
                          </p>
                        )}
                        <span className="text-3xl font-bold text-white">
                          {formatarMoeda(oferta.precoFinalCentavos / 100)}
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
                        ? "⏳ Processando..."
                        : assinaturaPagaAtiva
                          ? podeMigrar(p) ? "Simular mudança" : "Plano inferior"
                          : isRecommended ? "⬆ Evoluir para este plano" : "Escolher este plano"}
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
            O valor exibido corresponde ao período selecionado.
          </p>

          <p>
            A contratação somente é efetivada após confirmação do pagamento
            pelo Mercado Pago e processamento do webhook.
          </p>
        </div>

      </div>
    </div>
  );
}
