"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";

type Producer = { id: string; produtor_user_id: string; produtor_email: string; data_atribuicao: string };
type Activity = {
  id: string;
  produtor_user_id: string;
  produtor_email: string;
  tipo: string;
  titulo: string;
  descricao: string | null;
  proxima_acao: string | null;
  status: "aberta" | "concluida" | "cancelada";
  criado_em: string;
};
type Sale = {
  id: string;
  produtor_user_id: string;
  produtor_email: string;
  assinatura_id: string;
  atribuido_em: string;
  plano_vendido: string | null;
  plano_historico_confirmado: boolean;
  periodo_vendido: string | null;
  data_pagamento_confirmado: string | null;
  assinatura: {
    plano_atual: string;
    status: string;
    data_inicio: string | null;
    data_fim: string | null;
  } | null;
};
type DashboardData = {
  rtv: { id: string; nome: string; email: string };
  resumo: { produtores_ativos: number; atividades: number; vendas_atribuidas: number };
  carteira: Producer[];
  atividades: Activity[];
  vendas: Sale[];
};

function planLabel(value: string | null) {
  const labels: Record<string, string> = {
    basico: "Básico",
    profissional: "Profissional",
    ultra: "Ultra",
    empresarial: "Empresarial",
    premium_dominus: "Dominus 360°",
    dominus: "Dominus 360°",
  };
  return value ? labels[value.toLowerCase()] ?? value : "Não identificado";
}

function subscriptionStatus(value: string | undefined) {
  const labels: Record<string, string> = {
    ativo: "Ativa",
    inativo: "Inativa",
    cancelado: "Cancelada",
    expirada: "Expirada",
    pendente: "Pendente",
  };
  return value ? labels[value.toLowerCase()] ?? value : "Indisponível";
}

const inputClass = "min-h-11 w-full rounded-xl border border-[#cbd9ce] bg-white px-3 py-2 text-sm text-[#173222] outline-none focus:border-[#398052] focus:ring-2 focus:ring-[#398052]/15";
const buttonClass = "min-h-11 rounded-xl bg-[#173222] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#28553b] disabled:cursor-not-allowed disabled:opacity-50";

function date(value: string | null) {
  return value ? new Date(value).toLocaleDateString("pt-BR") : "—";
}

export default function RtvDashboardClient({ lang = "pt" }: { lang?: string }) {
  const isEs = lang === "es";
  const [data, setData] = useState<DashboardData | null>(null);
  const [producerId, setProducerId] = useState("");
  const [tipo, setTipo] = useState("ligacao");
  const [titulo, setTitulo] = useState("");
  const [descricao, setDescricao] = useState("");
  const [proximaAcao, setProximaAcao] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/rtv/dashboard", { cache: "no-store" });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const messages: Record<string, string> = {
        rtv_schema_not_ready: "A estrutura RTV ainda não foi instalada no Supabase de produção.",
        rtv_not_active: "O cadastro RTV não está ativo.",
      };
      throw new Error(messages[body.error] ?? body.error ?? `Falha HTTP ${response.status}`);
    }
    setData(body);
    setProducerId((current) => current || body.carteira?.[0]?.produtor_user_id || "");
  }, []);

  useEffect(() => {
    void load().catch((err) => setError(err instanceof Error ? err.message : "Falha ao carregar painel RTV."));
  }, [load]);

  async function registerActivity(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/rtv/atividades", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          produtor_user_id: producerId,
          tipo,
          titulo,
          descricao,
          proxima_acao: proximaAcao || null,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? `Falha HTTP ${response.status}`);
      setTitulo(""); setDescricao(""); setProximaAcao("");
      setMessage("Atividade registrada.");
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível registrar a atividade."); }
    finally { setBusy(false); }
  }

  async function updateActivity(activityId: string, status: Activity["status"]) {
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/rtv/atividades", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ atividade_id: activityId, status }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? `Falha HTTP ${response.status}`);
      await load();
      setMessage("Situação da atividade atualizada.");
    } catch (err) { setError(err instanceof Error ? err.message : "Falha ao atualizar atividade."); }
    finally { setBusy(false); }
  }

  if (!data && !error) return <p className="rounded-xl border border-[#dbe7de] bg-white p-6 text-sm text-[#557564]">Carregando painel RTV...</p>;

  return (
    <div className="space-y-8">
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
      {message && <p role="status" className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">{message}</p>}

      {data && <>
        <section className="grid gap-4 sm:grid-cols-3">
          <Metric label={isEs ? "Productores activos" : "Produtores ativos"} value={String(data.resumo.produtores_ativos)} />
          <Metric label={isEs ? "Actividades registradas" : "Atividades registradas"} value={String(data.resumo.atividades)} />
          <Metric label={isEs ? "Ventas atribuidas" : "Vendas atribuídas"} value={String(data.resumo.vendas_atribuidas)} />
        </section>

        <section className="grid gap-6 xl:grid-cols-[1fr_1.2fr]">
          <form onSubmit={registerActivity} className="space-y-4 rounded-2xl border border-[#dbe7de] bg-white p-6">
            <div>
              <h2 className="text-lg font-black text-[#173222]">Registrar atividade</h2>
              <p className="mt-1 text-sm text-[#557564]">Registre contatos somente para produtores da sua carteira ativa.</p>
            </div>
            <select className={inputClass} value={producerId} onChange={(e) => setProducerId(e.target.value)} required>
              <option value="">Selecione o produtor</option>
              {data.carteira.map((item) => <option key={item.id} value={item.produtor_user_id}>{item.produtor_email || item.produtor_user_id}</option>)}
            </select>
            <select className={inputClass} value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="ligacao">Ligação</option>
              <option value="whatsapp">WhatsApp</option>
              <option value="visita">Visita</option>
              <option value="reuniao">Reunião</option>
              <option value="oportunidade">Oportunidade</option>
              <option value="observacao">Observação</option>
            </select>
            <input className={inputClass} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Assunto ou resumo do contato" minLength={3} maxLength={160} required />
            <textarea className={`${inputClass} min-h-28`} value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Detalhes da atividade (opcional)" maxLength={3000} />
            <label className="block text-xs font-semibold text-[#557564]">Próxima ação
              <input className={`${inputClass} mt-2`} type="date" value={proximaAcao} onChange={(e) => setProximaAcao(e.target.value)} />
            </label>
            <button className={buttonClass} disabled={busy || !data.carteira.length}>{busy ? "Salvando..." : "Registrar atividade"}</button>
            {!data.carteira.length && <p className="mt-2 text-xs leading-relaxed text-[#557564]">Você ainda não possui pecuaristas indicados em sua carteira. Assim que uma indicação for vinculada ao seu atendimento, ela aparecerá aqui para acompanhamento comercial.</p>}
          </form>

          <section className="rounded-2xl border border-[#dbe7de] bg-white p-6">
            <h2 className="text-lg font-black text-[#173222]">Minha carteira</h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-sm">
                <thead className="border-b border-[#dbe7de] text-xs uppercase text-[#557564]"><tr><th className="py-3 pr-3">Produtor</th><th className="py-3">Atribuído em</th></tr></thead>
                <tbody>
                  {data.carteira.map((item) => <tr key={item.id} className="border-b border-[#edf2ee]"><td className="py-3 pr-3 font-medium text-[#173222]">{item.produtor_email || item.produtor_user_id}</td><td className="py-3 text-[#557564]">{date(item.data_atribuicao)}</td></tr>)}
                  {!data.carteira.length && <tr><td colSpan={2} className="py-6 text-center text-[#557564]">Nenhum produtor atribuído.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </section>

        <section className="rounded-2xl border border-[#dbe7de] bg-white p-6">
          <h2 className="text-lg font-black text-[#173222]">Histórico de atividades</h2>
          <div className="mt-4 space-y-3">
            {data.atividades.map((item) => <article key={item.id} className="rounded-xl border border-[#edf2ee] p-4">
              <div className="flex flex-col justify-between gap-2 sm:flex-row">
                <div>
                  <p className="font-bold text-[#173222]">{item.titulo}</p>
                  <p className="mt-1 text-xs text-[#557564]">{item.produtor_email || item.produtor_user_id} · {item.tipo} · {date(item.criado_em)}</p>
                </div>
                <span className="h-fit rounded-full bg-[#edf5ef] px-3 py-1 text-xs font-bold text-[#28553b]">{item.status}</span>
              </div>
              {item.descricao && <p className="mt-3 whitespace-pre-wrap text-sm text-[#557564]">{item.descricao}</p>}
              {item.proxima_acao && <p className="mt-2 text-xs text-[#557564]">Próxima ação: {date(item.proxima_acao)}</p>}
              {item.status === "aberta" && <div className="mt-3 flex gap-3"><button className="text-xs font-bold text-green-800 underline" disabled={busy} onClick={() => void updateActivity(item.id, "concluida")}>Concluir</button><button className="text-xs font-bold text-red-700 underline" disabled={busy} onClick={() => void updateActivity(item.id, "cancelada")}>Cancelar</button></div>}
            </article>)}
            {!data.atividades.length && <p className="py-6 text-center text-sm text-[#557564]">Nenhuma atividade registrada.</p>}
          </div>
        </section>

        <section className="rounded-2xl border border-[#dbe7de] bg-white p-6">
          <h2 className="text-lg font-black text-[#173222]">Assinaturas atribuídas</h2>
          <p className="mt-1 text-sm text-[#557564]">As informações financeiras permanecem na assinatura oficial; este painel apresenta somente o vínculo comercial.</p>
          <div className="mt-4 space-y-2">
            {data.vendas.map((item) => (
              <article key={item.id} className="rounded-xl border border-[#edf2ee] p-4 text-sm">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                  <p className="font-bold text-[#173222]">{item.produtor_email || item.produtor_user_id}</p>
                  <p className="text-xs text-[#718578]">Venda atribuída em {date(item.atribuido_em)}</p>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <p><span className="font-semibold text-[#557564]">Plano vendido:</span> {planLabel(item.plano_vendido)}{item.plano_historico_confirmado ? "" : " (plano atual; venda histórica indisponível)"}</p>
                  <p><span className="font-semibold text-[#557564]">Situação:</span> {subscriptionStatus(item.assinatura?.status)}</p>
                  <p><span className="font-semibold text-[#557564]">Validade:</span> {date(item.assinatura?.data_inicio ?? null)} — {date(item.assinatura?.data_fim ?? null)}</p>
                  {item.periodo_vendido && <p><span className="font-semibold text-[#557564]">Período:</span> {item.periodo_vendido}</p>}
                  {item.data_pagamento_confirmado && <p><span className="font-semibold text-[#557564]">Pagamento confirmado:</span> {date(item.data_pagamento_confirmado)}</p>}
                </div>
                <p className="mt-3 break-all text-[11px] text-[#718578]">Assinatura {item.assinatura_id}</p>
              </article>
            ))}
            {!data.vendas.length && <p className="py-4 text-center text-sm text-[#557564]">Nenhuma assinatura atribuída ainda.</p>}
          </div>
        </section>
      </>}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-2xl border border-[#dbe7de] bg-white p-5"><p className="text-xs font-bold uppercase tracking-wide text-[#557564]">{label}</p><p className="mt-2 text-3xl font-black text-[#173222]">{value}</p></div>;
}
