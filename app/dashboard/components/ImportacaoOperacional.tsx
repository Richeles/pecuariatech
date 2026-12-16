"use client";

import CopiaTemporaria from "@/app/dashboard/components/CopiaTemporaria";

import { useEffect, useRef, useState } from "react";
import { lerPartesCsv } from "@/app/lib/csv-em-partes";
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
  const [separador, setSeparador] = useState<";" | ",">(";");
  const [emPartes, setEmPartes] = useState(false);
  const [confirmados, setConfirmados] = useState(0);
  const sequencia = useRef<ReturnType<typeof lerPartesCsv> | null>(null);
  const linhasRevisadas = useRef(0);

  useEffect(() => () => { void sequencia.current?.return(undefined); }, []);

  async function avancar() {
    const cursor = sequencia.current;
    if (!cursor) return false;
    const resultado = await cursor.next();
    if (resultado.done === true) {
      sequencia.current = null;
      setEmPartes(false);
      return false;
    }
    const registros = previaImportacaoNura([resultado.value], [], props);
    setLinhas(registros.map((registro, indice) => ({
      ...registro, linha: String(linhasRevisadas.current + indice + 1),
    })));
    return true;
  }

  async function iniciarCsvEmPartes(arquivo: File) {
    setOcupado(true);
    setErro("");
    setMensagem("");
    setLinhas([]);
    setConfirmados(0);
    linhasRevisadas.current = 0;
    try {
      await sequencia.current?.return(undefined);
      sequencia.current = lerPartesCsv(arquivo, separador, LIMITE_LINHAS_IMPORTACAO);
      setEmPartes(true);
      if (!await avancar()) throw new Error("O CSV precisa ter cabeçalho e pelo menos um registro.");
    } catch (cause) {
      await sequencia.current?.return(undefined);
      sequencia.current = null;
      setEmPartes(false);
      setErro(cause instanceof Error ? cause.message : "Não foi possível ler o CSV.");
    } finally {
      setOcupado(false);
    }
  }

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
      await sequencia.current?.return(undefined);
      sequencia.current = null;
      setEmPartes(false);
      setConfirmados(0);
      const extensao = file.name.toLowerCase().split(".").pop() ?? "";
      if (!FORMATOS.split(",").includes(`.${extensao}`) || file.size > 2 * 1024 * 1024) {
        throw new Error("Use CSV, XLS, XLSX, ODS, TSV, TXT, MD, PDF ou DOCX com até 2 MB.");
      }
      if (extensao === "pdf" || extensao === "docx") {
        const form = new FormData();
        form.append("file", file);
        form.append("tipo", props.endpoint === "/api/rebanho" ? "previa_nura_rebanho" : "previa_nura_nutricao");
        const response = await fetch("/api/upload-arquivo", { method: "POST", credentials: "same-origin", body: form });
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
      setMensagem(`${payload.inseridos} registros importados. ${payload.reutilizados} já estavam no histórico.`);
      setLinhas([]);
      if (emPartes) {
        linhasRevisadas.current += linhas.length;
        setConfirmados(linhasRevisadas.current);
        try {
          if (await avancar()) return;
        } catch (cause) {
          await sequencia.current?.return(undefined);
          sequencia.current = null;
          setEmPartes(false);
          setErro("As partes confirmadas foram preservadas. " + (cause instanceof Error ? cause.message : "Não foi possível ler a próxima parte."));
          return;
        }
      }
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
          <input type="file" accept={FORMATOS} disabled={ocupado || emPartes} onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void lerArquivo(file);
          }} />
        </label>
      </div>
      <CopiaTemporaria formatos={FORMATOS.split(",").map(ext => ext.slice(1))} limiteMB={2} csvGrande
        bloqueado={ocupado || emPartes || linhas.length > 0}
        revisar={file => file.name.toLowerCase().endsWith(".csv") ? iniciarCsvEmPartes(file) : lerArquivo(file)} />
      <p className="text-xs">Leitura individual de CSV, Excel, ODS, TSV, TXT, MD, PDF pesquisável ou DOCX · até 2 MB</p>
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-emerald-200 p-3">
        <label className="text-xs font-medium">Separador do CSV{" "}
          <select value={separador} disabled={ocupado || emPartes}
            onChange={evento => setSeparador(evento.target.value === "," ? "," : ";")}>
            <option value=";">Ponto e vírgula</option>
            <option value=",">Vírgula</option>
          </select>
        </label>
        <label className="text-xs font-medium">CSV em partes (UTF-8){" "}
          <input type="file" accept=".csv" disabled={ocupado || emPartes} onChange={evento => {
            const arquivo = evento.currentTarget.files?.[0];
            evento.currentTarget.value = "";
            if (arquivo) void iniciarCsvEmPartes(arquivo);
          }} />
        </label>
        {emPartes && <button type="button" disabled={ocupado} className="text-xs underline" onClick={() => {
          void sequencia.current?.return(undefined);
          sequencia.current = null;
          setEmPartes(false);
          setLinhas([]);
          setMensagem("Leitura encerrada. Os registros confirmados continuam salvos.");
          if (confirmados) props.onSuccess?.();
        }}>Encerrar leitura</button>}
      </div>
      {confirmados > 0 && <p role="status">{confirmados} registros de partes confirmadas ou já existentes.</p>}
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
            {ocupado ? "Importando..." : emPartes ? "Confirmar parte e avançar" : "Confirmar importação"}
          </button>
        </div>
      )}
      {erro && <p role="alert" className="text-red-800">{erro}</p>}
      {mensagem && <p role="status">{mensagem}</p>}
    </section>
  );
}
