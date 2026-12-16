const MAX_REGISTRO = 64 * 1024;
const MAX_PARTE = 256 * 1024;

async function* lerRegistros(arquivo: Blob, separador: ";" | ",") {
  const leitor = arquivo.stream().getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let campos: string[] = [];
  let valor = "";
  let estado: "livre" | "aspas" | "fechado" = "livre";
  let tamanho = 0;
  let ignorarLf = false;

  function fecharCampo() {
    campos.push(valor);
    valor = "";
    estado = "livre";
  }

  try {
    for (;;) {
      const { value, done } = await leitor.read();
      const texto = decoder.decode(value, { stream: !done });
      for (const caractere of texto) {
        if (ignorarLf) {
          ignorarLf = false;
          if (caractere === "\n") continue;
        }
        if (++tamanho > MAX_REGISTRO) throw new Error("Um registro CSV excede o tamanho máximo de leitura.");
        if (estado === "aspas") {
          if (caractere === '"') estado = "fechado";
          else valor += caractere;
          continue;
        }
        if (estado === "fechado" && caractere === '"') {
          valor += '"';
          estado = "aspas";
          continue;
        }
        if (caractere === separador) {
          fecharCampo();
        } else if (caractere === "\r" || caractere === "\n") {
          fecharCampo();
          if (campos.some(campo => campo.trim())) yield { campos, tamanho };
          campos = [];
          tamanho = 0;
          ignorarLf = caractere === "\r";
        } else if (estado === "livre" && caractere === '"' && valor === "") {
          estado = "aspas";
        } else if (estado === "fechado" || caractere === '"') {
          throw new Error("O CSV tem aspas inválidas. Confira o separador e o formato dos campos.");
        } else {
          valor += caractere;
        }
      }
      if (done) break;
    }
    if (estado === "aspas") throw new Error("O CSV termina com um campo entre aspas sem fechamento.");
    fecharCampo();
    if (campos.some(campo => campo.trim())) yield { campos, tamanho };
  } finally {
    await leitor.cancel().catch(() => {});
    leitor.releaseLock();
  }
}

export async function* lerPartesCsv(arquivo: Blob, separador: ";" | ",", maxLinhas: number) {
  let cabecalho: string[] | null = null;
  let parte: string[][] = [];
  let tamanho = 0;
  for await (const registro of lerRegistros(arquivo, separador)) {
    if (!cabecalho) {
      cabecalho = registro.campos;
      continue;
    }
    if (registro.campos.length !== cabecalho.length) {
      throw new Error("O CSV tem um registro com quantidade de colunas diferente do cabeçalho.");
    }
    if (parte.length === maxLinhas || tamanho + registro.tamanho > MAX_PARTE) {
      yield [cabecalho, ...parte];
      parte = [];
      tamanho = 0;
    }
    parte.push(registro.campos);
    tamanho += registro.tamanho;
  }
  if (cabecalho && parte.length) yield [cabecalho, ...parte];
}
