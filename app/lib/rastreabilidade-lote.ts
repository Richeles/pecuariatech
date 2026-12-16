export type VinculoRastreavel = {
  id: string;
  animal_id: string;
  animal: string | null;
  lote: string | null;
  origem: string | null;
  data_entrada: string;
  data_saida: string | null;
};

const campos = [
  { chave: "animal", pendencia: "Brinco ausente / Missing ear tag" },
  { chave: "origem", pendencia: "Origem ausente / Missing origin" },
  { chave: "data_entrada", pendencia: "Entrada ausente / Missing entry date" },
] as const;

function pendenciasVinculo(vinculo: VinculoRastreavel) {
  return campos.filter(({ chave }) => !vinculo[chave]?.trim()).map(({ pendencia }) => pendencia);
}

export function montarDossieLote(registros: VinculoRastreavel[]) {
  const animais = new Map<string, { id: string; brinco: string | null; completo: boolean }>();
  const vinculos = registros.map(registro => {
    const pendencias = pendenciasVinculo(registro);
    const anterior = animais.get(registro.animal_id);
    animais.set(registro.animal_id, {
      id: registro.animal_id,
      brinco: anterior?.brinco ?? registro.animal,
      completo: (anterior?.completo ?? true) && pendencias.length === 0,
    });
    return { ...registro, pendencias };
  });

  const pendentes = Array.from(animais.values()).filter(animal => !animal.completo);
  return { vinculos, pendentes, total: animais.size, completos: animais.size - pendentes.length };
}

function celulaCsv(valor: string | number | null) {
  const texto = String(valor ?? "");
  const literal = /^[\t\r\n]|^\s*[=+\-@]/.test(texto) ? "'" + texto : texto;
  return '"' + literal.replaceAll('"', '""') + '"';
}

export function csvDossieLote(dossie: ReturnType<typeof montarDossieLote>, emitidoEm: string) {
  const colunas = [
    "Lote / Lot", "ID do animal / Animal ID", "Brinco / Ear tag",
    "Origem registrada / Recorded origin", "Entrada / Entry", "Saída / Exit",
    "Pendências do vínculo / Link gaps", "Vínculo / Link ID", "Exportado em UTC / Exported at UTC",
  ];
  const linhas = dossie.vinculos.map(vinculo => [
    vinculo.lote, vinculo.animal_id, vinculo.animal, vinculo.origem,
    vinculo.data_entrada, vinculo.data_saida, vinculo.pendencias.join(" | "), vinculo.id, emitidoEm,
  ]);
  return "\uFEFF" + [colunas, ...linhas].map(linha => linha.map(celulaCsv).join(",")).join("\r\n") + "\r\n";
}
