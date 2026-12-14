"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CHAVE_CATALOGO_ATUALIZADO,
  statusCampanha,
  type VigenciaCampanha,
} from "@/app/lib/planos/vigencia-campanha";
import ConcessaoUsuarioClient from "./ConcessaoUsuarioClient";

type Campanha = VigenciaCampanha & {
  id: string;
  desconto: number;
  planos: string[];
  periodos: string[];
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

const DESCONTOS = Array.from({ length: 76 }, (_, valor) => valor);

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
    <section className="rounded-xl border border-emerald-300/20 bg-[#0c3324] p-4 text-sm">
      <h3 className="mb-3 font-semibold text-white">Campanha salva</h3>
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
          A validade terminou. Para publicar o desconto, defina novas datas e salve.
        </p>
      )}
    </section>
  );
}

export default function PromocoesAdminPage() {
  const [campanhas, setCampanhas] = useState<Campanha[]>([]);
  const [selecionada, setSelecionada] = useState("");
  const [desconto, setDesconto] = useState(10);
  const [ativo, setAtivo] = useState(false);
  const [planos, setPlanos] = useState<string[]>([]);
  const [periodos, setPeriodos] = useState<string[]>([]);
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const [agora, setAgora] = useState(() => Date.now());
  const campanhaSalva = campanhas.find((campanha) => campanha.id === selecionada);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setMensagem("");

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

      if (atual) {
        setSelecionada(atual.id);
        setDesconto(atual.desconto);
        setAtivo(atual.ativo);
        setPlanos(atual.planos ?? []);
        setPeriodos(atual.periodos ?? []);
        setInicio(dataLocal(atual.data_inicio));
        setFim(dataLocal(atual.data_fim));
      }
    } catch (error) {
      setMensagem(
        error instanceof Error ? error.message : "Erro inesperado."
      );
    } finally {
      setCarregando(false);
    }
  }, []);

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

    setSelecionada(item.id);
    setDesconto(item.desconto);
    setAtivo(item.ativo);
    setPlanos(item.planos ?? []);
    setPeriodos(item.periodos ?? []);
    setInicio(dataLocal(item.data_inicio));
    setFim(dataLocal(item.data_fim));
    setAgora(Date.now());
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

  async function salvar() {
    if (!selecionada) {
      setMensagem("Nenhuma campanha disponível para edição.");
      return;
    }

    if (
      ativo &&
      (!inicio || !fim || planos.length === 0 || periodos.length === 0)
    ) {
      setMensagem("Informe validade, planos e períodos da campanha.");
      return;
    }

    setSalvando(true);
    setMensagem("");

    try {
      const response = await fetch("/api/admin/promocoes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: selecionada,
          ativo,
          desconto,
          planos,
          periodos,
          data_inicio: inicio ? new Date(inicio).toISOString() : null,
          data_fim: fim ? new Date(fim).toISOString() : null,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        const erros: Record<string, string> = {
          another_campaign_is_already_active:
            "Já existe outra campanha ativa.",
          invalid_campaign_configuration:
            "Configuração de campanha inválida.",
          invalid_campaign_validity_period:
            "O período de validade é inválido.",
          campaign_already_expired:
            "A campanha está expirada. Defina uma data de fim futura para habilitar a publicação.",
          campaign_not_found: "Campanha não encontrada.",
          promotion_update_failed: "Falha ao atualizar a campanha.",
        };

        throw new Error(
          erros[result.error] ?? result.error ?? "Falha ao salvar."
        );
      }

      const publicada: Campanha = result;
      const salvoEm = Date.now();
      const status = statusCampanha(publicada, salvoEm);
      setCampanhas((lista) => lista.map((item) => item.id === publicada.id ? publicada : item));
      setAgora(salvoEm);
      setMensagem(`Campanha salva. Status: ${status}.`);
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
          Edite a campanha existente. Somente uma campanha pode permanecer ativa.
        </p>

        {campanhas.length === 0 ? (
          <p className="mt-5 rounded-xl border border-amber-300/25 bg-amber-400/10 p-4 text-sm text-amber-100">
            Nenhuma campanha cadastrada na tabela comercial.
          </p>
        ) : (
          <div className="mt-6 space-y-5">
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
                value={desconto}
                onChange={(event) => setDesconto(Number(event.target.value))}
              >
                {DESCONTOS.map((valor) => (
                  <option key={valor} value={valor}>
                    {valor}%
                  </option>
                ))}
              </select>
              <p className="mt-2 text-xs leading-5 text-emerald-100/60">
                A campanha comercial permite descontos de até 75%.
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

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium">
                Início da campanha
                <input
                  type="datetime-local"
                  className="mt-2 w-full rounded-xl border border-emerald-200/20 bg-[#08291d] p-3 text-[#f0fff5] shadow-inner outline-none transition focus:border-emerald-300 focus:ring-2 focus:ring-emerald-300/20 [color-scheme:dark]"
                  value={inicio}
                  onChange={(event) => setInicio(event.target.value)}
                />
              </label>

              <label className="text-sm font-medium">
                Fim da campanha
                <input
                  type="datetime-local"
                  className="mt-2 w-full rounded-xl border border-emerald-200/20 bg-[#08291d] p-3 text-[#f0fff5] shadow-inner outline-none transition focus:border-emerald-300 focus:ring-2 focus:ring-emerald-300/20 [color-scheme:dark]"
                  value={fim}
                  onChange={(event) => setFim(event.target.value)}
                />
              </label>
            </div>

            <label className="flex items-center gap-3 rounded-xl border border-emerald-300/20 bg-[#0c3324] p-4 text-emerald-50">
              <input
                type="checkbox"
                checked={ativo}
                onChange={(event) => setAtivo(event.target.checked)}
              />
              <span className="font-semibold">Publicar durante a vigência</span>
            </label>

            <button
              type="button"
              onClick={salvar}
              disabled={salvando}
              className="rounded-xl bg-emerald-400 px-7 py-3 font-bold text-[#082719] shadow-lg shadow-emerald-950/30 transition hover:bg-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-200 focus:ring-offset-2 focus:ring-offset-[#0b2f21] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {salvando ? "Salvando..." : "Salvar campanha"}
            </button>
            {campanhaSalva && <CampanhaSalva campanha={campanhaSalva} agora={agora} />}
          </div>
        )}
        {mensagem && (
          <p role="status" className="mt-4 rounded-xl border border-emerald-300/25 bg-[#123d2b] p-4 text-sm text-emerald-50">
            {mensagem}
          </p>
        )}
      </section>

      <ConcessaoUsuarioClient />
    </main>
  );
}
