"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";

import type { Extrato } from "@/app/api/rtv/_lib/extrato";
import ExtratoVenda from "./ExtratoVenda";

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
type Sale = { extrato: Extrato | null; id: string; produtor_user_id: string; produtor_email: string; assinatura_id: string; atribuido_em: string };
type Indication = {
  id: string;
  produtor_user_id: string;
  produtor_email: string;
  origem: string;
  vinculo_status: string;
  etapa_funil: "novo_lead" | "contato_iniciado" | "negociacao" | "convertido" | "perdido";
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  criado_em: string;
};
type DashboardData = {
  rtv: { id: string; nome: string; email: string };
  codigo_indicacao: string | null;
  resumo: { produtores_ativos: number; atividades: number; vendas_atribuidas: number; leads_indicados: number; conversoes: number };
  carteira: Producer[];
  atividades: Activity[];
  vendas: Sale[];
  indicacoes: Indication[];
};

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
  const referralUrl = data?.codigo_indicacao
    ? `https://www.pecuariatech.com/cadastro?ref=${encodeURIComponent(data.codigo_indicacao)}&locale=${isEs ? "es" : "pt"}`
    : "";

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

  async function updateIndicationStage(indicationId: string, etapa: Indication["etapa_funil"]) {
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/rtv/indicacoes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ indicacao_id: indicationId, etapa_funil: etapa }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? `Falha HTTP ${response.status}`);
      await load();
      setMessage("Etapa do funil atualizada.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao atualizar indicação.");
    } finally { setBusy(false); }
  }

  async function copyReferralLink() {
    if (!referralUrl) return;
    try {
      await navigator.clipboard.writeText(referralUrl);
      setMessage("Link individual do RTV copiado.");
    } catch {
      setError("Não foi possível copiar automaticamente. Selecione e copie o link exibido.");
    }
  }

  const etapaLabel: Record<Indication["etapa_funil"], string> = {
    novo_lead: "Novo lead",
    contato_iniciado: "Contato iniciado",
    negociacao: "Em negociação",
    convertido: "Pagamento confirmado",
    perdido: "Perdido",
  };

  if (!data && !error) return <p className="rounded-xl border border-[#dbe7de] bg-white p-6 text-sm text-[#557564]">Carregando painel RTV...</p>;

  return (
    <div className="space-y-8">
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
      {message && <p role="status" className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">{message}</p>}

      {data && <>
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <Metric label={isEs ? "Productores activos" : "Produtores ativos"} value={String(data.resumo.produtores_ativos)} />
          <Metric label="Leads indicados" value={String(data.resumo.leads_indicados)} />
          <Metric label="Conversões" value={String(data.resumo.conversoes)} />
          <Metric label={isEs ? "Actividades registradas" : "Atividades registradas"} value={String(data.resumo.atividades)} />
          <Metric label={isEs ? "Ventas atribuidas" : "Vendas atribuídas"} value={String(data.resumo.vendas_atribuidas)} />
        </section>

        <section className="rounded-2xl border border-[#dbe7de] bg-white p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="text-lg font-black text-[#173222]">Meu link individual de indicação</h2>
              <p className="mt-1 max-w-2xl text-sm text-[#557564]">Um link permanente para compartilhar com todos os produtores. Cada cadastro cria uma identificação própria no Supabase e, quando o código é válido, entra automaticamente na sua carteira.</p>
            </div>
            {data.codigo_indicacao && <span className="h-fit rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-black text-emerald-800">{data.codigo_indicacao}</span>}
          </div>
          {referralUrl ? (
            <div className="mt-4 flex flex-col gap-3 sm:flex-row">
              <input readOnly value={referralUrl} aria-label="Link individual de indicação" className={inputClass} />
              <button type="button" className={buttonClass} onClick={() => void copyReferralLink()}>Copiar link</button>
            </div>
          ) : (
            <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">O código será exibido quando a estrutura de indicações estiver habilitada na base. Seu painel e suas atividades atuais continuam disponíveis.</p>
          )}
        </section>

        <section className="rounded-2xl border border-[#dbe7de] bg-white p-6">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-lg font-black text-[#173222]">Funil das minhas indicações</h2>
              <p className="mt-1 text-sm text-[#557564]">A etapa de pagamento confirmado é atualizada pelo processamento oficial da venda e não pode ser marcada manualmente.</p>
            </div>
            <span className="text-xs font-semibold text-[#557564]">{data.indicacoes.length} lead(s)</span>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-[#dbe7de] text-xs uppercase text-[#557564]"><tr><th className="py-3 pr-3">Produtor</th><th className="py-3 pr-3">Origem</th><th className="py-3 pr-3">Campanha</th><th className="py-3 pr-3">Entrada</th><th className="py-3">Etapa</th></tr></thead>
              <tbody>
                {data.indicacoes.map((item) => <tr key={item.id} className="border-b border-[#edf2ee]">
                  <td className="py-3 pr-3 font-medium text-[#173222]"><span>{item.produtor_email || item.produtor_user_id}</span><span className="mt-1 block font-mono text-[10px] text-[#718578]" title={item.produtor_user_id}>ID Supabase: {item.produtor_user_id.slice(0, 12)}…</span></td>
                  <td className="py-3 pr-3 text-[#557564]">{item.origem === "rtv_link" ? "Link RTV" : item.origem}</td>
                  <td className="py-3 pr-3 text-[#557564]">{[item.utm_source, item.utm_medium, item.utm_campaign].filter(Boolean).join(" / ") || "—"}</td>
                  <td className="py-3 pr-3 text-[#557564]">{date(item.criado_em)}</td>
                  <td className="py-3">
                    {item.etapa_funil === "convertido" ? <span className="rounded-full bg-green-50 px-3 py-1 text-xs font-bold text-green-800">Pagamento confirmado</span> : (
                      <select aria-label={`Etapa de ${item.produtor_email || "produtor"}`} className="min-h-9 rounded-lg border border-[#cbd9ce] bg-white px-2 text-xs text-[#173222]" value={item.etapa_funil} disabled={busy} onChange={(e) => void updateIndicationStage(item.id, e.target.value as Indication["etapa_funil"])}>
                        <option value="novo_lead">Novo lead</option><option value="contato_iniciado">Contato iniciado</option><option value="negociacao">Em negociação</option><option value="perdido">Perdido</option>
                      </select>
                    )}
                  </td>
                </tr>)}
                {!data.indicacoes.length && <tr><td colSpan={5} className="py-6 text-center text-[#557564]">Nenhuma indicação vinculada a este RTV.</td></tr>}
              </tbody>
            </table>
          </div>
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
                  {data.carteira.map((item) => <tr key={item.id} className="border-b border-[#edf2ee]"><td className="py-3 pr-3 font-medium text-[#173222]"><span>{item.produtor_email || item.produtor_user_id}</span><span className="mt-1 block font-mono text-[10px] text-[#718578]" title={item.produtor_user_id}>ID Supabase: {item.produtor_user_id.slice(0, 12)}…</span></td><td className="py-3 text-[#557564]">{date(item.data_atribuicao)}</td></tr>)}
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
                  <p className="mt-1 font-mono text-[10px] text-[#718578]" title={item.produtor_user_id}>ID Supabase: {item.produtor_user_id.slice(0, 12)}…</p>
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
          <h2 className="text-lg font-black text-[#173222]">{isEs ? "Ventas y comisiones" : "Vendas e comissões"}</h2>
          <p className="mt-1 text-sm text-[#557564]">{isEs
            ? "10% sobre pagos confirmados de todos los planes durante 12 meses desde la atribución. Los reembolsos ajustan la comisión."
            : "10% sobre pagamentos confirmados de todos os planos nos 12 meses a partir da atribuição da venda. Estornos ajustam a comissão."}</p>
          <div className="mt-4 space-y-3">
            {data.vendas.length === 100 && <p className="text-xs">{isEs ? "100 ventas más recientes" : "100 vendas mais recentes"}</p>}
            {data.vendas.map(item => <ExtratoVenda key={item.id} es={isEs} email={item.produtor_email}
              atribuicao={item.atribuido_em} extrato={item.extrato} />)}
            {!data.vendas.length && <p className="py-4 text-sm text-[#557564]">{isEs ? "Aún no hay ventas atribuidas." : "Nenhuma venda atribuída até o momento."}</p>}
          </div>
        </section>
      </>}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-2xl border border-[#dbe7de] bg-white p-5"><p className="text-xs font-bold uppercase tracking-wide text-[#557564]">{label}</p><p className="mt-2 text-3xl font-black text-[#173222]">{value}</p></div>;
}
