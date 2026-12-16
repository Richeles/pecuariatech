export const LIMITE_ENVIO_GATEWAY = 4 * 1024 * 1024;

export async function processarFila<T>(
  itens: readonly T[],
  de: number,
  enviar: (item: T, indice: number) => Promise<void>,
  confirmar: (proximo: number) => void,
  pausada: () => boolean,
) {
  let proximo = de;
  while (proximo < itens.length && !pausada()) {
    try {
      await enviar(itens[proximo], proximo);
    } catch (erro) {
      return { proximo, erro };
    }
    proximo += 1;
    confirmar(proximo);
  }
  return { proximo, erro: null };
}

export async function prepararArquivoImportacao(arquivo: File, formatosNura: boolean) {
  const extensao = arquivo.name.split(".").pop()?.toLowerCase();
  if (formatosNura && extensao === "ods") {
    if (arquivo.size > 2 * 1024 * 1024) throw new Error("Use uma planilha ODS de até 2 MB.");
    const xlsx = await import("xlsx");
    const livro = xlsx.read(await arquivo.arrayBuffer(), { type: "array" });
    const planilha = xlsx.write(livro, { bookType: "xlsx", type: "array" });
    const convertido = new File([planilha], arquivo.name.replace(/\.ods$/i, ".xlsx"), {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    if (convertido.size > LIMITE_ENVIO_GATEWAY) throw new Error("Divida a planilha em arquivos menores antes de importar.");
    return convertido;
  }
  if (formatosNura && extensao === "tsv") {
    return new File([arquivo], arquivo.name.replace(/\.tsv$/i, ".csv"), { type: "text/csv" });
  }
  return arquivo;
}
