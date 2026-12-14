"use client";

import { useState } from "react";
import { cabecalhoPlanilha, LIMITE_LINHAS_IMPORTACAO } from "@/app/lib/importacao-operacional";

type Props = {
  titulo: string;
  orientacao: string;
  colunas: string[];
  obrigatorias: string[];
  endpoint: "/api/nutricao/aplicacoes" | "/api/rebanho";
  action: string;
  onSuccess?: () => void;
};

export default function ImportacaoOperacional(props: Props) {
  const [linhas, setLinhas] = useState<Record<string, string>[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const [erro, setErro] = useState("");

  function baixarModelo() {
    const blob = new Blob(["\uFEFF", props.colunas.join(";"), "\n"], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${props.action}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function lerArquivo(file: File) {
    setLinhas([]);
    setMensagem("");
    setErro("");
    setOcupado(true);
    try {
      if (!/\.(csv|xlsx)$/i.test(file.name) || file.size > 2 * 1024 * 1024) {
        throw new Error("Use CSV ou XLSX com até 2 MB.");
      }
      const xlsx = await import("xlsx");
      const planilha = xlsx.read(await file.arrayBuffer(), { type: "array", raw: true, dateNF: "yyyy-mm-dd", sheetRows: LIMITE_LINHAS_IMPORTACAO + 2 });
      const aba = planilha.Sheets[planilha.SheetNames[0]];
      if (!aba) throw new Error("A planilha está vazia.");
      const dimensao = aba["!fullref"] ?? aba["!ref"];
      if (dimensao && xlsx.utils.decode_range(dimensao).e.r >= LIMITE_LINHAS_IMPORTACAO + 1) {
        throw new Error(`Divida a planilha em arquivos de até ${LIMITE_LINHAS_IMPORTACAO} registros.`);
      }
      const tabela = xlsx.utils.sheet_to_json<string[]>(aba, { header: 1, raw: false, defval: "", blankrows: true });
      const cabecalhos = (tabela.shift() ?? []).map(cabecalhoPlanilha);
      if (props.obrigatorias.some(coluna => !cabecalhos.includes(coluna))) {
        throw new Error(`Colunas obrigatórias: ${props.obrigatorias.join(", ")}.`);
      }
      if (new Set(cabecalhos.filter(Boolean)).size !== cabecalhos.filter(Boolean).length) {
        throw new Error("A planilha contém cabeçalhos duplicados.");
      }
      const registros = tabela.map((cells, index) => ({
        linha: String(index + 2),
        ...Object.fromEntries(props.colunas.map(coluna => [
          coluna,
          String(cells[cabecalhos.indexOf(coluna)] ?? "").trim(),
        ])),
      })).filter(({ linha, ...campos }) => Object.values(campos).some(Boolean));
      if (!registros.length) throw new Error("A primeira aba não contém registros.");
      setLinhas(registros);
    } catch (cause) {
      setErro(cause instanceof Error ? cause.message : "Não foi possível ler a planilha.");
    } finally {
      setOcupado(false);
    }
  }

  async function importar() {
    if (!linhas.length || ocupado) return;
    setOcupado(true);
    setErro("");
    setMensagem("");
    try {
      const response = await fetch(props.endpoint, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: props.action, linhas }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.ok) throw new Error(payload?.error || "A importação falhou.");
      setMensagem(`${payload.inseridos} registros importados. ${payload.reutilizados} já estavam no histórico de importação.`);
      setLinhas([]);
      props.onSuccess?.();
    } catch (cause) {
      setErro(cause instanceof Error ? cause.message : "Não foi possível importar os registros.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
      <h3 className="font-bold">{props.titulo}</h3>
      <p>{props.orientacao}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="font-semibold underline" onClick={baixarModelo}>Baixar modelo CSV</button>
        <label className="font-medium">
          <span className="sr-only">{props.titulo}</span>
          <input type="file" accept=".csv,.xlsx" disabled={ocupado} onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void lerArquivo(file);
          }} />
        </label>
      </div>
      {linhas.length > 0 && (
        <div className="space-y-2">
          <p>{linhas.length} registros na primeira aba. Confira a amostra antes de importar.</p>
          <div className="overflow-auto">
            <table className="text-left text-xs">
              <thead><tr>{props.colunas.map(coluna => <th key={coluna} className="p-1">{coluna}</th>)}</tr></thead>
              <tbody>{linhas.slice(0, 3).map(linha => (
                <tr key={linha.linha}>{props.colunas.map(coluna => <td key={coluna} className="p-1">{linha[coluna] || "—"}</td>)}</tr>
              ))}</tbody>
            </table>
          </div>
          <button type="button" disabled={ocupado} onClick={() => void importar()} className="rounded-lg bg-emerald-800 px-4 py-2 font-semibold text-white disabled:opacity-50">
            {ocupado ? "Importando..." : "Confirmar importação"}
          </button>
        </div>
      )}
      {erro && <p role="alert" className="text-red-800">{erro}</p>}
      {mensagem && <p role="status">{mensagem}</p>}
    </section>
  );
}
