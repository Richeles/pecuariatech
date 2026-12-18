"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { conviteCooperativaPath, descontoSugerido, lerReais, lerReaisExatos, painelCooperativaPath, TAMANHOS } from "@/app/lib/cooperativas/pacotes";

import { usoConvenio } from "@/app/lib/cooperativas/uso";
import { checklistCooperado, demonstrativoCooperados } from "@/app/lib/cooperativas/checklist";

type Pacote = {
  id: string;
  nome: string;
  vagas: string | null;
  meses: number;
  desconto: number;
  preco_base_centavos: number;
  preco_base_negociado: boolean;
  preco_vaga_centavos: number;
  total_centavos: string;
  meio_pagamento: "mercadopago" | "banco" | "gratuidade";
  pagamento_direto_forma: "dinheiro" | "pix" | "transferencia" | null;
  expira_em: string | null;
  suspenso_em: string | null;
  checkout_url: string | null;
};
type Convite = { id: string; email: string; criado_em?: string | null; resgatado_em: string | null };
const faixasManejo = {
  abaixo_25: "Menos de 25%",
  de_25_a_49: "De 25% a 49%",
  de_50_a_74: "De 50% a 74%",
  de_75_a_100: "De 75% a 100%",
} as const;

type Acompanhamento = keyof typeof faixasManejo | "insuficiente" | "indisponivel" | null;
type Resposta = { acompanhamento?: Acompanhamento; erro?: string; mensagem?: string; id?: string; pacotes?: Pacote[]; convites?: Convite[]; total?: number; ativadas?: number };

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const inteiro = new Intl.NumberFormat("pt-BR");
const dataChecklist = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" });

function formatarDataChecklist(data: string | null | undefined) {
  return data ? dataChecklist.format(new Date(data)) : "Sem registro";
}

function moedaExata(valor: string) {
  const centavos = BigInt(valor);
  const fracao = String(centavos % 100n).padStart(2, "0");
  return moeda.formatToParts(centavos / 100n)
    .map(parte => parte.type === "fraction" ? fracao : parte.value).join("");
}

const campo = "w-full rounded-lg border border-emerald-800 bg-[#102d21] px-3 py-2 text-white";
const botao = "inline-flex rounded-lg bg-emerald-400 px-4 py-2 font-bold text-[#102d21] hover:bg-emerald-300 disabled:opacity-50";
const formasDiretas = { dinheiro: "Dinheiro", pix: "Pix direto", transferencia: "Transferência bancária" };

async function chamada(url: string, init?: RequestInit) {
  const response = await fetch(url, { cache: "no-store", ...init });
  const data: Resposta = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.erro ?? "Serviço indisponível. Tente novamente.");
  return data;
}

export default function PainelConvenio({ admin = false, lang = "pt", pacoteInicial = "" }: {
  admin?: boolean; lang?: "pt" | "es"; pacoteInicial?: string;
}) {
  const api = admin ? "/api/admin/cooperativas" : "/api/cooperativas";
  const [pacotes, setPacotes] = useState<Pacote[]>([]);
  const [id, setId] = useState(pacoteInicial);
  const [detalhes, setDetalhes] = useState<{ id: string; pagina: number; convites: Convite[]; total: number; ativadas: number; acompanhamento: Acompanhamento } | null>(null);
  const [pagina, setPagina] = useState(0);
  const [atualizacao, setAtualizacao] = useState(0);
  const [vagas, setVagas] = useState("50");
  const [semLimite, setSemLimite] = useState(false);
  const [meses, setMeses] = useState<6 | 12>(12);
  const [desconto, setDesconto] = useState(descontoSugerido(50, 12));
  const [meio, setMeio] = useState("banco");
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const [erro, setErro] = useState("");

  const pacote = id ? pacotes.find(item => item.id === id) : pacotes[0];
  const pacoteId = pacote?.id;
  const carteira = detalhes?.id === pacoteId && detalhes?.pagina === pagina ? detalhes : null;
  const convites = carteira?.convites;
  const agora = Date.now();
  const ativo = Boolean(pacote?.expira_em && !pacote.suspenso_em &&
    Date.parse(pacote.expira_em) > agora);
  const pacoteGratuito = pacote?.meio_pagamento === "gratuidade";

  useEffect(() => {
    const controller = new AbortController();
    chamada(api, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) {
        setPacotes(data.pacotes ?? []);
      }
    }).catch(error => {
      if (!controller.signal.aborted) setErro(error.message);
    });
    return () => controller.abort();
  }, [api, atualizacao]);

  useEffect(() => {
    if (!pacoteId) return;
    const controller = new AbortController();
    chamada(`${api}?pacote=${pacoteId}&pagina=${pagina}`, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) {
        setDetalhes({
          id: pacoteId, pagina, convites: data.convites ?? [], total: data.total ?? 0,
          ativadas: data.ativadas ?? 0, acompanhamento: data.acompanhamento ?? null,
        });
      }
    }).catch(error => {
      if (!controller.signal.aborted) setErro(error.message);
    });
    return () => controller.abort();
  }, [api, pacoteId, pagina, atualizacao]);

  async function enviar(acao: Record<string, unknown>, sucesso: string, destino = api) {
    setOcupado(true);
    setMensagem("");
    setErro("");
    try {
      const resposta = await chamada(destino, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(acao) });
      setId(acao.acao === "criar" ? resposta.id ?? "" : pacoteId ?? "");
      setPagina(0);
      setMensagem(resposta.mensagem ?? sucesso);
      setAtualizacao(versao => versao + 1);
    } catch (error) {
      setErro(error instanceof Error ? error.message : "Falha ao salvar.");
    } finally {
      setOcupado(false);
    }
  }

  function criarPacote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const dados = new FormData(event.currentTarget);
    const base = String(dados.get("base") ?? "").trim();
    const baseCentavos = lerReais(base);
    if (semLimite && meio !== "gratuidade" && !base) {
      setErro("Informe o preço-base do contrato sem limite de vagas.");
      return;
    }
    if (base && !baseCentavos) {
      setErro("Informe o preço-base em reais, com até duas casas decimais.");
      return;
    }
    void enviar({
      acao: "criar", nome: dados.get("nome"), email: dados.get("email"), vagas, semLimite, desconto,
      meses, meio, baseCentavos,
    }, meio === "gratuidade" ? "Pacote gratuito criado. As vagas aguardam sua autorização." : "Pacote criado. As vagas aguardam pagamento.");
  }

  async function copiar(texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setMensagem("Copiado.");
    } catch {
      setMensagem(texto);
    }
  }

  function linkConvite(codigo: string) {
    const caminho = conviteCooperativaPath(lang, codigo);
    return caminho ? new URL(caminho, window.location.origin).href : "";
  }

  const uso = !admin && ativo && carteira && pacote
    ? usoConvenio(pacote, carteira.total, carteira.ativadas) : null;
  const percentual = (valor: number | null) => valor == null ? "—" : valor.toLocaleString("pt-BR") + "%";

  const resumoVagas = carteira && pacote && (
    <dl className="grid gap-3 sm:grid-cols-3" aria-label="Resumo de vagas">
      <div className="rounded-2xl border border-emerald-800 bg-[#173828] p-4">
        <dt className="text-sm text-emerald-100/80">Vagas ativadas</dt>
        <dd className="mt-1 text-2xl font-black">{inteiro.format(carteira.ativadas)}</dd>
      </div>
      <div className="rounded-2xl border border-emerald-800 bg-[#173828] p-4">
        <dt className="text-sm text-emerald-100/80">Convites pendentes</dt>
        <dd className="mt-1 text-2xl font-black">{inteiro.format(carteira.total - carteira.ativadas)}</dd>
      </div>
      <div className="rounded-2xl border border-emerald-800 bg-[#173828] p-4">
        <dt className="text-sm text-emerald-100/80">{ativo ? "Vagas disponíveis" : "Vagas contratadas"}</dt>
        <dd className="mt-1 break-words text-2xl font-black">{pacote.vagas === null
          ? "Sem limite"
          : inteiro.format(BigInt(pacote.vagas) - (ativo ? BigInt(carteira.total) : 0n))}</dd>
      </div>
    </dl>
  );

  return (
    <main className={`mx-auto space-y-5 p-5 text-emerald-50 ${admin ? "max-w-5xl" : "max-w-7xl sm:p-8"}`}>
      <header className={`flex flex-wrap items-center justify-between gap-4 ${admin ? "" : "rounded-3xl border border-emerald-800 bg-gradient-to-r from-[#173222] via-[#204631] to-[#28553b] p-6 sm:p-8"}`}>
        <div>
          <h1 className="text-3xl font-black">{admin ? "Convênios com cooperativas" : "Painel da cooperativa"}</h1>
          {!admin && <p className="mt-2 text-sm text-emerald-100/80">Acompanhe seus pacotes Dominus 360° e gerencie os convites dos cooperados.</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {!admin && <Link href={`/${lang}/dashboard`} prefetch={false} className="text-sm font-bold text-emerald-100 underline underline-offset-4">
            {lang === "es" ? "Panel del productor" : "Painel do produtor"}
          </Link>}
          <button type="button" className={botao} onClick={() => { setErro(""); setAtualizacao(v => v + 1); }}>
            Atualizar
          </button>
        </div>
      </header>

      {!admin && pacote && (
        <nav aria-label="Seções da cooperativa" className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-bold text-emerald-200">
          <a className="underline underline-offset-4" href="#pacote">Pacote e pagamento</a>
          {process.env.NEXT_PUBLIC_NURA_EDUCADORA === "1" && <Link prefetch={false} target="_blank" rel="noopener noreferrer" title="Abrir em outra aba"
            className="underline underline-offset-4" href={`/${lang}/nura-audiovisual?perfil=cooperativa`}>▷ NURA Audiovisual ↗</Link>}
          <a className="underline underline-offset-4" href="#carteira">Carteira e convites</a>
          {ativo && carteira?.acompanhamento && <a className="underline underline-offset-4" href="#acompanhamento">Acompanhamento</a>}
        </nav>
      )}

      {erro && <p role="alert" className="rounded-lg border border-red-500/40 bg-red-950 p-3">{erro}</p>}
      {mensagem && <p role="status" className="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-emerald-950 p-3">{mensagem}</p>}

      {admin && (
        <form onSubmit={criarPacote} className="grid gap-3 rounded-xl border border-emerald-800 p-4 sm:grid-cols-2">
          <p className="text-sm text-emerald-100/80 sm:col-span-2">Use o e-mail confirmado da conta do responsável. Após o cadastro do pacote, o responsável pode entrar pelo login da PecuariaTech.</p>
          <label>Cooperativa <input className={campo} name="nome" required minLength={2} maxLength={120} /></label>
          <label>E-mail do responsável <input className={campo} name="email" type="email" required maxLength={254} /></label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={semLimite} onChange={event => setSemLimite(event.target.checked)} />
            Sem limite de vagas
          </label>
          {!semLimite && <label>Quantidade de vagas
            <input className={campo} inputMode="numeric" pattern="[0-9]+" required list="tamanhos-convenio"
              value={vagas} onChange={event => {
                setVagas(event.target.value);
                setDesconto(descontoSugerido(Number(event.target.value), meses));
              }} />
            <datalist id="tamanhos-convenio">
              {TAMANHOS.map(tamanho => <option key={tamanho} value={tamanho} />)}
            </datalist>
          </label>}
          {meio !== "gratuidade" && <><label>Desconto aprovado (%)
            <input className={campo} type="number" min={0} max={99} required value={desconto}
              onChange={event => setDesconto(Number(event.target.value))} />
          </label>
          <label>{semLimite ? "Preço-base do contrato" : "Preço-base negociado por vaga (opcional)"}
            <input className={campo} name="base" inputMode="decimal" required={semLimite}
              placeholder={semLimite ? undefined : "Em branco para usar o preço vigente"} />
          </label></>}
          <label>{meio === "gratuidade" ? "Vigência a partir da liberação" : "Vigência a partir do pagamento"}
            <select className={campo} value={meses} onChange={event => {
              const prazo = event.target.value === "6" ? 6 : 12;
              setMeses(prazo);
              if (!semLimite) setDesconto(descontoSugerido(Number(vagas), prazo));
            }}>
              <option value="6">6 meses</option><option value="12">12 meses</option>
            </select>
          </label>
          <label>Modalidade
            <select className={campo} value={meio} onChange={event => setMeio(event.target.value)}>
              <option value="banco">Pagamento direto</option>
              <option value="mercadopago">Checkout Mercado Pago</option>
              <option value="gratuidade">Gratuidade integral</option>
            </select>
          </label>
          <button type="submit" className={botao + " justify-self-start"} disabled={ocupado}>Criar pacote</button>
        </form>
      )}

      {id && pacotes.length > 0 && !pacote && (
        <div className="space-y-2 rounded-lg border border-emerald-800 p-4">
          <p>Este pacote não está disponível na sua carteira.</p>
          <button type="button" className={botao} onClick={() => setId("")}>Ver meus pacotes</button>
        </div>
      )}

      {!admin && resumoVagas}

      {uso && <section aria-labelledby="uso-convenio" className="rounded-2xl border border-emerald-800 p-5">
        <h2 id="uso-convenio" className="font-bold">Investimento e uso do convênio</h2>
        <dl className="mt-3 grid gap-4 sm:grid-cols-3">
          <div><dt className="text-sm">Ocupação das vagas</dt>
            <dd className="text-xl font-bold">{uso.ocupacao == null ? "Sem limite" : percentual(uso.ocupacao)}</dd></div>
          <div><dt className="text-sm">Convites convertidos em ativações</dt>
            <dd className="text-xl font-bold">{percentual(uso.adesao)}</dd></div>
          <div><dt className="text-sm">Custo por vaga ativada</dt>
            <dd className="break-words text-xl font-bold">{uso.custoPorAtivacao === null ? "—" : moedaExata(uso.custoPorAtivacao)}</dd></div>
        </dl>
        <p className="mt-3 text-sm text-emerald-100">{uso.custoPorAtivacao === null
          ? "O custo aparecerá após a primeira ativação."
          : "O custo médio divide o valor do pacote completo pelas vagas já ativadas."}</p>
        {carteira && carteira.total > carteira.ativadas &&
          <a href="#carteira" className="mt-2 inline-block underline underline-offset-4">Conferir convites pendentes</a>}
      </section>}

      {pacote && (
        <>
        <section id="pacote" className="scroll-mt-6 space-y-4 rounded-2xl border border-emerald-800 p-4 sm:p-6">
          {!admin && <h2 className="text-lg font-bold">Pacote e pagamento</h2>}
          <label className="block">Pacote
            <select className={campo} value={pacote.id}
              onChange={event => { setId(event.target.value); setPagina(0); setErro(""); setMensagem(""); }}>
              {pacotes.map(item => <option key={item.id} value={item.id}>{item.nome} · {item.vagas === null ? "Sem limite de vagas" : `${inteiro.format(BigInt(item.vagas))} vagas`} · {item.id.slice(0, 8)}</option>)}
            </select>
          </label>
          <p className="font-bold">
            Dominus 360° · {pacote.vagas === null ? "Sem limite de vagas" : `${inteiro.format(BigInt(pacote.vagas))} vagas`} · {pacote.meses} meses · {pacote.desconto}% de desconto
          </p>
          {pacoteGratuito ? <p>Gratuidade integral · <strong>{moedaExata(pacote.total_centavos)} no pacote</strong></p> : (
            pacote.vagas === null ? (
              <p>Base do contrato de {moeda.format(pacote.preco_base_centavos / 100)} · <strong>{moedaExata(pacote.total_centavos)} no pacote</strong></p>
            ) : <p>Base {pacote.preco_base_negociado ? "negociada" : "de tabela"} por vaga de {moeda.format(pacote.preco_base_centavos / 100)}. Com desconto, {moeda.format(pacote.preco_vaga_centavos / 100)} por vaga · <strong>{moedaExata(pacote.total_centavos)} no pacote</strong></p>
          )}
          <p>{pacote.suspenso_em ? "Pacote suspenso" : ativo ? (pacoteGratuito ? "Gratuidade liberada" : "Pagamento confirmado") : pacote.expira_em ? "Vigência encerrada" : pacoteGratuito ? "Aguardando autorização" : "Aguardando pagamento"}</p>
          {pacote.pagamento_direto_forma && <p>Recebimento registrado em {formasDiretas[pacote.pagamento_direto_forma].toLowerCase()}.</p>}
          {pacote.expira_em && <p>Vigência até {new Date(pacote.expira_em).toLocaleDateString("pt-BR")}</p>}
          {admin && <button type="button" className="underline" onClick={() => {
            const caminho = painelCooperativaPath(lang, null);
            void copiar(new URL(caminho, window.location.origin).href);
          }}>Copiar acesso ao painel da cooperativa</button>}

          {!pacote.expira_em && !pacote.suspenso_em && (
            pacote.meio_pagamento === "mercadopago" ? (
              pacote.checkout_url ? (
                <div className="flex flex-wrap gap-3">
                  <a href={pacote.checkout_url} className={botao}>Abrir link de pagamento</a>
                  <button type="button" className="underline" onClick={() => void copiar(pacote.checkout_url ?? "")}>
                    Copiar link de pagamento
                  </button>
                  {admin && <button type="button" className="underline" disabled={ocupado}
                    onClick={() => void enviar({ acao: "conferir_pagamento", pacote: pacote.id }, "Conferência concluída.")}>
                    Conferir no Mercado Pago
                  </button>}
                </div>
              ) : admin ? (
                <button type="button" className={botao} disabled={ocupado}
                  onClick={() => void enviar(
                    { tipo: "cooperativa", pacote: pacote.id },
                    "Link de pagamento disponível.",
                    "/api/checkout/preference"
                  )}>
                  Gerar link de pagamento
                </button>
              ) : <p>Aguarde a emissão do link de pagamento.</p>
            ) : pacoteGratuito ? (
              admin && <button type="button" className={botao} disabled={ocupado}
                onClick={() => void enviar({ acao: "liberar_gratuidade", pacote: pacote.id }, "Gratuidade autorizada. Vagas liberadas.")}>
                {pacote.vagas === null ? "Liberar gratuidade sem limite de vagas" : `Liberar ${inteiro.format(BigInt(pacote.vagas))} vagas gratuitas`}
              </button>
            ) : admin ? (
              <form className="grid gap-3 sm:grid-cols-2" onSubmit={event => {
                event.preventDefault();
                const dados = new FormData(event.currentTarget);
                const valor = lerReaisExatos(String(dados.get("valor") ?? ""));
                if (!valor) {
                  setErro("Informe o valor recebido em reais, com até duas casas decimais.");
                  return;
                }
                void enviar({
                  acao: "confirmar_banco", pacote: pacote.id, referencia: dados.get("referencia"), forma: dados.get("forma"),
                  centavos: valor,
                }, "Recebimento registrado. Vagas liberadas.");
              }}>
                <label>Forma de recebimento
                  <select className={campo} name="forma" defaultValue="dinheiro">
                    {Object.entries(formasDiretas).map(([codigo, rotulo]) => <option key={codigo} value={codigo}>{rotulo}</option>)}
                  </select>
                </label>
                <label>Referência ou recibo (opcional em dinheiro)
                  <input className={campo} name="referencia" minLength={3} maxLength={128} />
                </label>
                <label>Valor recebido em reais <input className={campo} name="valor" inputMode="decimal" required /></label>
                <button className={botao + " justify-self-start"} disabled={ocupado}>Confirmar recebimento</button>
              </form>
            ) : <p>Combine o pagamento direto com a PecuariaTech. Os convites aparecem após a confirmação do recebimento.</p>
          )}

          {admin && resumoVagas}

        </section>

        <section id="carteira" className="scroll-mt-6 space-y-4 rounded-2xl border border-emerald-800 p-4 sm:p-6">
          <h2 className="text-lg font-bold">Carteira e convites</h2>
          {carteira && !convites?.length && (
            <p className="text-sm text-emerald-100/80">
              {ativo ? "Nenhum convite gerado para este pacote." : "A emissão de convites fica disponível durante a vigência do pacote."}
            </p>
          )}

          {ativo && !admin && (
            <form className="flex flex-wrap items-end gap-3" onSubmit={event => {
              event.preventDefault();
              const dados = new FormData(event.currentTarget);
              const emails = String(dados.get("emails") ?? "").trim().split(/[\s,;]+/);
              void enviar({ acao: "convidar", pacote: pacote.id, emails },
                "Convites disponíveis na lista para envio aos cooperados.");
            }}>
              <label className="flex-1">E-mails dos cooperados
                <textarea className={campo} name="emails" required rows={3} maxLength={256000}
                  placeholder="Cole um e-mail por linha" />
              </label>
              <button className={botao} disabled={ocupado}>Gerar convites</button>
            </form>
          )}

          {ativo && !admin && convites?.some(convite => !convite.resgatado_em) && (
            <button type="button" className="underline" onClick={() => {
              const pendentes = convites.filter(convite => !convite.resgatado_em);
              void copiar(pendentes.map(convite => `${convite.email} · ${linkConvite(convite.id)}`).join("\n"));
            }}>Copiar convites pendentes desta página</button>
          )}
          {carteira && carteira.total > 1000 && (
            <div className="flex items-center gap-4">
              <button type="button" className={botao} disabled={pagina === 0} onClick={() => setPagina(p => p - 1)}>
                Anterior
              </button>
              <span>Página {pagina + 1}</span>
              <button type="button" className={botao} disabled={(pagina + 1) * 1000 >= carteira.total}
                onClick={() => setPagina(p => p + 1)}>Próxima</button>
            </div>
          )}

          {!admin && !!convites?.length && (
            <button type="button" className="rounded-lg border border-emerald-700 px-3 py-2 text-sm font-semibold hover:bg-emerald-900"
              onClick={() => {
                const csv = demonstrativoCooperados(convites, pacote, Date.now());
                const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
                const link = document.createElement("a");
                link.href = url;
                link.download = `pecuariatech-cooperados-pagina-${pagina + 1}.csv`;
                link.click();
                window.setTimeout(() => URL.revokeObjectURL(url), 1000);
              }}>Baixar demonstrativo desta página</button>
          )}

          {!!convites?.length && (
            <div className="max-h-96 overflow-auto rounded-xl border border-emerald-800">
              <table className="w-full min-w-[420px] text-left text-sm">
                <thead className="sticky top-0 bg-[#173828] text-emerald-200">
                  <tr><th scope="col" className="p-3">Cooperado</th><th scope="col" className="p-3">Situação</th><th scope="col" className="p-3">Ações</th></tr>
                </thead>
                <tbody>
                  {convites.map(convite => {
                    const checklist = checklistCooperado(convite, pacote, agora);
                    return (
                    <tr key={convite.id} className="border-t border-emerald-800/70">
                      <td className="break-all p-3">{convite.email}</td>
                      <td className="p-3">
                        <span className={`rounded-full px-2 py-1 text-xs font-bold ${convite.resgatado_em && (admin || ativo) ? "bg-emerald-500/20 text-emerald-200" : "bg-amber-400/15 text-amber-200"}`}>
                          {admin ? (convite.resgatado_em ? "Ativado" : "Pendente") : checklist.situacao}
                        </span>
                        {!admin && (
                          <details className="mt-2 min-w-40 text-xs text-emerald-50">
                            <summary className="cursor-pointer text-emerald-200 underline">Ver checklist</summary>
                            <ul className="mt-2 space-y-1">
                              <li>Convite gerado · {formatarDataChecklist(convite.criado_em)}</li>
                              <li>{checklist.resgatado ? "Convite resgatado · " + formatarDataChecklist(convite.resgatado_em) : "Sem resgate registrado"}</li>
                              {pacote.expira_em && <li>Vigência do pacote até {formatarDataChecklist(pacote.expira_em)}</li>}
                              <li className="font-semibold">{checklist.proximo}</li>
                            </ul>
                          </details>
                        )}
                      </td>
                      <td className="p-3">
                        {ativo && !admin && !convite.resgatado_em ? (
                          <div className="flex flex-wrap gap-3">
                            <button type="button" className="underline" onClick={() => void copiar(linkConvite(convite.id))}>
                              Copiar link
                            </button>
                            <button type="button" className="underline" disabled={ocupado} onClick={() => void enviar({ acao: "cancelar", codigo: convite.id }, "Convite cancelado. Vaga disponível.")}>
                              Cancelar convite
                            </button>
                          </div>
                        ) : <span aria-hidden="true">—</span>}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

          {ativo && !admin && carteira?.acompanhamento && (
            <section id="acompanhamento" className="scroll-mt-6 space-y-2 rounded-2xl border border-emerald-800 p-4 sm:p-6">
              <h2 className="font-bold">Movimentação de manejo no mês anterior</h2>
              <p>{carteira.acompanhamento === "insuficiente"
                ? "O indicador aparece quando pelo menos cinco cooperados autorizam e completam um mês de acompanhamento."
                : carteira.acompanhamento === "indisponivel"
                  ? "Indicador temporariamente indisponível."
                  : `${faixasManejo[carteira.acompanhamento]} dos cooperados participantes registraram entrada ou saída de piquete.`}</p>
            </section>
          )}
        </>
      )}
    </main>
  );
}
