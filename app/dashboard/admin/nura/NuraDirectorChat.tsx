"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { FormEvent } from "react";

type NotionSource = {
  title: string;
  url: string;
  last_edited_time?: string | null;
  blocks_read?: number;
  truncated?: boolean;
};

type NotionMetadata = {
  connected: boolean;
  status: string;
  note: string;
  sources?: NotionSource[];
  context_chars?: number;
};

type DirectorMessage = {
  role: "user" | "assistant";
  content: string;
  notion?: NotionMetadata;
};

type DirectorApiResponse = {
  ok?: boolean;
  resposta?: string;
  error?: string;
  metadata?: {
    notion_connected?: boolean;
    notion?: NotionMetadata;
  };
};

const MAX_QUESTION_LENGTH = 8000;

function describeRequestError(code: string | undefined, status: number): string {
  if (status === 401 || status === 403 || code === "admin_master_authorization_required") {
    return "Acesso negado. Entre com uma sessão autorizada do Admin Master.";
  }

  if (code === "nura_executive_route_missing") return "O runtime Render respondeu, mas a rota executiva /nura/diretoria não está registrada na versão ativa.";
  if (code === "nura_internal_token_mismatch") return "O gateway e o runtime Render não validaram a mesma autorização interna. Nenhuma credencial deve ser informada no chat.";
  if (code === "nura_executive_contract_mismatch") return "O runtime Render recebeu um formato de dados incompatível. A consulta foi interrompida sem alterar registros.";
  if (code === "nura_executive_runtime_error") return "O runtime Render respondeu com erro na execução da Diretoria. Confira o status e os logs da NURA.";

  if (code === "nura_runtime_configuration_missing" || code === "nura_runtime_url_invalid") {
    return "A configuracao da conexao com o runtime precisa ser verificada. Nenhuma credencial deve ser informada nesta conversa.";
  }

  if (status === 504 || code === "nura_executive_timeout") {
    return "A consulta excedeu o tempo permitido. Tente novamente mais tarde.";
  }

  return "Não foi possível concluir a consulta executiva. Verifique o estado do gateway e tente novamente.";
}

function normalizeAssistantMarkdown(content: string): string {
  return content.replace(/\\([*_#|>.-])/g, "$1");
}
export default function NuraDirectorChat() {
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<DirectorMessage[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = question.trim();

    if (!text || sending || text.length > MAX_QUESTION_LENGTH) return;

    setSending(true);
    setError(null);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 65000);

    try {
      const response = await fetch("/api/admin/nura", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({ pergunta: text }),
        signal: controller.signal,
      });

      const payload = (await response.json().catch(() => null)) as DirectorApiResponse | null;

      if (!response.ok) {
        setError(describeRequestError(payload?.error, response.status));
        return;
      }

      if (!payload || typeof payload.resposta !== "string" || !payload.resposta.trim()) {
        setError("A resposta recebida do runtime executivo está vazia ou em formato invalido.");
        return;
      }

      setMessages((current) => [
        ...current,
        { role: "user", content: text },
        {
          role: "assistant",
          content: payload.resposta!.trim(),
          ...(payload.metadata?.notion ? { notion: payload.metadata.notion } : {}),
        },
      ]);
      setQuestion("");
    } catch (cause) {
      const aborted = cause instanceof Error && cause.name === "AbortError";
      setError(
        aborted
          ? "A consulta demorou mais que o limite permitido. Tente novamente."
          : "Não foi possível conectar ao gateway executivo."
      );
    } finally {
      window.clearTimeout(timeoutId);
      setSending(false);
    }
  }

  return (
    <section className="rounded-3xl border border-[#d7e5cf] bg-[#dce7dc] p-7 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-[#173222]">Converse com a NURA Diretoria</h2>
          <p className="mt-2 text-sm leading-relaxed text-[#557564]">
            Assessoria executiva da PecuariaTech, em modo consultivo e somente leitura.
          </p>
        </div>
        <span className="rounded-full bg-[#dfeadf] px-4 py-2 text-xs font-bold text-[#28553b]">
          CEO no controle
        </span>
      </div>

      <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-950">
        A NURA consulta fontes oficiais do Supabase em modo somente leitura. A conta Admin Master pode consultar seus próprios lançamentos; a atividade financeira dos produtores é apresentada somente por contagens agregadas, sem valores, descrições ou extratos individuais. Fontes legadas são exibidas apenas por quantidade até conciliação. Logs, latência de APIs e falhas de autenticação só são declarados conectados quando a leitura estiver confirmada.
      </div>

      <div
        className="mt-5 max-h-[460px] min-h-36 space-y-4 overflow-y-auto rounded-2xl border border-[#e5eee7] bg-[#eff5ef] p-4"
        role="log"
        aria-live="polite"
        aria-label="Histórico desta conversa com a NURA"
      >
        {messages.length === 0 && !sending && (
          <p className="text-sm leading-relaxed text-[#668071]">
            Inicie uma consulta executiva. A NURA apresentará análises e recomendações, distinguindo fatos fornecidos, hipóteses e informações que ainda precisam ser verificadas.
          </p>
        )}

        {messages.map((message, index) => (
          <div
            key={`${message.role}-${index}`}
            className={`rounded-2xl p-4 text-sm leading-relaxed ${
              message.role === "user"
                ? "ml-6 bg-[#e5eee6] text-[#173222]"
                : "mr-6 border border-[#d7e5cf] bg-[#e4eee5] text-[#263b2e]"
            }`}
          >
            <p className="mb-2 text-xs font-black uppercase tracking-wide text-[#557564]">
              {message.role === "user" ? "CEO" : "NURA Diretoria"}
            </p>
            {message.role === "assistant" ? (
              <div className="max-w-full overflow-hidden text-sm leading-7">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    h1: ({ children }) => (
                      <h1 className="mb-3 mt-5 text-xl font-black text-[#173222] first:mt-0">
                        {children}
                      </h1>
                    ),
                    h2: ({ children }) => (
                      <h2 className="mb-2 mt-5 text-lg font-black text-[#173222]">
                        {children}
                      </h2>
                    ),
                    h3: ({ children }) => (
                      <h3 className="mb-2 mt-4 text-base font-bold text-[#173222]">
                        {children}
                      </h3>
                    ),
                    p: ({ children }) => (
                      <p className="mb-3 whitespace-pre-wrap last:mb-0">
                        {children}
                      </p>
                    ),
                    ul: ({ children }) => (
                      <ul className="mb-4 list-disc space-y-1 pl-6">
                        {children}
                      </ul>
                    ),
                    ol: ({ children }) => (
                      <ol className="mb-4 list-decimal space-y-1 pl-6">
                        {children}
                      </ol>
                    ),
                    li: ({ children }) => (
                      <li className="pl-1">{children}</li>
                    ),
                    strong: ({ children }) => (
                      <strong className="font-bold text-[#173222]">
                        {children}
                      </strong>
                    ),
                    blockquote: ({ children }) => (
                      <blockquote className="my-4 border-l-4 border-[#8eae98] bg-[#dfeadf] px-4 py-3 text-[#45614f]">
                        {children}
                      </blockquote>
                    ),
                    hr: () => <hr className="my-5 border-[#dbe7de]" />,
                    a: ({ href, children }) => (
                      <a
                        href={href}
                        className="font-semibold text-[#28553b] underline underline-offset-2"
                      >
                        {children}
                      </a>
                    ),
                    table: ({ children }) => (
                      <div className="my-4 max-w-full overflow-x-auto rounded-xl border border-[#dbe7de]">
                        <table className="w-full min-w-max border-collapse text-left text-xs">
                          {children}
                        </table>
                      </div>
                    ),
                    th: ({ children }) => (
                      <th className="border-b border-[#dbe7de] bg-[#e7efe8] px-3 py-3 font-bold text-[#173222]">
                        {children}
                      </th>
                    ),
                    td: ({ children }) => (
                      <td className="border-b border-[#e5eee7] px-3 py-2 align-top">
                        {children}
                      </td>
                    ),
                    pre: ({ children }) => (
                      <pre className="my-4 max-w-full overflow-x-auto rounded-xl bg-[#173222] p-4 text-xs leading-6 text-[#f1f6f2]">
                        {children}
                      </pre>
                    ),
                    code: ({ children, className }) => (
                      <code
                        className={`rounded bg-[#e7efe8] px-1 py-0.5 font-mono text-[0.9em] text-[#173222] ${className ?? ""}`}
                      >
                        {children}
                      </code>
                    ),
                  }}
                >
                  {normalizeAssistantMarkdown(message.content)}
                </ReactMarkdown>
                {message.notion && (
                  <div className="mt-4 rounded-xl border border-[#dbe7de] bg-[#dce7dc] p-3 text-xs leading-relaxed text-[#557564]">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong>Conhecimento institucional Notion</strong>
                      <span className={`rounded-full px-2 py-1 font-bold ${message.notion.connected ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                        {message.notion.connected ? "Consultado" : "Não conectado"}
                      </span>
                    </div>
                    <p className="mt-2">{message.notion.note}</p>
                    {message.notion.sources && message.notion.sources.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                        {message.notion.sources.map((source) => (
                          <a
                            key={source.url}
                            href={source.url}
                            target="_blank"
                            rel="noreferrer"
                            className="font-semibold underline underline-offset-2"
                          >
                            {source.title}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <p className="whitespace-pre-wrap">{message.content}</p>
            )}
          </div>
        ))}

        {sending && (
          <p className="mr-6 rounded-2xl border border-[#d7e5cf] bg-[#e4eee5] p-4 text-sm text-[#557564]">
            NURA está elaborando a análise executiva...
          </p>
        )}
      </div>

      {error && (
        <p className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={() => setQuestion("Gere o Relatório Operacional 360° da PecuariaTech com base no snapshot atual. Separe fatos, fontes vazias, fontes indisponíveis, riscos, atividade agregada dos produtores, governança de planos, integridade das integrações e situação corporativa. Não inclua valores ou detalhes financeiros individuais dos produtores. Não invente dados e destaque o que exige minha decisão.")}
        disabled={sending}
        className="mt-5 inline-flex items-center justify-center rounded-xl border border-[#28553b] bg-[#dfeadf] px-5 py-3 text-sm font-bold text-[#173222] transition hover:bg-[#e4eee6] disabled:cursor-not-allowed disabled:opacity-50"
      >
        Gerar relatório operacional 360°
      </button>

      <form onSubmit={handleSubmit} className="mt-5 space-y-3">
        <label htmlFor="nura-director-question" className="block text-sm font-bold text-[#173222]">
          Pergunta ou assunto executivo
        </label>
        <textarea
          id="nura-director-question"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          maxLength={MAX_QUESTION_LENGTH}
          rows={4}
          disabled={sending}
          placeholder="Ex.: Quais informações preciso reunir para avaliar o fluxo de caixa da empresa?"
          className="w-full resize-y rounded-2xl border border-[#dbe7de] bg-[#dce7dc] p-4 text-sm text-[#173222] outline-none transition focus:border-[#28553b] focus:ring-2 focus:ring-[#28553b]/15 disabled:bg-gray-50"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-[#668071]">
            {question.length.toLocaleString("pt-BR" )}/{MAX_QUESTION_LENGTH} caracteres. Conversa não persistida.
          </span>
          <button
            type="submit"
            disabled={sending || !question.trim() || question.length > MAX_QUESTION_LENGTH}
            className="inline-flex items-center justify-center rounded-xl bg-[#173222] px-6 py-3 text-sm font-bold text-white transition hover:bg-[#28553b] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {sending ? "Analisando..." : "Consultar NURA"}
          </button>
        </div>
      </form>
    </section>
  );
}