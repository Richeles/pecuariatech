"use client";

import { useEffect, useMemo, useState } from "react";
import ContasBancarias from "./ContasBancarias";
import CopiaTemporaria from "../../components/CopiaTemporaria";
import { cpfCnpj, lerArquivo, lerNfe, unir, sugerir, compativel } from "@/app/lib/financeiro/conciliacao-local";
import { lerExtratoBancario } from "@/app/lib/financeiro/extratos-bancarios";
import type { OpcoesCsv } from "@/app/lib/financeiro/extratos-bancarios";
import type { Nota, Extrato } from "@/app/lib/financeiro/conciliacao-local";

type Revisao = { categoria?: string; descricao?: string; pagamento?: string; excluida?: boolean; extratoId?: string };
type Origem = { arquivo: File; codificacao: "auto" | "utf-8" | "windows-1252" };
const campos = "min-w-0 rounded-lg border border-emerald-400/25 bg-[#0F2A1A] p-2 text-white";
const botao = "rounded-lg bg-emerald-400 px-3 py-2 font-semibold text-[#0F2A1A] disabled:opacity-50";
const brl = (centavos: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(centavos / 100);

export default function ConciliacaoLocal() {
  const [definitivo, setDefinitivo] = useState(false);
  const [origensNota, setOrigensNota] = useState<Record<string, Origem>>({});
  const [origensExtrato, setOrigensExtrato] = useState<Record<string, Origem>>({});
  const [registrados, setRegistrados] = useState<Record<string, boolean>>({});
  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/financeiro/conciliacao", { cache: "no-store", signal: ctrl.signal })
      .then(r => r.ok ? r.json() : null).then(d => { if (d?.ok === true) setDefinitivo(true); }).catch(() => {});
    return () => ctrl.abort();
  }, []);
  const [origemB2, setOrigemB2] = useState<"" | "xml" | "extrato">("");
  const [titular, setTitular] = useState("");
  const [notas, setNotas] = useState<Nota[]>([]);
  const [extratos, setExtratos] = useState<Extrato[]>([]);
  const [revisoes, setRevisoes] = useState<Record<string, Revisao>>({});
  const [conferencia, setConferencia] = useState<Record<string, number>>({});
  const [mensagem, setMensagem] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [pagina, setPagina] = useState(0);
  const [contaCsv, setContaCsv] = useState("");
  const [decimalCsv, setDecimalCsv] = useState<OpcoesCsv["decimal"]>("virgula");
  const [codificacao, setCodificacao] = useState<"auto" | "utf-8" | "windows-1252">("auto");
  const validas = notas.filter(n => !revisoes[n.id]?.excluida);
  const usados = new Set(validas.map(n => revisoes[n.id]?.extratoId).filter(Boolean));
  const conciliadas = validas.filter(n => !!revisoes[n.id]?.extratoId);
  const sugestoes = useMemo(() => sugerir(
    notas.filter(n => !revisoes[n.id]?.excluida && !revisoes[n.id]?.extratoId),
    extratos.filter(e => !notas.some(n => !revisoes[n.id]?.excluida && revisoes[n.id]?.extratoId === e.id))
  ), [notas, extratos, revisoes]);
  const contas = Array.from(new Set(extratos.map(e => e.conta)));

  function atualizar(id: string, patch: Revisao) {
    if (registrados[id]) return;
    setConferencia({});
    setRevisoes(prev => {
      if (patch.extratoId && Object.entries(prev).some(([key, r]) => key !== id && !r.excluida && r.extratoId === patch.extratoId)) return prev;
      return { ...prev, [id]: { ...prev[id], ...patch } };
    });
  }
  async function importar(files: File[], tipo: "xml" | "extrato") {
    if (!files.length || ocupado) return;
    setOcupado(true);
    setConferencia({});
    setMensagem("");
    try {
      if (files.length > 20 || files.reduce((s, f) => s + f.size, 0) > 10 * 1024 * 1024) throw new Error("Importe até 20 arquivos e 10 MB por seleção.");
      if (tipo === "xml" && !/^(?:\d{11}|\d{14})$/.test(cpfCnpj(titular))) throw new Error("Informe o CPF ou CNPJ titular antes do XML.");
      if (tipo === "xml") {
        const novos: Nota[] = [];
        const origens: Record<string, Origem> = {};
        for (const f of files) {
          const nota = lerNfe(await lerArquivo(f, codificacao), titular);
          novos.push(nota); origens[nota.id] = { arquivo:f, codificacao };
        }
        const unidas = unir(notas, novos);
        setNotas(unidas);
        setOrigensNota(prev => ({...origens,...prev}));
        setMensagem("Notas lidas: " + novos.length + ". Novas nesta conferência: " + (unidas.length - notas.length) + ".");
      } else {
        let novos: Extrato[] = [];
        const origens: Record<string, Origem> = {};
        for (const f of files) {
          const linhas = await lerExtratoBancario(await lerArquivo(f, codificacao), f.name, { conta: contaCsv, decimal: decimalCsv });
          novos = unir(novos,linhas);
          for (const e of linhas) origens[e.id] = { arquivo:f, codificacao };
        }
        const unidos = unir(extratos, novos);
        setExtratos(unidos);
        setOrigensExtrato(prev => ({...origens,...prev}));
        setMensagem("Transações lidas: " + novos.length + ". Novas nesta conferência: " + (unidos.length - extratos.length) + ".");
      }
    } catch (e) { setMensagem(e instanceof Error ? e.message : "Falha na leitura."); }
    finally { setOcupado(false); }
  }
  async function conferirLancamentos() {
    if (ocupado) return;
    const pares = notas.slice(pagina * 25, pagina * 25 + 25).flatMap(n => {
      const r = revisoes[n.id];
      const e = !r?.excluida && extratos.find(x => x.id === r?.extratoId && compativel(n, x));
      return e ? [{ id: n.id, nota: n.data, extrato: e.data, centavos: n.centavos, natureza: n.natureza }] : [];
    });
    if (!pares.length) { setMensagem("Confirme primeiro ao menos um vínculo desta página."); return; }
    setOcupado(true);
    setConferencia({});
    try {
      const res = await fetch("/api/financeiro?visao=conciliacao", {
        method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pares: pares.map(({id, ...p}) => p) }),
      });
      const json = await res.json();
      const lista = json?.data?.possiveis;
      if (!res.ok || !Array.isArray(lista) || lista.length !== pares.length ||
          lista.some(v => !Number.isInteger(v) || v < 0 || v > 200)) throw new Error("Não foi possível conferir os lançamentos. Nenhuma gravação realizada.");
      setConferencia(Object.fromEntries(pares.map((p, i) => [p.id, lista[i]])));
      setMensagem("Conferência de possíveis duplicidades concluída. Nenhum lançamento criado.");
    } catch { setMensagem("Consulta indisponível. Nenhum lançamento criado."); }
    finally { setOcupado(false); }
  }
  async function confirmarDefinitivo(n: Nota) {
    const r = revisoes[n.id], e = extratos.find(x => x.id === r?.extratoId);
    const nota = origensNota[n.id], banco = e && origensExtrato[e.id];
    if (!definitivo || ocupado || registrados[n.id] || !r || r.excluida || !e || !nota || !banco ||
      !/\.(ofx|qfx|qbo)$/i.test(banco.arquivo.name) || !r.categoria?.trim() || !r.pagamento ||
      !["PIX","Transferência","Boleto","Cartão de débito","Outros"].includes(r.pagamento)) return;
    if (!window.confirm("Confirmar este único vínculo, armazenar os dois documentos na sua conta e registrar o lançamento se não houver conflito? Você declara que os documentos correspondem à sua atividade. A SEFAZ não foi consultada.")) return;
    setOcupado(true); setMensagem("");
    try {
      const f = new FormData();
      f.set("nfe",nota.arquivo); f.set("ofx",banco.arquivo); f.set("titularDoc",titular);
      f.set("notaId",n.id); f.set("extratoId",e.id); f.set("categoria",r.categoria);
      f.set("descricao",r.descricao ?? n.descricao); f.set("pagamento",r.pagamento);
      f.set("codNfe",nota.codificacao); f.set("codOfx",banco.codificacao); f.set("confirmar","sim");
      const res = await fetch("/api/financeiro/conciliacao",{method:"POST",body:f,cache:"no-store"});
      const data = await res.json();
      if (!res.ok || data.contabilizado !== true || data.arquivado !== true) {
        setMensagem(typeof data.erro === "string" ? data.erro : "Operação não confirmada. Consulte o Financeiro.");
        return;
      }
      setRegistrados(prev => ({...prev,[n.id]:true}));
      setMensagem(data.status === "existente" ? "Vínculo já registrado; nenhum duplicado criado." : "Vínculo conferido e lançamento registrado. Consulte o CFO e a DRE.");
    } catch { setMensagem("Resposta não confirmada. Consulte os lançamentos antes de repetir."); }
    finally { setOcupado(false); }
  }
  function exportar() {
    // Relatório para revisão do próprio usuário, nunca arquivo de lançamentos automáticos.
    const dados = { status: Object.keys(registrados).length ? "conferencia_com_registros_confirmados" : "pre_conciliacao_local_nao_contabilizada", notas: notas.map(n => {
      const r = revisoes[n.id];
      const e = extratos.find(e => e.id === r?.extratoId);
      return { ...n, contabilizado: registrados[n.id] === true, descricao: r?.descricao ?? n.descricao, pagamento: r?.pagamento ?? null, excluida: !!r?.excluida, conciliacao: !r?.excluida && e ? { data: e.data, conta: e.conta, descricao: e.descricao, centavos: e.centavos } : null };
    }), extratosPendentes: extratos.filter(e => !usados.has(e.id)).map(({ id, ...e }) => e) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(dados, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url; a.download = "pre-conciliacao-financeira.json"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <section className="space-y-4 rounded-2xl border border-emerald-400/20 bg-[#1A3F2A]/60 p-4 text-emerald-50">
    <h2 className="text-xl font-bold">Pré-conciliação fiscal e bancária</h2>
    <p className="text-sm text-emerald-100/80">A conferência inicial não envia documentos nem contabiliza. {definitivo ? "A confirmação definitiva explícita de NF-e processada + OFX exige titularidade aprovada e permite arquivar os documentos e confirmar o vínculo se não houver conflito." : "A confirmação definitiva está indisponível até a aprovação da titularidade fiscal e bancária e habilitação do armazenamento. A conferência manual permanece disponível."} A assinatura e situação fiscal não são verificadas na SEFAZ.</p>
    <ContasBancarias />
    <p className="text-xs text-emerald-100/75">Captura automática de NF-e pela SEFAZ: não configurada. Requer certificado digital válido do titular. A importação manual XML permanece disponível.</p>
    <label className="block text-sm">CPF/CNPJ titular da nota (somente nesta sessão)
      <input className={campos + " mt-1 block w-full max-w-xs"} value={titular} inputMode="numeric" maxLength={18} disabled={ocupado || notas.length > 0} onChange={e => setTitular(e.target.value)} />
    </label>
    <div className="grid gap-3 md:grid-cols-2">
      <label className="text-sm">Importar NF-e XML<input className={campos + " mt-1 block w-full"} type="file" accept=".xml" multiple disabled={ocupado} onChange={e => { const f = Array.from(e.target.files ?? []); e.target.value = ""; void importar(f, "xml"); }} /></label>
      <label className="text-sm">Importar extrato bancário<input className={campos + " mt-1 block w-full"} type="file" accept=".ofx,.qfx,.qbo,.csv,.tsv,.xml,.ret,.cnab,.txt" multiple disabled={ocupado} onChange={e => { const f = Array.from(e.target.files ?? []); e.target.value = ""; void importar(f, "extrato"); }} /></label>
    </div>
    <div className="grid gap-3 md:grid-cols-3">
      <label className="text-sm">Conta para CSV/TSV (nome único)
        <input className={campos + " mt-1 block w-full"} value={contaCsv} maxLength={80} disabled={ocupado} placeholder="Ex.: Banco / conta agrícola" onChange={e => setContaCsv(e.target.value)} />
      </label>
      <label className="text-sm">Separador decimal CSV/TSV
        <select className={campos + " mt-1 block w-full"} disabled={ocupado} value={decimalCsv} onChange={e => setDecimalCsv(e.target.value as OpcoesCsv["decimal"])}><option value="virgula">Vírgula (1.234,56)</option><option value="ponto">Ponto (1234.56)</option></select>
      </label>
      <label className="text-sm">Codificação do arquivo
        <select className={campos + " mt-1 block w-full"} disabled={ocupado} value={codificacao} onChange={e => setCodificacao(e.target.value as typeof codificacao)}><option value="auto">Automática / UTF-8</option><option value="utf-8">UTF-8</option><option value="windows-1252">Windows-1252 / ANSI</option></select>
      </label>
    </div>
    {process.env.NEXT_PUBLIC_PILOTO_B2_IMPORTADORES === "1" && <div className="space-y-2">
      <label className="block text-sm">Abrir arquivo de uma cópia temporária existente
        <select className={campos + " mt-1 block w-full"} disabled={ocupado} value={origemB2}
          onChange={e => setOrigemB2(e.target.value as typeof origemB2)}>
          <option value="">Não abrir cópia externa</option>
          <option value="xml">Nota fiscal XML</option>
          <option value="extrato">Extrato bancário</option>
        </select>
      </label>
      {origemB2 && <CopiaTemporaria key={origemB2}
        formatos={origemB2 === "xml" ? ["xml"] : ["ofx", "qfx", "qbo", "csv", "tsv", "xml", "ret", "cnab", "txt"]}
        limiteMB={2} bloqueado={ocupado || (origemB2 === "xml" && !/^(?:\d{11}|\d{14})$/.test(cpfCnpj(titular)))}
        revisar={arquivo => { void importar([arquivo], origemB2); }} />}
      <p className="text-xs">Reutiliza a cópia autorizada e conferida pelo SHA-256, sem criar outra. A retenção temporária e o limite do piloto permanecem.</p>
    </div>}
    <p className="text-xs text-emerald-100/75">OFX, QFX, QBO compatíveis com OFX; CSV/TSV com Data, Descrição, Valor com sinal ou Crédito/Débito e ID opcional; XML camt.053 (v03, v08, v09); CNAB240 extrato segmento E (layout 033). Não importe a mesma conta/período em formatos diferentes: duplicidades entre formatos ou períodos sobrepostos precisam de conferência. Débito/crédito bancário não é classificação contábil.</p>
    <p role="status" className="text-sm">{ocupado ? "Processando conferência..." : mensagem}</p>
    <p className="text-sm">Notas incluídas: {validas.length} · Extratos: {extratos.length} · Conferidas: {conciliadas.length} · Transações sem vínculo: {extratos.length - usados.size}</p>
    <div className="space-y-1">
      <button type="button" className={botao} disabled={ocupado || !conciliadas.length} onClick={() => void conferirLancamentos()}>Conferir lançamentos existentes desta página</button>
      <p className="text-xs">Consulta somente datas, valores e natureza na conta autenticada. Não comprova ausência de duplicidade nem contabiliza.</p>
    </div>
    {contas.length > 0 && <p className="text-sm">Contas identificadas nesta sessão: {contas.join(", ")}</p>}
    {notas.slice(pagina * 25, pagina * 25 + 25).map(n => {
      const r = revisoes[n.id] ?? {};
      const candidatos = extratos.filter(e => compativel(n, e) && (!usados.has(e.id) || e.id === r.extratoId));
      return <article key={n.id} className="space-y-2 rounded-xl border border-emerald-400/20 p-3">
        <p className="font-semibold">{n.data} · {n.natureza} · {brl(n.centavos)}</p>
        <label className="block text-sm">Descrição<input className={campos + " mt-1 block w-full"} value={r.descricao ?? n.descricao} maxLength={200} onChange={e => atualizar(n.id, { descricao: e.target.value })} disabled={ocupado || r.excluida || registrados[n.id]} /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!r.excluida} disabled={ocupado || registrados[n.id]} onChange={e => atualizar(n.id, { excluida: e.target.checked, extratoId: undefined })} /> Fora da atividade — excluir da conferência</label>
        {!r.excluida && <>
          <label className="block text-sm">Forma de pagamento
            <select className={campos + " mt-1 block"} value={r.pagamento ?? ""} disabled={ocupado || registrados[n.id]} onChange={e => atualizar(n.id, { pagamento: e.target.value })}>
              <option value="">Não informada</option>{["Dinheiro","PIX","Transferência","Boleto","Cartão de crédito","Cartão de débito","A prazo","Outros"].map(p => <option key={p}>{p}</option>)}
            </select>
          </label>
          <label className="block text-sm">Vínculo manual — mesmo valor e natureza
            <select className={campos + " mt-1 block w-full"} value={r.extratoId ?? ""} disabled={ocupado || registrados[n.id]} onChange={e => atualizar(n.id, { extratoId: e.target.value || undefined })}>
              <option value="">Sem vínculo</option>{candidatos.map(e => <option key={e.id} value={e.id}>{sugestoes[n.id] === e.id ? "Sugestão · " : ""}{e.data} · {e.conta} · {e.descricao}</option>)}
            </select>
          </label>
          {definitivo && r.extratoId && /\.(ofx|qfx|qbo)$/i.test(origensExtrato[r.extratoId]?.arquivo.name ?? "") &&
            <div className="space-y-2">
              <label className="block text-sm">Categoria contábil
                <input className={campos + " mt-1 block w-full"} maxLength={150} value={r.categoria ?? ""} disabled={ocupado || registrados[n.id]} onChange={e => atualizar(n.id,{categoria:e.target.value})} />
              </label>
              <button type="button" className={botao} disabled={ocupado || registrados[n.id] || !r.categoria?.trim() ||
                !["PIX","Transferência","Boleto","Cartão de débito","Outros"].includes(r.pagamento ?? "")}
                onClick={() => void confirmarDefinitivo(n)}>{registrados[n.id] ? "Registro confirmado" : "Arquivar e confirmar lançamento"}</button>
              <p className="text-xs">Uma nota e uma transação bancária integral da mesma titularidade fiscal e bancária previamente aprovada. Havendo possível duplicidade, não contabiliza novamente. O arquivo permanente continua privado.</p>
            </div>}
          {Object.hasOwn(conferencia, n.id) && <p className="text-sm font-medium">{conferencia[n.id] > 0 ? `Possíveis lançamentos existentes: ${conferencia[n.id]}. Revise no Financeiro.` : "Nenhuma correspondência no intervalo consultado. Não é autorização de gravação."}</p>}
          <p className="text-xs">{r.extratoId ? "Vínculo conferido nesta sessão" : sugestoes[n.id] ? "Sugestão por valor, natureza e até 7 dias. Confirme na lista." : "Pendente de conferência; pagamentos parciais exigem revisão posterior."}</p>
        </>}
      </article>;
    })}
    {notas.length > 25 && <div className="flex gap-2 items-center"><button className={botao} disabled={pagina === 0} onClick={() => setPagina(p => p - 1)}>Anterior</button><span>{pagina + 1} / {Math.ceil(notas.length / 25)}</span><button className={botao} disabled={(pagina + 1) * 25 >= notas.length} onClick={() => setPagina(p => p + 1)}>Próxima</button></div>}
    <details className="text-sm"><summary>Transações bancárias pendentes ({extratos.length - usados.size})</summary><div className="max-h-64 overflow-auto">{extratos.filter(e => !usados.has(e.id)).map(e => <p className="border-b border-emerald-400/10 py-2" key={e.id}>{e.data} · {e.conta} · {e.natureza} · {brl(e.centavos)} · {e.descricao}</p>)}</div></details>
    <div className="flex flex-wrap gap-2"><button className={botao} disabled={ocupado || (!notas.length && !extratos.length)} onClick={exportar}>Baixar relatório de conferência</button><button className="rounded-lg border border-emerald-400/40 px-3 py-2" disabled={ocupado} onClick={() => { setOrigemB2(""); setConferencia({}); setOrigensNota({}); setOrigensExtrato({}); setRegistrados({}); setNotas([]); setExtratos([]); setRevisoes({}); setTitular(""); setContaCsv(""); setDecimalCsv("virgula"); setCodificacao("auto"); setMensagem(""); setPagina(0); }}>Limpar sessão</button></div>
  </section>;
}
