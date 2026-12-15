"use client";

import { useState } from "react";
import { enviarArquivoNura } from "@/app/lib/enviar-arquivo-nura";
import { LIMITE_ARQUIVO_NURA } from "@/app/lib/limite-upload-nura";
import { LIMITE_LINHAS_IMPORTACAO } from "@/app/lib/importacao-operacional";
import { previaImportacaoNura, tabelasMarkdown } from "@/app/lib/previa-importacao-nura";

const FORMATOS = ".csv,.xls,.xlsx,.ods,.tsv,.txt,.md,.pdf,.docx";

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

  function baixarModeloCsv() {
    const blob = new Blob(["\uFEFF", props.colunas.join(";"), "\n"], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${props.action}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function baixarModeloExcel() {
    setErro("");
    try {
      const xlsx = await import("xlsx");
      const livro = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(livro, xlsx.utils.aoa_to_sheet([props.colunas]), "Registros");
      xlsx.writeFile(livro, `${props.action}.xlsx`);
    } catch {
      setErro("Não foi possível gerar o modelo Excel.");
    }
  }

  async function lerArquivo(file: File) {
    setLinhas([]);
    setMensagem("");
    setErro("");
    setOcupado(true);
    try {
      const extensao = file.name.toLowerCase().split(".").pop() ?? "";
      if (!FORMATOS.split(",").includes(`.${extensao}`) || file.size > LIMITE_ARQUIVO_NURA) {
        throw new Error("Use CSV, XLS, XLSX, ODS, TSV, TXT, MD, PDF ou DOCX com até 50 MB.");
      }
      if (extensao === "pdf" || extensao === "docx") {
        const tipo = props.endpoint === "/api/rebanho" ? "previa_nura_rebanho" : "previa_nura_nutricao";
        const response = await enviarArquivoNura(file, tipo);
        const body = await response.json().catch(() => null);
        if (!response.ok || !body) throw new Error(body?.error || "Não foi possível ler o documento.");
        setLinhas(previaImportacaoNura([...body.tabelas, ...tabelasMarkdown(body.linhas)], body.linhas, props));
        return;
      }

      const xlsx = await import("xlsx");
      const texto = ["txt", "md"].includes(extensao) ? (await file.text()).split(/\r?\n/) : [];
      const opcoes = { raw: true, dateNF: "yyyy-mm-dd", sheetRows: LIMITE_LINHAS_IMPORTACAO + 12 };
      const planilha = texto.length
        ? xlsx.read(texto.join("\n"), { ...opcoes, type: "string" })
        : xlsx.read(await file.arrayBuffer(), { ...opcoes, type: "array" });
      const tabelas = planilha.SheetNames.map(nome => {
        const aba = planilha.Sheets[nome];
        if (aba["!fullref"] && aba["!fullref"] !== aba["!ref"]) {
          throw new Error(`A aba "${nome}" excede o limite de leitura. Divida o arquivo em partes menores.`);
        }
        return xlsx.utils.sheet_to_json<string[]>(aba, { header: 1, raw: false, defval: "", blankrows: false });
      });
      setLinhas(previaImportacaoNura([...tabelasMarkdown(texto), ...tabelas], texto, props));
    } catch (cause) {
      setErro(cause instanceof Error ? cause.message : "Não foi possível ler a planilha.");
    } finally {
      setOcupado(false);
    }
  }

  async function importar() {
    if (!linhas.length || ocupado) return;
    if (linhas.some(linha => props.obrigatorias.some(coluna => !linha[coluna]?.trim()))) {
      setErro("Preencha os campos obrigatórios destacados antes de confirmar.");
      return;
    }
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
        <button type="button" className="font-semibold underline" onClick={baixarModeloCsv}>Modelo CSV</button>
        <button type="button" className="font-semibold underline" onClick={() => void baixarModeloExcel()}>Modelo Excel</button>
        <label className="font-medium">
          <span className="sr-only">{props.titulo}</span>
          <input type="file" accept={FORMATOS} disabled={ocupado} onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void lerArquivo(file);
          }} />
        </label>
      </div>
      <p className="text-xs">CSV, Excel, ODS, TSV, TXT, MD, PDF pesquisável ou DOCX · até 50 MB</p>
      {linhas.length > 0 && (
        <div className="space-y-2">
          <p>{linhas.length} registros identificados. Confira os dados e complete os campos obrigatórios antes de confirmar.</p>
          <div className="max-h-72 overflow-auto">
            <table className="text-left text-xs">
              <thead><tr>{props.colunas.map(coluna => <th key={coluna} className="p-1">{coluna}</th>)}</tr></thead>
              <tbody>{linhas.map(linha => (
                <tr key={linha.linha}>{props.colunas.map(coluna => (
                  <td key={coluna} className="p-1">
                    <input
                      aria-label={`${coluna} do registro ${linha.linha}`}
                      aria-invalid={props.obrigatorias.includes(coluna) && !linha[coluna]?.trim()}
                      className="w-28 rounded border border-emerald-200 bg-white p-1 aria-[invalid=true]:border-red-600"
                      value={linha[coluna] ?? ""}
                      disabled={ocupado}
                      onChange={event => {
                        const valor = event.currentTarget.value;
                        setLinhas(atuais => atuais.map(registro => registro.linha === linha.linha ? { ...registro, [coluna]: valor } : registro));
                      }}
                    />
                  </td>
                ))}</tr>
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
