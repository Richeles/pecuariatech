import { cabecalhoPlanilha, LIMITE_LINHAS_IMPORTACAO } from "@/app/lib/importacao-operacional";

type Colunas = { colunas: string[]; obrigatorias: string[] };
type Tabela = Array<Array<string | number | null>>;
export type RegistroPrevia = Record<string, string>;

const SINONIMOS: Record<string, string[]> = {
  brinco: ["numero_do_brinco", "id_do_brinco", "identificacao_do_animal", "brinco_do_animal", "brinco_animal"],
  imunogeno: ["vacina", "vacina_aplicada", "nome_da_vacina"],
  lote_imunogeno: ["lote_da_vacina", "lote_vacina"],
  responsavel_tecnico: ["responsavel", "veterinario"],
  proxima_dose: ["data_proxima_dose", "data_da_proxima_dose"],
  item: ["alimento", "suplemento", "item_do_catalogo", "ingrediente"],
  piquete: ["nome_do_piquete"],
  dose_dia: ["dose", "dose_diaria", "quantidade_diaria"],
  unidade_dose: ["unidade", "unidade_da_dose"],
  data_aplicacao: ["data", "data_da_aplicacao", "data_de_aplicacao", "data_vacinacao", "data_da_vacinacao"],
  data_evento: ["data", "data_do_evento", "data_da_ocorrencia"],
  data_inicio: ["inicio", "data_inicial", "data_de_inicio"],
  data_fim: ["fim", "data_final", "data_de_fim"],
  tipo: ["tipo_de_ocorrencia", "tipo_da_ocorrencia", "ocorrencia"],
  descricao: ["observacoes", "observacao", "detalhes"],
  observacao: ["observacoes", "descricao"],
};

function encontrarCampo(celula: unknown, colunas: string[]): string {
  const chave = cabecalhoPlanilha(celula);
  if (colunas.includes(chave)) return chave;
  return colunas.find(coluna => SINONIMOS[coluna]?.includes(chave)) ?? "";
}

function linhasDasTabelas(tabelas: Tabela[], esquema: Colunas): RegistroPrevia[] {
  const registros: RegistroPrevia[] = [];

  for (const tabela of tabelas) {
    const camposPorLinha = tabela.map(cells => cells.map(cell => encontrarCampo(cell, esquema.colunas)));
    const cabecalho = camposPorLinha.findIndex(campos => esquema.obrigatorias.every(coluna => campos.includes(coluna)));
    if (cabecalho < 0) continue;
    const campos = camposPorLinha[cabecalho];
    const reconhecidos = campos.filter(Boolean);
    if (new Set(reconhecidos).size !== reconhecidos.length) {
      throw new Error("Há colunas duplicadas para o mesmo campo.");
    }
    for (let i = cabecalho + 1; i < tabela.length; i += 1) {
      if (esquema.obrigatorias.every(coluna => camposPorLinha[i].includes(coluna))) continue;
      const valores = esquema.colunas.map(coluna => [coluna, String(tabela[i][campos.indexOf(coluna)] ?? "").trim()]);
      if (valores.some(([, valor]) => Boolean(valor))) registros.push(Object.fromEntries(valores));
      if (registros.length > LIMITE_LINHAS_IMPORTACAO) return registros;
    }
  }

  return registros;
}

function linhasDosCampos(linhas: string[], esquema: Colunas): RegistroPrevia[] {
  const registros: RegistroPrevia[] = [];
  let parcial: RegistroPrevia = {};

  for (const linha of linhas) {
    if (!linha.trim() && esquema.obrigatorias.every(coluna => parcial[coluna])) {
      registros.push(parcial);
      parcial = {};
      continue;
    }

    const correspondencia = /^([^:]{1,80}):\s*(.*)$/.exec(linha.trim());
    if (!correspondencia) continue;
    const campo = encontrarCampo(correspondencia[1], esquema.colunas);
    if (!campo) continue;
    if (campo in parcial) {
      registros.push(parcial);
      parcial = {};
    }
    parcial[campo] = correspondencia[2].trim();
  }

  if (Object.keys(parcial).length) registros.push(parcial);
  return registros.filter(registro => Object.values(registro).some(Boolean));
}

export function previaImportacaoNura(tabelas: Tabela[], linhas: string[], esquema: Colunas): RegistroPrevia[] {
  const tabulares = linhasDasTabelas(tabelas, esquema);
  const registros = tabulares.length ? tabulares : linhasDosCampos(linhas, esquema);
  if (!registros.length) {
    throw new Error(`Não encontrei registros compatíveis. Use os campos ${esquema.obrigatorias.join(", ")} como colunas ou rótulos do rascunho.`);
  }
  if (registros.length > LIMITE_LINHAS_IMPORTACAO) {
    throw new Error(`Divida o arquivo em partes de até ${LIMITE_LINHAS_IMPORTACAO} registros.`);
  }
  return registros.map((registro, indice) => ({ linha: String(indice + 1), ...registro }));
}

export function tabelasMarkdown(linhas: string[]): Tabela[] {
  const tabelas: Tabela[] = [];
  let tabela: Tabela = [];
  for (const linha of linhas) {
    if (!linha.includes("|")) {
      if (tabela.length) tabelas.push(tabela);
      tabela = [];
      continue;
    }
    const celulas = linha.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(celula => celula.trim());
    if (!celulas.every(celula => /^:?-{3,}:?$/.test(celula))) tabela.push(celulas);
  }
  if (tabela.length) tabelas.push(tabela);
  return tabelas;
}
