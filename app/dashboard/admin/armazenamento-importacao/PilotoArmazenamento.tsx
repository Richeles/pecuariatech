"use client";

import { useEffect, useRef, useState } from "react";
import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex } from "@noble/hashes/utils";
import {
  BYTES_POR_PARTE, DURACAO_CONCILIACAO_MS, MAX_BYTES, PARTES_POR_PEDIDO,
} from "@/app/services/importacao/armazenamento/partes";

const ROTA = "/api/importacoes/armazenamento";
const fases: Record<string, string> = {
  reservado: "Reserva aberta",
  enviando: "Envio pendente",
  finalizando: "Finalização pendente",
  armazenado: "Arquivo armazenado",
  cancelando: "Cancelamento pendente",
  excluindo: "Exclusão pendente",
};

type Sessao = {
  id: string;
  bytes: number;
  sha256: string;
  fase: string;
  criado_em: string;
};
type Resposta = {
  sessao?: Sessao;
  sessoes?: Sessao[];
  partes?: number[];
  links?: { numero: number; url: string }[];
  url?: string;
  erro?: string;
};

async function requisitar(body?: object): Promise<Resposta> {
  const res = await fetch(ROTA, {
    credentials: "same-origin", cache: "no-store",
    ...(body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const dados: Resposta | null = await res.json().catch(() => null);
  if (!res.ok || !dados) throw new Error(dados?.erro ?? "A API do piloto não confirmou a operação.");
  return dados;
}

async function calcularHash(stream: ReadableStream<Uint8Array>) {
  const hash = sha256.create();
  const reader = stream.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return bytesToHex(hash.digest());
      hash.update(value);
    }
  } finally {
    reader.releaseLock();
  }
}

export default function PilotoArmazenamento() {
  const [sessoes, setSessoes] = useState<Sessao[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const [erro, setErro] = useState("");
  const [progresso, setProgresso] = useState<{ partes: number; total: number } | null>(null);
  const bloqueio = useRef(false);
  const pausa = useRef(false);

  async function atualizar() {
    const resultado = await requisitar();
    setSessoes(resultado.sessoes ?? []);
    setCarregado(true);
  }

  useEffect(() => {
    void atualizar().catch(causa => setErro(causa.message));
  }, []);

  async function executar(acao: () => Promise<void>) {
    if (bloqueio.current) return;
    bloqueio.current = true;
    pausa.current = false;
    setOcupado(true);
    setErro("");
    setMensagem("");
    setProgresso(null);
    try {
      await acao();
    } catch (causa) {
      setErro(causa instanceof Error ? causa.message : "O piloto não confirmou a operação.");
    } finally {
      await atualizar().catch(() => {});
      setOcupado(false);
      bloqueio.current = false;
    }
  }

  async function enviar(sessao?: Sessao) {
    if (!arquivo || arquivo.size < 1 || arquivo.size > MAX_BYTES) {
      throw new Error("Selecione um arquivo de até 3 GB.");
    }
    if (sessao && sessao.bytes !== arquivo.size) throw new Error("Selecione o mesmo arquivo da sessão.");
    setMensagem("Calculando SHA-256 do arquivo no dispositivo…");
    const hash = await calcularHash(arquivo.stream());
    if (sessao && sessao.sha256 !== hash) throw new Error("O conteúdo difere do arquivo original da sessão.");
    if (pausa.current) return;
    const id = sessao?.id ?? crypto.randomUUID();
    if (!sessao) {
      await requisitar({ acao: "iniciar", id, bytes: arquivo.size, sha256: hash });
    }
    const estado = await requisitar({ acao: "status", id });
    if (estado.sessao?.fase !== "enviando") throw new Error("A sessão ainda aguarda autorização para enviar partes.");
    const partes = new Set(estado.partes);
    const total = Math.ceil(arquivo.size / BYTES_POR_PARTE);
    setMensagem("Enviando diretamente ao armazenamento privado…");
    setProgresso({ partes: partes.size, total });
    const links = new Map<number, string>();
    async function autorizar(numeros: number[]) {
      const resposta = await requisitar({ acao: "assinar_partes", id, numeros });
      for (const link of resposta.links ?? []) links.set(link.numero, link.url);
    }
    async function enviarParte(numero: number, parte: Blob) {
      const url = links.get(numero);
      if (!url) throw new Error("A API não autorizou esta parte.");
      return fetch(url, { method: "PUT", body: parte, credentials: "omit", referrerPolicy: "no-referrer" });
    }
    for (let numero = 1; numero <= total; numero++) {
      if (pausa.current) {
        setMensagem("Envio pausado. Selecione o mesmo arquivo para retomar.");
        return;
      }
      if (partes.has(numero)) continue;
      if (!links.has(numero)) {
        const numeros = Array.from({ length: Math.min(PARTES_POR_PEDIDO, total - numero + 1) }, (_, i) => numero + i)
          .filter(n => !partes.has(n));
        await autorizar(numeros);
      }
      const inicio = (numero - 1) * BYTES_POR_PARTE;
      const parte = arquivo.slice(inicio, inicio + BYTES_POR_PARTE);
      let resposta = await enviarParte(numero, parte);
      if (resposta.status === 403) {
        await resposta.body?.cancel();
        await autorizar([numero]);
        resposta = await enviarParte(numero, parte);
      }
      await resposta.body?.cancel();
      if (!resposta.ok) {
        throw new Error(`O armazenamento não confirmou a parte ${numero}. Retome a sessão para continuar.`);
      }
      links.delete(numero);
      partes.add(numero);
      setProgresso({ partes: partes.size, total });
    }
    await requisitar({ acao: "concluir", id });
    setMensagem("Arquivo armazenado. Use Conferir SHA-256 para validar a cópia.");
  }

  return (
    <section className="space-y-4">
      <label className="block">
        <span className="mb-2 block font-semibold">Arquivo de teste, até 3 GB</span>
        <input type="file" disabled={ocupado || !carregado}
          onChange={event => setArquivo(event.currentTarget.files?.[0] ?? null)} />
      </label>
      <button type="button" className="rounded bg-emerald-800 px-3 py-2 text-white disabled:opacity-50"
        disabled={!arquivo || ocupado || !carregado} onClick={() => void executar(() => enviar())}>
        Iniciar envio
      </button>
      {ocupado && progresso && (
        <button type="button" className="ml-4 underline" onClick={() => { pausa.current = true; }}>
          Pausar o envio
        </button>
      )}
      {progresso && (
        <progress className="block w-full" aria-label="Partes enviadas" value={progresso.partes} max={progresso.total} />
      )}
      {mensagem && <p role="status">{mensagem}</p>}
      {erro && <p role="alert" className="font-medium text-red-800">{erro}</p>}
      {sessoes.length > 0 && (
        <ul className="space-y-3">
          {sessoes.map(sessao => (
            <li key={sessao.id} className="space-y-2 rounded border border-emerald-200 p-3">
              <div className="flex flex-wrap items-center gap-3">
                <strong>{fases[sessao.fase]}</strong>
                <span>{(sessao.bytes / 1_000_000).toLocaleString("pt-BR")} MB</span>
                <span className="font-mono text-xs">{sessao.id.slice(0, 8)}</span>
              </div>
              <div className="flex flex-wrap gap-4">
                {sessao.fase === "enviando" && (
                  <button type="button" className="underline disabled:opacity-50" disabled={!arquivo || ocupado}
                    onClick={() => void executar(() => enviar(sessao))}>Retomar com o arquivo selecionado</button>
                )}
                {sessao.fase === "finalizando" && (
                  <button type="button" disabled={ocupado} className="underline" onClick={() => void executar(async () => {
                    await requisitar({ acao: "concluir", id: sessao.id });
                    setMensagem("Arquivo armazenado.");
                  })}>Confirmar conclusão</button>
                )}
                {sessao.fase === "armazenado" && (
                  <button type="button" disabled={ocupado} className="underline" onClick={() => void executar(async () => {
                    setMensagem("Conferindo a cópia privada em partes…");
                    const { url } = await requisitar({ acao: "verificar", id: sessao.id });
                    if (!url) throw new Error("A API não autorizou a leitura.");
                    const leitura = await fetch(url, { credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer" });
                    if (!leitura.ok || !leitura.body) throw new Error("Não foi possível ler a cópia privada.");
                    if (await calcularHash(leitura.body) !== sessao.sha256) throw new Error("A cópia tem um SHA-256 diferente do original.");
                    setMensagem("Integridade confirmada. O SHA-256 da cópia é igual ao do original.");
                  })}>Conferir SHA-256</button>
                )}
                {(sessao.fase !== "finalizando" || Date.now() - Date.parse(sessao.criado_em) >= DURACAO_CONCILIACAO_MS) && (
                  <button type="button" disabled={ocupado} className="underline" onClick={() => {
                    if (window.confirm("Descartar esta cópia temporária do piloto?")) {
                      void executar(async () => {
                        await requisitar({ acao: "descartar", id: sessao.id });
                        setMensagem("Cópia descartada e reserva liberada.");
                      });
                    }
                  }}>Descartar cópia</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
