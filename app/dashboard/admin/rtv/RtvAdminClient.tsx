"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";

type Colaborador = {
  id: string;
  user_id: string;
  nome: string;
  email: string;
  ativo: boolean;
  criado_em: string;
  codigo_indicacao: string | null;
};

type Indicacao = {
  id: string;
  rtv_id: string | null;
  rtv_nome: string | null;
  produtor_user_id: string;
  produtor_email: string;
  codigo_indicacao: string | null;
  origem: string;
  vinculo_status: string;
  etapa_funil: string;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  criado_em: string;
};
type RtvActivity = {
  id: string;
  rtv_id: string;
  rtv_nome: string;
  produtor_user_id: string;
  produtor_email: string;
  tipo: string;
  titulo: string;
  descricao: string | null;
  status: string;
  proxima_acao: string | null;
  criado_em: string;
};

type Usuario = { id: string; email: string; created_at: string };
type CarteiraItem = {
  id: string;
  rtv_id: string;
  produtor_user_id: string;
  produtor_email: string;
  status: "ativa" | "encerrada";
  data_atribuicao: string;
  data_encerramento: string | null;
  rtv_colaboradores?: { nome?: string; email?: string } | null;
};
type Venda = {
  id: string;
  rtv_id: string;
  produtor_user_id: string;
  assinatura_id: string;
  atribuido_em: string;
  plano: string | null;
  status_assinatura: string | null;
  rtv_colaboradores?: { nome?: string; email?: string }[] | null;
};

type Comissao = {
  id: string;
  rtv_id: string;
  assinatura_id: string;
  produtor_user_id: string;
  payment_id: string;
  plano_pago: string | null;
  periodo_pago: string | null;
  valor_base: number | string;
  percentual: number | string;
  valor_comissao: number | string;
  ajustes_total: number;
  saldo_liquido: number;
  status: string;
  situacao_repasse: string;
  ocorrido_em: string;
  limite_comissao_em: string;
  pago_em: string | null;
  liberado_em: string | null;
  rtv_colaboradores?: { nome?: string; email?: string }[] | null;
};

type ResumoComissoes = {
  quantidade: number;
  comissao_bruta_total: number;
  ajustes_estorno_total: number;
  saldo_liquido_total: number;
  repasse_pendente: number;
  repasse_liberado: number;
  repasse_pago: number;
  repasse_suspenso: number;
};

type SubscriptionOption = {
  id: string;
  user_id: string;
  rtv_id: string;
  plano: string;
  produtor_email: string;
  data_inicio: string | null;
};

type ApiData = {
  colaboradores: Colaborador[];
  usuarios_disponiveis: Usuario[];
  produtores_disponiveis: Usuario[];
  assinaturas_disponiveis: SubscriptionOption[];
  indicacoes: Indicacao[];
  atividades: RtvActivity[];
  historico_completo?: boolean;
  historico_erro?: string | null;
};

const inputClass = "min-h-11 w-full rounded-xl border border-[#cbd9ce] bg-white px-3 py-2 text-sm text-[#173222] outline-none focus:border-[#398052] focus:ring-2 focus:ring-[#398052]/15";
const buttonClass = "min-h-11 rounded-xl bg-[#173222] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#28553b] disabled:cursor-not-allowed disabled:opacity-50";

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("pt-BR");
}

function referralUrl(code: string) {
  return `https://www.pecuariatech.com/cadastro?ref=${encodeURIComponent(code)}`;
}

function formatCurrency(value: number | string) {
  const amount = Number(value);
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(Number.isFinite(amount) ? amount : 0);
}

async function readError(response: Response) {
  const body = await response.json().catch(() => ({}));
  const messages: Record<string, string> = {
    email_already_registered_use_existing_user: "Este e-mail já possui conta. Use a opção de vincular usuário existente.",
    rtv_already_registered: "Este usuário já está cadastrado como RTV.",
    producer_already_assigned_close_current_first: "O produtor já possui RTV. Encerre a atribuição atual antes de transferir.",
    subscription_not_active: "A assinatura informada não está ativa.",
    producer_not_in_rtv_active_portfolio: "A assinatura pertence a um produtor fora da carteira ativa deste RTV.",
    subscription_already_attributed: "Esta assinatura já possui atribuição comercial.",
    rtv_schema_not_ready: "A estrutura RTV ainda não foi instalada no Supabase de produção.",
    invite_sent_but_rtv_link_failed: "O convite já foi enviado, mas o vínculo RTV não foi concluído. Use 'Vincular usuário existente' para finalizar sem reenviar o convite.",
  };
  return messages[body.error] ?? body.error ?? `Falha HTTP ${response.status}`;
}

export default function RtvAdminClient({ lang = "pt" }: { lang?: string }) {
  const isEs = lang === "es";
  const [data, setData] = useState<ApiData>({ colaboradores: [], usuarios_disponiveis: [], produtores_disponiveis: [], assinaturas_disponiveis: [], indicacoes: [], atividades: [] });
  const [carteira, setCarteira] = useState<CarteiraItem[]>([]);
  const [vendas, setVendas] = useState<Venda[]>([]);
  const [comissoes, setComissoes] = useState<Comissao[]>([]);
  const [resumoComissoes, setResumoComissoes] = useState<ResumoComissoes | null>(null);
  const [nomeConvite, setNomeConvite] = useState("");
  const [nomeExistente, setNomeExistente] = useState("");
  const [email, setEmail] = useState("");
  const [usuarioExistente, setUsuarioExistente] = useState("");
  const [rtvSelecionado, setRtvSelecionado] = useState("");
  const [produtorSelecionado, setProdutorSelecionado] = useState("");
  const [assinaturaSelecionada, setAssinaturaSelecionada] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function copyReferralLink(code: string) {
    try {
      await navigator.clipboard.writeText(referralUrl(code));
      setMessage("Link individual do RTV copiado.");
      setError("");
    } catch {
      setError("Não foi possível copiar o link do RTV.");
    }
  }

  const load = useCallback(async () => {
    setError("");
    const [rtvResponse, carteiraResponse, vendasResponse] = await Promise.all([
      fetch("/api/admin/rtv", { cache: "no-store" }),
      fetch("/api/admin/rtv/carteira", { cache: "no-store" }),
      fetch("/api/admin/rtv/vendas", { cache: "no-store" }),
    ]);

    if (!rtvResponse.ok) throw new Error(await readError(rtvResponse));
    if (!carteiraResponse.ok) throw new Error(await readError(carteiraResponse));
    if (!vendasResponse.ok) throw new Error(await readError(vendasResponse));

    const [rtvData, carteiraData, vendasData] = await Promise.all([
      rtvResponse.json(), carteiraResponse.json(), vendasResponse.json(),
    ]);
    setData({
      ...rtvData,
      indicacoes: rtvData.indicacoes ?? [],
      atividades: rtvData.atividades ?? [],
    });
    setCarteira(carteiraData.carteira ?? []);
    setVendas(vendasData.vendas ?? []);
    setComissoes(vendasData.comissoes ?? []);
    setResumoComissoes(vendasData.resumo_comissoes ?? null);
    const activeRtvIds = new Set((rtvData.colaboradores ?? []).filter((item: Colaborador) => item.ativo).map((item: Colaborador) => item.id));
    const availableProducers: Usuario[] = rtvData.produtores_disponiveis ?? [];
    const firstActiveRtvId = rtvData.colaboradores?.find((item: Colaborador) => item.ativo)?.id || "";
    setRtvSelecionado((current) => activeRtvIds.has(current) ? current : firstActiveRtvId);
    setProdutorSelecionado((current) => availableProducers.some((item) => item.id === current) ? current : (availableProducers[0]?.id || ""));
  }, []);

  useEffect(() => {
    void load().catch((err) => setError(err instanceof Error ? err.message : "Falha ao carregar RTV."));
  }, [load]);

  useEffect(() => {
    const available = data.assinaturas_disponiveis.filter((item) => item.rtv_id === rtvSelecionado);
    setAssinaturaSelecionada((current) => available.some((item) => item.id === current) ? current : (available[0]?.id || ""));
  }, [rtvSelecionado, data.assinaturas_disponiveis]);

  async function submitJson(url: string, method: string, payload: Record<string, unknown>) {
    const response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) throw new Error(await readError(response));
    return response.json();
  }

  async function registerInvite(event: FormEvent) {
    event.preventDefault();
    setBusy("invite"); setError(""); setMessage("");
    try {
      const result = await submitJson("/api/admin/rtv", "POST", { nome: nomeConvite, email });
      setNomeConvite(""); setEmail("");
      setMessage(result.invite_sent ? "Convite enviado e colaborador cadastrado." : "Colaborador cadastrado.");
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível cadastrar."); }
    finally { setBusy(""); }
  }

  async function linkExisting(event: FormEvent) {
    event.preventDefault();
    setBusy("existing"); setError(""); setMessage("");
    try {
      if (!usuarioExistente) throw new Error("Selecione um usuário.");
      await submitJson("/api/admin/rtv", "POST", { nome: nomeExistente, user_id: usuarioExistente });
      setNomeExistente(""); setUsuarioExistente("");
      setMessage("Usuário existente vinculado como RTV.");
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível vincular."); }
    finally { setBusy(""); }
  }

  async function toggleRtv(item: Colaborador) {
    setBusy(item.id); setError(""); setMessage("");
    try {
      await submitJson("/api/admin/rtv", "PATCH", { rtv_id: item.id, ativo: !item.ativo });
      setMessage(item.ativo ? "Acesso RTV desativado." : "Acesso RTV ativado.");
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Falha ao atualizar RTV."); }
    finally { setBusy(""); }
  }

  async function assignProducer(event: FormEvent) {
    event.preventDefault();
    setBusy("assign"); setError(""); setMessage("");
    try {
      await submitJson("/api/admin/rtv/carteira", "POST", {
        rtv_id: rtvSelecionado,
        produtor_user_id: produtorSelecionado,
      });
      setMessage("Produtor atribuído à carteira RTV.");
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Falha ao atribuir produtor."); }
    finally { setBusy(""); }
  }

  async function closeAssignment(item: CarteiraItem) {
    setBusy(item.id); setError(""); setMessage("");
    try {
      await submitJson("/api/admin/rtv/carteira", "PATCH", {
        assignment_id: item.id,
        motivo_encerramento: "Encerramento administrativo de carteira",
      });
      setMessage("Atribuição encerrada. O histórico foi preservado.");
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Falha ao encerrar atribuição."); }
    finally { setBusy(""); }
  }

  async function assignSale(event: FormEvent) {
    event.preventDefault();
    setBusy("sale"); setError(""); setMessage("");
    try {
      await submitJson("/api/admin/rtv/vendas", "POST", { rtv_id: rtvSelecionado, assinatura_id: assinaturaSelecionada });
      setAssinaturaSelecionada("");
      setMessage("Assinatura ativa vinculada ao RTV. Nenhum dado financeiro foi duplicado.");
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Falha ao atribuir venda."); }
    finally { setBusy(""); }
  }

  const ativos = data.colaboradores.filter((item) => item.ativo);
  const carteiraAtiva = carteira.filter((item) => item.status === "ativa");

  return (
    <div className="space-y-8">
      <div id="rtv-overview" className="scroll-mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Metric label={isEs ? "RTV activos" : "RTVs ativos"} value={String(ativos.length)} />
        <Metric label={isEs ? "Productores asignados" : "Produtores atribuídos"} value={String(carteiraAtiva.length)} />
        <Metric label="Indicações" value={String(data.indicacoes.length)} />
        <Metric label="Atividades registradas" value={String(data.atividades.length)} />
        <Metric label={isEs ? "Ventas atribuidas" : "Vendas atribuídas"} value={String(vendas.length)} />
      </div>

      {message && <p role="status" className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">{message}</p>}
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

      <section id="rtv-invites" className="scroll-mt-6 grid gap-6 xl:grid-cols-2">
        <form onSubmit={registerInvite} className="space-y-4 rounded-2xl border border-[#dbe7de] bg-white p-6">
          <div>
            <h2 className="text-lg font-black text-[#173222]">Convidar novo colaborador</h2>
            <p className="mt-1 text-sm text-[#557564]">Envia um convite pelo Supabase Auth e cria o vínculo RTV ativo.</p>
          </div>
          <input className={inputClass} value={nomeConvite} onChange={(e) => setNomeConvite(e.target.value)} placeholder="Nome completo" minLength={2} maxLength={120} required />
          <input className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail do colaborador" type="email" required />
          <button className={buttonClass} disabled={!!busy}>{busy === "invite" ? "Enviando convite..." : "Convidar e cadastrar RTV"}</button>
        </form>

        <form onSubmit={linkExisting} className="space-y-4 rounded-2xl border border-[#dbe7de] bg-white p-6">
          <div>
            <h2 className="text-lg font-black text-[#173222]">Vincular usuário existente</h2>
            <p className="mt-1 text-sm text-[#557564]">Use quando o colaborador já possui uma conta PecuariaTech.</p>
          </div>
          <input className={inputClass} value={nomeExistente} onChange={(e) => setNomeExistente(e.target.value)} placeholder="Nome operacional do colaborador" minLength={2} maxLength={120} required />
          <select className={inputClass} value={usuarioExistente} onChange={(e) => setUsuarioExistente(e.target.value)} required>
            <option value="">Selecione a conta existente</option>
            {data.usuarios_disponiveis.map((user) => <option key={user.id} value={user.id}>{user.email || user.id}</option>)}
          </select>
          <button className={buttonClass} disabled={!!busy || !data.usuarios_disponiveis.length}>{busy === "existing" ? "Vinculando..." : "Vincular como RTV"}</button>
        </form>
      </section>

      <section id="rtv-team" className="scroll-mt-6 rounded-2xl border border-[#dbe7de] bg-white p-6">
        <h2 className="text-lg font-black text-[#173222]">Colaboradores RTV</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-[#dbe7de] text-xs uppercase text-[#557564]"><tr><th className="py-3 pr-3">Nome</th><th className="py-3 pr-3">E-mail</th><th className="py-3 pr-3">Código do link</th><th className="py-3 pr-3">Situação</th><th className="py-3">Ação</th></tr></thead>
            <tbody>
              {data.colaboradores.map((item) => (
                <tr key={item.id} className="border-b border-[#edf2ee]">
                  <td className="py-3 pr-3 font-semibold text-[#173222]">{item.nome}</td>
                  <td className="py-3 pr-3 text-[#557564]">{item.email}</td>
                  <td className="py-3 pr-3">
                    <div className="font-mono text-xs text-[#28553b]">{item.codigo_indicacao ?? "Disponível após ativação da migration"}</div>
                    {item.codigo_indicacao && item.ativo && <button type="button" className="mt-1 text-[10px] font-bold text-[#28553b] underline" onClick={() => void copyReferralLink(item.codigo_indicacao!)}>Copiar link permanente</button>}
                    {item.codigo_indicacao && !item.ativo && <span className="mt-1 block text-[10px] text-[#718578]">Link suspenso enquanto o RTV estiver inativo</span>}
                  </td>
                  <td className="py-3 pr-3"><span className={item.ativo ? "rounded-full bg-green-50 px-3 py-1 text-xs font-bold text-green-800" : "rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-600"}>{item.ativo ? "Ativo" : "Inativo"}</span></td>
                  <td className="py-3"><button type="button" className="text-sm font-bold text-[#28553b] underline" disabled={!!busy} onClick={() => void toggleRtv(item)}>{busy === item.id ? "Salvando..." : item.ativo ? "Desativar" : "Ativar"}</button></td>
                </tr>
              ))}
              {!data.colaboradores.length && <tr><td colSpan={5} className="py-6 text-center text-[#557564]">Nenhum colaborador RTV cadastrado.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section id="rtv-monitor" className="scroll-mt-6 space-y-6 rounded-2xl border border-[#dbe7de] bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-[#173222]">Monitoramento de indicações e atividades RTV</h2>
            <p className="mt-1 text-sm text-[#557564]">Visão consolidada do Admin Master: todos os cadastros, origem, campanha, evolução do funil e atividades registradas pelos colaboradores.</p>
          </div>
          <button type="button" className={buttonClass} disabled={!!busy} onClick={() => void load().catch((err) => setError(err instanceof Error ? err.message : "Falha ao atualizar RTV."))}>Atualizar painel</button>
        </div>
        {data.historico_completo === false && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">O histórico comercial não foi totalmente consultado. A estrutura de indicações pode ainda não estar ativa no Supabase compartilhado; o restante do painel RTV continua disponível.</p>}
        <div className="grid gap-6 xl:grid-cols-2">
          <div className="min-w-0">
            <h3 className="font-bold text-[#173222]">Indicações e origem dos cadastros</h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="border-b border-[#dbe7de] uppercase text-[#557564]"><tr><th className="py-2 pr-2">RTV</th><th className="py-2 pr-2">Produtor</th><th className="py-2 pr-2">Origem / campanha</th><th className="py-2 pr-2">Vínculo</th><th className="py-2">Etapa</th></tr></thead>
                <tbody>
                  {data.indicacoes.map((item) => <tr key={item.id} className="border-b border-[#edf2ee]">
                    <td className="py-2 pr-2">{item.rtv_nome ?? "—"}</td>
                    <td className="py-2 pr-2"><span>{item.produtor_email || item.produtor_user_id}</span><span className="mt-1 block font-mono text-[10px] text-[#718578]" title={item.produtor_user_id}>ID Supabase: {item.produtor_user_id.slice(0, 12)}…</span></td>
                    <td className="py-2 pr-2">{[item.origem, item.utm_source, item.utm_medium, item.utm_campaign].filter(Boolean).join(" · ")}</td>
                    <td className="py-2 pr-2">{item.vinculo_status}</td>
                    <td className="py-2">{item.etapa_funil}</td>
                  </tr>)}
                  {!data.indicacoes.length && <tr><td colSpan={5} className="py-5 text-center text-[#557564]">Nenhuma indicação registrada nesta fonte.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
          <div className="min-w-0">
            <h3 className="font-bold text-[#173222]">Atividades dos colaboradores</h3>
            <div className="mt-3 space-y-2">
              {data.atividades.map((item) => <article key={item.id} className="rounded-xl border border-[#edf2ee] p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div><p className="text-sm font-bold text-[#173222]">{item.titulo}</p><p className="mt-1 text-xs text-[#557564]">{item.rtv_nome} · {item.produtor_email || item.produtor_user_id} · {item.tipo}</p><p className="mt-1 font-mono text-[10px] text-[#718578]" title={item.produtor_user_id}>ID Supabase: {item.produtor_user_id.slice(0, 12)}…</p></div>
                  <span className="rounded-full bg-[#edf5ef] px-2 py-1 text-[10px] font-bold text-[#28553b]">{item.status}</span>
                </div>
                {item.descricao && <p className="mt-2 whitespace-pre-wrap text-xs text-[#557564]">{item.descricao}</p>}
                <p className="mt-2 text-[10px] text-[#718578]">{formatDate(item.criado_em)}{item.proxima_acao ? ` · Próxima ação: ${formatDate(item.proxima_acao)}` : ""}</p>
              </article>)}
              {!data.atividades.length && <p className="py-5 text-center text-sm text-[#557564]">Nenhuma atividade registrada.</p>}
            </div>
          </div>
        </div>
      </section>

      <section id="rtv-portfolio" className="scroll-mt-6 grid gap-6 xl:grid-cols-2">
        <form onSubmit={assignProducer} className="space-y-4 rounded-2xl border border-[#dbe7de] bg-white p-6">
          <h2 className="text-lg font-black text-[#173222]">Atribuir produtor à carteira</h2>
          <select className={inputClass} value={rtvSelecionado} onChange={(e) => setRtvSelecionado(e.target.value)} required>
            <option value="">Selecione o RTV</option>
            {ativos.map((item) => <option key={item.id} value={item.id}>{item.nome} — {item.email}</option>)}
          </select>
          <select className={inputClass} value={produtorSelecionado} onChange={(e) => setProdutorSelecionado(e.target.value)} required>
            <option value="">Selecione o usuário/produtor</option>
            {data.produtores_disponiveis.map((user) => <option key={user.id} value={user.id}>{user.email || user.id}</option>)}
          </select>
          <button className={buttonClass} disabled={!!busy || !ativos.length || !data.produtores_disponiveis.length}>{busy === "assign" ? "Atribuindo..." : "Atribuir produtor"}</button>
        </form>

        <form onSubmit={assignSale} className="space-y-4 rounded-2xl border border-[#dbe7de] bg-white p-6">
          <h2 className="text-lg font-black text-[#173222]">Vincular assinatura confirmada</h2>
          <p className="text-sm text-[#557564]">Atribui ao RTV somente uma assinatura com status ativo e cujo produtor esteja na carteira ativa dele.</p>
          <select
            className={inputClass}
            value={rtvSelecionado}
            onChange={(e) => {
              const nextRtvId = e.target.value;
              setRtvSelecionado(nextRtvId);
            }}
            required
          >
            <option value="">Selecione o RTV</option>
            {ativos.map((item) => <option key={item.id} value={item.id}>{item.nome}</option>)}
          </select>
          <select className={inputClass} value={assinaturaSelecionada} onChange={(e) => setAssinaturaSelecionada(e.target.value)} required>
            <option value="">Selecione uma assinatura ativa da carteira</option>
            {data.assinaturas_disponiveis.filter((item) => item.rtv_id === rtvSelecionado).map((item) => (
              <option key={item.id} value={item.id}>{item.produtor_email || item.user_id} — {item.plano} — {item.id.slice(0, 8)}</option>
            ))}
          </select>
          <button className={buttonClass} disabled={!!busy || !ativos.length || !assinaturaSelecionada}>{busy === "sale" ? "Vinculando..." : "Atribuir venda ao RTV"}</button>
        </form>
      </section>

      <section id="rtv-history" className="scroll-mt-6 rounded-2xl border border-[#dbe7de] bg-white p-6">
        <h2 className="text-lg font-black text-[#173222]">Histórico de carteira</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-[#dbe7de] text-xs uppercase text-[#557564]"><tr><th className="py-3 pr-3">RTV</th><th className="py-3 pr-3">Produtor</th><th className="py-3 pr-3">Atribuição</th><th className="py-3 pr-3">Situação</th><th className="py-3">Ação</th></tr></thead>
            <tbody>
              {carteira.map((item) => (
                <tr key={item.id} className="border-b border-[#edf2ee]">
                  <td className="py-3 pr-3">{item.rtv_colaboradores?.nome ?? item.rtv_id}</td>
                  <td className="py-3 pr-3">{item.produtor_email || item.produtor_user_id}</td>
                  <td className="py-3 pr-3">{formatDate(item.data_atribuicao)}</td>
                  <td className="py-3 pr-3">{item.status === "ativa" ? "Ativa" : "Encerrada"}</td>
                  <td className="py-3">{item.status === "ativa" ? <button className="font-bold text-red-700 underline" disabled={!!busy} onClick={() => void closeAssignment(item)}>Encerrar</button> : "—"}</td>
                </tr>
              ))}
              {!carteira.length && <tr><td colSpan={5} className="py-6 text-center text-[#557564]">Nenhuma atribuição registrada.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section id="rtv-commissions" className="scroll-mt-6 rounded-2xl border border-[#dbe7de] bg-white p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg font-black text-[#173222]">Comissões RTV</h2>
            <p className="mt-1 text-sm text-[#557564]">
              Livro-razão completo das comissões originadas por pagamentos confirmados no Mercado Pago. O percentual é o registrado para cada pagamento; os totais e o histórico exibido consideram todos os registros consultados.
            </p>
          </div>
          {resumoComissoes && (
            <span className="text-xs font-semibold text-[#557564]">
              {resumoComissoes.quantidade} pagamento(s) com comissão
            </span>
          )}
        </div>

        {resumoComissoes && (
          <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Metric label="Comissão bruta" value={formatCurrency(resumoComissoes.comissao_bruta_total)} />
            <Metric label="Ajustes de estorno" value={formatCurrency(resumoComissoes.ajustes_estorno_total)} />
            <Metric label="Saldo líquido" value={formatCurrency(resumoComissoes.saldo_liquido_total)} />
            <Metric label="Repasse pendente" value={formatCurrency(resumoComissoes.repasse_pendente)} />
            <Metric label="Repasse liberado" value={formatCurrency(resumoComissoes.repasse_liberado)} />
            <Metric label="Repasse pago" value={formatCurrency(resumoComissoes.repasse_pago)} />
          </div>
        )}

        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[1150px] text-left text-sm">
            <thead className="border-b border-[#dbe7de] text-xs uppercase text-[#557564]">
              <tr>
                <th className="py-3 pr-3">RTV</th>
                <th className="py-3 pr-3">Assinatura</th>
                <th className="py-3 pr-3">Pagamento</th>
                <th className="py-3 pr-3">Plano e ciclo</th>
                <th className="py-3 pr-3">Base paga</th>
                <th className="py-3 pr-3">Percentual</th>
                <th className="py-3 pr-3">Comissão</th>
                <th className="py-3 pr-3">Ajustes</th>
                <th className="py-3 pr-3">Repasse</th>
                <th className="py-3">Data</th>
              </tr>
            </thead>
            <tbody>
              {comissoes.map((item) => (
                <tr key={item.id} className="border-b border-[#edf2ee]">
                  <td className="py-3 pr-3 font-semibold text-[#173222]">
                    {item.rtv_colaboradores?.[0]?.nome ?? item.rtv_id}
                    <span className="mt-1 block text-[10px] font-normal text-[#718578]" title={item.produtor_user_id}>Produtor: {data.indicacoes.find((lead) => lead.produtor_user_id === item.produtor_user_id)?.produtor_email || item.produtor_user_id.slice(0, 12) + "…"}</span>
                  </td>
                  <td className="py-3 pr-3 font-mono text-xs" title={item.assinatura_id}>
                    {item.assinatura_id.slice(0, 8)}
                  </td>
                  <td className="py-3 pr-3 font-mono text-xs" title={item.payment_id}>
                    {item.payment_id.slice(-10)}
                  </td>
                  <td className="py-3 pr-3 capitalize">
                    {item.plano_pago?.replaceAll("_", " ") ?? "—"}
                    {item.periodo_pago && <span className="block text-xs">{item.periodo_pago}</span>}
                  </td>
                  <td className="py-3 pr-3">{formatCurrency(item.valor_base)}</td>
                  <td className="py-3 pr-3">{Number(item.percentual).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%</td>
                  <td className="py-3 pr-3 font-bold">{formatCurrency(item.valor_comissao)}</td>
                  <td className="py-3 pr-3">{formatCurrency(item.ajustes_total)}</td>
                  <td className="py-3 pr-3">
                    <span>{item.situacao_repasse}</span>
                    <span className="mt-1 block text-[10px] text-[#718578]">comissão: {item.status}</span>
                  </td>
                  <td className="py-3">{formatDate(item.ocorrido_em)}</td>
                </tr>
              ))}
              {!comissoes.length && (
                <tr>
                  <td colSpan={10} className="py-6 text-center text-[#557564]">
                    Nenhuma comissão registrada. O registro é criado pelo webhook após confirmação do pagamento e validação da carteira RTV na data do pagamento.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {resumoComissoes && (
          <p className="mt-3 text-[11px] text-[#718578]">
            Repasse suspenso: {formatCurrency(resumoComissoes.repasse_suspenso)}. O resumo é somente leitura e não libera nem efetua pagamentos.
          </p>
        )}
      </section>

      <section id="rtv-sales" className="scroll-mt-6 rounded-2xl border border-[#dbe7de] bg-white p-6">
        <h2 className="text-lg font-black text-[#173222]">Vendas atribuídas</h2>
        <p className="mt-1 text-sm text-[#557564]">A lista mostra somente os identificadores comerciais. Valores e pagamentos permanecem exclusivamente em assinaturas e Mercado Pago.</p>
        <div className="mt-4 space-y-2">
          {vendas.map((item) => <div key={item.id} className="flex flex-col justify-between gap-1 rounded-xl border border-[#edf2ee] p-3 text-sm sm:flex-row"><div><span className="font-semibold text-[#173222]">{item.rtv_colaboradores?.[0]?.nome ?? item.rtv_id}</span><p className="mt-1 text-xs text-[#557564]">Produtor: {data.indicacoes.find((lead) => lead.produtor_user_id === item.produtor_user_id)?.produtor_email || item.produtor_user_id}</p></div><span className="text-[#557564]">Plano {item.plano ?? "n/d"} · Assinatura {item.assinatura_id} · {formatDate(item.atribuido_em)}</span></div>)}
          {!vendas.length && <p className="py-4 text-center text-sm text-[#557564]">Nenhuma venda atribuída.</p>}
        </div>
      </section>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-2xl border border-[#dbe7de] bg-white p-5"><p className="text-xs font-bold uppercase tracking-wide text-[#557564]">{label}</p><p className="mt-2 text-3xl font-black text-[#173222]">{value}</p></div>;
}
