"use client";

import { useCallback, useEffect, useState } from "react";
import {
  descontoComercialValido,
  DESCONTO_COMERCIAL_MAXIMO,
  DESCONTO_COMERCIAL_MINIMO,
} from "@/app/lib/planos/ofertas-comerciais";
import {
  CHAVE_CATALOGO_ATUALIZADO,
  duracaoEmDias,
  fimDaCampanha,
  statusCampanha,
  type VigenciaCampanha,
} from "@/app/lib/planos/vigencia-campanha";
import ConcessaoUsuarioClient from "./ConcessaoUsuarioClient";

type Campanha = VigenciaCampanha & {
  id: string;
  desconto: number;
  planos: string[];
  periodos: string[];
  atualizado_em: string | null;
};

const PLANOS = [
  ["basico", "Básico"],
  ["profissional", "Profissional"],
  ["ultra", "Ultra"],
  ["empresarial", "Empresarial"],
  ["premium_dominus", "Premium Dominus"],
];

const PERIODOS = [
  ["mensal", "Mensal"],
  ["trimestral", "Trimestral"],
  ["anual", "Anual"],
];

const DESCONTOS = Array.from(
  { length: DESCONTO_COMERCIAL_MAXIMO - DESCONTO_COMERCIAL_MINIMO + 1 },
  (_, indice) => DESCONTO_COMERCIAL_MINIMO + indice,
);

const formatoData = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
});

function dataLocal(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}

function dataResumo(value: string | null) {
  const data = Date.parse(value ?? "");
  return Number.isFinite(data) ? formatoData.format(data) : "—";
}

function duracaoCampanha(campanha: Campanha) {
  const total = Date.parse(campanha.data_fim ?? "") - Date.parse(campanha.data_inicio ?? "");
  if (!Number.isFinite(total) || total <= 0) return "—";

  const minutos = Math.floor(total / 60000);
  if (minutos === 0) return "Menos de 1 minuto";

  const dias = Math.floor(minutos / 1440);
  const horas = Math.floor(minutos % 1440 / 60);
  const restante = minutos % 60;
  return [
    dias ? `${dias} ${dias === 1 ? "dia" : "dias"}` : "",
    horas ? `${horas} h` : "",
    restante ? `${restante} min` : "",
  ].filter(Boolean).join(" ");
}

function CampanhaSalva({ campanha, agora }: { campanha: Campanha; agora: number }) {
  const status = statusCampanha(campanha, agora);
  const nomesPlanos = PLANOS.filter(([codigo]) => campanha.planos?.includes(codigo)).map(([, nome]) => nome);
  const nomesPeriodos = PERIODOS.filter(([codigo]) => campanha.periodos?.includes(codigo)).map(([, nome]) => nome);
  const detalhes = [
    ["Status", status],
    ["Desconto", `${campanha.desconto}%`],
    ["Início", dataResumo(campanha.data_inicio)],
    ["Fim", dataResumo(campanha.data_fim)],
    ["Duração", duracaoCampanha(campanha)],
    ["Planos", nomesPlanos.join(", ") || "—"],
    ["Ciclos de cobrança", nomesPeriodos.join(", ") || "—"],
  ];

  return (
    <div className="rounded-xl border border-emerald-300/20 bg-[#0c3324] p-4 text-sm">
      <h3 className="mb-3 font-semibold text-white">Campanha selecionada</h3>
      <dl className="grid gap-3 sm:grid-cols-2">
        {detalhes.map(([titulo, valor]) => (
          <div key={titulo}>
            <dt className="text-emerald-100/70">{titulo}</dt>
            <dd className="font-semibold text-emerald-50">{valor}</dd>
          </div>
        ))}
      </dl>
      {status === "Expirada" && (
        <p className="mt-3 text-amber-200">
          A validade terminou. Defina novas datas para aplicar o desconto novamente.
        </p>
      )}
    </div>
  );
}

function ResumoPromocoes({
  campanha, campanhas, agora,
}: {
  campanha?: Campanha;
  campanhas: Campanha[];
  agora: number;
}) {
  const vigente = campanhas.find((item) =>
    descontoComercialValido(item.desconto) && statusCampanha(item, agora) === "Vigente");
  return (
    <section className="space-y-4 rounded-2xl border border-emerald-300/20 bg-[#0b2f21] p-6 sm:p-8">
      <h2 className="text-xl font-bold text-white">Resumo das promoções</h2>
      <p role="status" className={vigente ? "font-semibold text-emerald-300" : "font-semibold text-amber-200"}>
        {vigente
          ? `Desconto de ${vigente.desconto}% ativo até ${dataResumo(vigente.data_fim)}.`
          : "Nenhum desconto comercial ativo."}
      </p>
      {campanha && <CampanhaSalva campanha={campanha} agora={agora} />}
    </section>
  );
}

type AcaoCampanha = "rascunho" | "publicar" | "retirar";

export default function PromocoesAdminPage() {
  const [campanhas, setCampanhas] = useState<Campanha[]>([]);
  const [selecionada, setSelecionada] = useState("");
  const [desconto, setDesconto] = useState(10);
  const [planos, setPlanos] = useState<string[]>([]);
  const [periodos, setPeriodos] = useState<string[]>([]);
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [dias, setDias] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const [erroCarga, setErroCarga] = useState(false);
  const [agora, setAgora] = useState(() => Date.now());
  const campanhaSalva = campanhas.find((campanha) => campanha.id === selecionada);
  const statusSalvo = campanhaSalva && statusCampanha(campanhaSalva, agora);
  const publicada = statusSalvo === "Vigente" || statusSalvo === "Agendada";

  const preencher = useCallback((item: Campanha) => {
    const inicioLocal = dataLocal(item.data_inicio);
    const fimLocal = dataLocal(item.data_fim);
    setSelecionada(item.id);
    setDesconto(item.desconto);
    setPlanos(item.planos ?? []);
    setPeriodos(item.periodos ?? []);
    setInicio(inicioLocal);
    setFim(fimLocal);
    setDias(duracaoEmDias(inicioLocal, fimLocal));
    setAgora(Date.now());
  }, []);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setMensagem("");
    setErroCarga(false);

    try {
      const response = await fetch("/api/admin/promocoes", {
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error(
          response.status === 401
            ? "Sessão não autorizada."
            : response.status === 403
              ? "Acesso exclusivo do AdminMaster."
              : "Não foi possível carregar as campanhas."
        );
      }

      const data: Campanha[] = await response.json();
      setCampanhas(data);

      const atual = data.find((item) => item.ativo) ?? data[0];
      if (atual) preencher(atual);
    } catch (error) {
      setErroCarga(true);
      setMensagem(
        error instanceof Error ? error.message : "Erro inesperado."
      );
    } finally {
      setCarregando(false);
    }
  }, [preencher]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  useEffect(() => {
    const transicoes = campanhas
      .filter((campanha) => campanha.ativo)
      .flatMap((campanha) => [
        Date.parse(campanha.data_inicio ?? ""),
        Date.parse(campanha.data_fim ?? "") + 1,
      ])
      .filter((instante) => instante > agora);
    if (transicoes.length === 0) return;

    const espera = Math.max(0, Math.min(Math.min(...transicoes) - Date.now(), 2_147_483_647));
    const timer = window.setTimeout(() => setAgora(Date.now()), espera);
    return () => window.clearTimeout(timer);
  }, [agora, campanhas]);

  function selecionarCampanha(id: string) {
    const item = campanhas.find((campanha) => campanha.id === id);
    if (!item) return;

    preencher(item);
    setMensagem("");
  }

  function alternar(
    valor: string,
    lista: string[],
    atualizar: (valores: string[]) => void
  ) {
    atualizar(
      lista.includes(valor)
        ? lista.filter((item) => item !== valor)
        : [...lista, valor]
    );
  }

  function definirInicio(valor: string) {
    setInicio(valor);
    if (dias) {
      setFim(dataLocal(fimDaCampanha(valor, Number(dias))?.toISOString() ?? null));
    } else {
      setDias(duracaoEmDias(valor, fim));
    }
  }

  function definirDuracao(valor: string) {
    setDias(valor);
    if (!valor) return;
    const prazoAnteriorVencido = campanhaSalva
      && inicio === dataLocal(campanhaSalva.data_inicio)
      && Date.parse(campanhaSalva.data_fim ?? "") < Date.now();
    const inicioDaCampanha = ((inicio && !prazoAnteriorVencido) ? inicio : dataLocal(new Date().toISOString()));
    setInicio(inicioDaCampanha);
    setFim(dataLocal(fimDaCampanha(inicioDaCampanha, Number(valor))?.toISOString() ?? null));
  }

  async function salvar(acao: AcaoCampanha) {
    if (!campanhaSalva) return;

    const publicar = acao === "publicar";
    if (
      publicar &&
      (!inicio || !fim || planos.length === 0 || periodos.length === 0)
    ) {
      setMensagem("Informe validade, planos e períodos da campanha.");
      return;
    }

    setSalvando(true);
    setMensagem("");

    try {
      const configuracao = acao === "retirar"
        ? {
            desconto: campanhaSalva.desconto,
            planos: campanhaSalva.planos,
            periodos: campanhaSalva.periodos,
            data_inicio: campanhaSalva.data_inicio,
            data_fim: campanhaSalva.data_fim,
          }
        : {
            desconto,
            planos,
            periodos,
            data_inicio: inicio ? new Date(inicio).toISOString() : null,
            data_fim: fim ? new Date(fim).toISOString() : null,
          };

      const response = await fetch("/api/admin/promocoes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...configuracao,
          id: campanhaSalva.id,
          ativo: publicar,
          versao: campanhaSalva.atualizado_em,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        const erros: Record<string, string> = {
          another_campaign_is_already_active:
            "Já existe outra campanha ativa.",
          invalid_campaign_configuration:
            "Configuração de campanha inválida.",
          invalid_campaign_discount:
            `Selecione um desconto inteiro de ${DESCONTO_COMERCIAL_MINIMO}% a ${DESCONTO_COMERCIAL_MAXIMO}%.`,
          invalid_campaign_validity_period:
            "O período de validade é inválido.",
          campaign_already_expired:
            "A campanha está expirada. Defina uma data de fim futura para habilitar a publicação.",
          campaign_not_found: "Campanha não encontrada.",
          campaign_already_changed:
            "A campanha foi alterada em outra sessão. Recarregue o painel antes de salvar.",
          promotion_update_failed: "Falha ao atualizar a campanha.",
        };

        throw new Error(
          erros[result.error] ?? result.error ?? "Falha ao salvar."
        );
      }

      const salva: Campanha = result;
      const salvoEm = Date.now();
      const status = statusCampanha(salva, salvoEm);
      setCampanhas((lista) => lista.map((item) => item.id === salva.id ? salva : item));
      setAgora(salvoEm);
      setMensagem(acao === "retirar"
        ? "Desconto retirado. A campanha continua disponível para edição."
        : `Campanha salva. Status: ${status}.`);
      try {
        window.localStorage.setItem(CHAVE_CATALOGO_ATUALIZADO, String(salvoEm));
      } catch {
        // A leitura de ofertas continua disponível nas próximas visitas e ao voltar à aba.
      }
    } catch (error) {
      setMensagem(
        error instanceof Error ? error.message : "Erro ao salvar."
      );
    } finally {
      setSalvando(false);
    }
  }

  if (carregando) {
    return <main className="p-8">Carregando painel de promoções...</main>;
  }

  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 py-8 text-[#eaf7ef] sm:px-6 lg:px-8">
      <header>
        <p className="text-sm font-bold uppercase tracking-[0.22em] text-emerald-300">
          Governança comercial
        </p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">Promoções e concessões</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-emerald-100/75">
          Administração de campanhas comerciais e acesso gratuito.
        </p>
      </header>

      <section className="rounded-2xl border border-emerald-300/20 bg-gradient-to-br from-[#123d2b] to-[#0b2f21] p-6 text-[#eaf7ef] shadow-xl sm:p-8">
        <h2 className="text-xl font-bold tracking-tight text-white">Campanha comercial</h2>
        <p className="mt-2 text-sm leading-6 text-emerald-100/70">
          Defina a duração e quando aplicar o desconto.
        </p>

        {erroCarga ? (
          <button type="button" onClick={carregar} className="mt-4 rounded-lg border border-emerald-200/30 px-4 py-2 font-semibold">
            Recarregar campanhas
          </button>
        ) : campanhas.length === 0 ? (
          <p className="mt-5 rounded-xl border border-amber-300/25 bg-amber-400/10 p-4 text-sm text-amber-100">
            Nenhuma campanha cadastrada na tabela comercial.
          </p>
        ) : (
          <fieldset disabled={salvando} className="mt-6 min-w-0 space-y-5 disabled:opacity-70">
            <label className="block text-sm font-semibold text-emerald-50">
              Campanha
              <select
                className="mt-2 w-full rounded-xl border border-emerald-200/20 bg-[#08291d] p-3 text-[#f0fff5] shadow-inner outline-none transition focus:border-emerald-300 focus:ring-2 focus:ring-emerald-300/20 [color-scheme:dark]"
                value={selecionada}
                onChange={(event) => selecionarCampanha(event.target.value)}
              >
                {campanhas.map((item) => (
                  <option key={item.id} value={item.id}>
                    {statusCampanha(item, agora)} — {item.id}
                  </option>
                ))}
              </select>
            </label>

            <div>
              <label className="block text-sm font-semibold text-emerald-50">
                Desconto comercial
              </label>
              <select
                className="mt-2 w-full rounded-xl border border-emerald-200/20 bg-[#08291d] p-3 text-[#f0fff5] shadow-inner outline-none transition focus:border-emerald-300 focus:ring-2 focus:ring-emerald-300/20 [color-scheme:dark]"
                value={descontoComercialValido(desconto) ? desconto : ""}
                onChange={(event) => setDesconto(Number(event.target.value))}
              >
                {!descontoComercialValido(desconto) && (
                  <option value="" disabled>Selecione um desconto</option>
                )}
                {DESCONTOS.map((valor) => (
                  <option key={valor} value={valor}>
                    {valor}%
                  </option>
                ))}
              </select>
              <p className="mt-2 text-xs leading-5 text-emerald-100/60">
                Descontos comerciais de {DESCONTO_COMERCIAL_MINIMO}% a {DESCONTO_COMERCIAL_MAXIMO}%.
              </p>
            </div>

            <div>
              <p className="mb-3 text-sm font-semibold text-emerald-50">Planos contemplados</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {PLANOS.map(([valor, nome]) => (
                  <label key={valor} className="flex items-center gap-3 rounded-lg border border-emerald-200/10 bg-[#0c3324] px-3 py-2 text-sm text-emerald-50 transition hover:border-emerald-300/30">
                    <input
                      type="checkbox"
                      checked={planos.includes(valor)}
                      onChange={() => alternar(valor, planos, setPlanos)}
                    />
                    {nome}
                  </label>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-3 text-sm font-semibold text-emerald-50">Períodos</p>
              <div className="flex flex-wrap gap-3">
                {PERIODOS.map(([valor, nome]) => (
                  <label key={valor} className="flex items-center gap-3 rounded-lg border border-emerald-200/10 bg-[#0c3324] px-3 py-2 text-sm text-emerald-50 transition hover:border-emerald-300/30">
                    <input
                      type="checkbox"
                      checked={periodos.includes(valor)}
                      onChange={() => alternar(valor, periodos, setPeriodos)}
                    />
                    {nome}
                  </label>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="text-sm font-medium">
                <label className="block">
                  Início da campanha
                  <input
                    type="datetime-local"
                    className="mt-2 w-full rounded-xl border border-emerald-200/20 bg-[#08291d] p-3 text-[#f0fff5] shadow-inner outline-none transition focus:border-emerald-300 focus:ring-2 focus:ring-emerald-300/20 [color-scheme:dark]"
                    value={inicio}
                    onChange={(event) => definirInicio(event.target.value)}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => definirInicio(dataLocal(new Date().toISOString()))}
                  className="mt-2 block rounded-md px-1 py-1 font-semibold text-emerald-300 underline-offset-2 hover:underline"
                >
                  Começar agora
                </button>
              </div>

              <label className="text-sm font-medium">
                Duração em dias
                <input
                  type="number"
                  min={1}
                  step={1}
                  className="mt-2 w-full rounded-xl border border-emerald-200/20 bg-[#08291d] p-3 text-[#f0fff5] outline-none focus:border-emerald-300 [color-scheme:dark]"
                  value={dias}
                  onChange={(event) => definirDuracao(event.target.value)}
                />
              </label>

              <label className="text-sm font-medium">
                Fim da campanha
                <input
                  type="datetime-local"
                  className="mt-2 w-full rounded-xl border border-emerald-200/20 bg-[#08291d] p-3 text-[#f0fff5] shadow-inner outline-none transition focus:border-emerald-300 focus:ring-2 focus:ring-emerald-300/20 [color-scheme:dark]"
                  value={fim}
                  onChange={(event) => {
                    setFim(event.target.value);
                    setDias(duracaoEmDias(inicio, event.target.value));
                  }}
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void salvar("publicar")}
                className="rounded-xl bg-emerald-400 px-5 py-3 font-bold text-[#082719] transition hover:bg-emerald-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                {salvando ? "Salvando..." : publicada ? "Salvar alterações" : "Aplicar desconto"}
              </button>
              <button
                type="button"
                onClick={() => void salvar(publicada ? "retirar" : "rascunho")}
                className="rounded-xl border border-emerald-200/30 px-5 py-3 font-semibold text-emerald-50 transition hover:bg-emerald-800/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                {publicada ? "Retirar desconto" : "Salvar rascunho"}
              </button>
            </div>
            {publicada && (
              <p className="text-sm text-emerald-100/75">
                Retirar o desconto devolve os preços normais para novos checkouts.
                Os checkouts já emitidos seguem com o valor e o prazo originais.
              </p>
            )}
          </fieldset>
        )}
        {mensagem && (
          <p role="status" className="mt-4 rounded-xl border border-emerald-300/25 bg-[#123d2b] p-4 text-sm text-emerald-50">
            {mensagem}
          </p>
        )}
      </section>

      <ConcessaoUsuarioClient />
      {!erroCarga && <ResumoPromocoes campanha={campanhaSalva} campanhas={campanhas} agora={agora} />}
    </main>
  );
}
