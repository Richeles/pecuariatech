// Orçamento estático de matéria seca. Não é uma medição ou prescrição de dieta.
// Referência de manejo: Embrapa, Conceitos de manejo de pastagem (UA = 450 kg).
export const camposOrcamento = [
  ["area_ha", "Área útil do piquete (ha)", 0.01, 100000, false],
  ["massa_ms_kg_ha", "Massa medida de forragem (kg MS/ha)", 0, 100000, false],
  ["residuo_ms_kg_ha", "Resíduo a preservar (kg MS/ha)", 0, 100000, false],
  ["aproveitamento_percent", "Aproveitamento da massa acima do resíduo (%)", 0, 100, false],
  ["animais", "Número de bovinos do lote", 1, 100000, true],
  ["peso_medio_kg", "Peso vivo médio (kg/cabeça)", 1, 2000, false],
  ["consumo_pasto_ms_kg_dia", "Consumo de pasto (kg MS/cabeça/dia)", 0.01, 100, false],
  ["dias", "Período planejado (dias)", 1, 90, true],
] as const;
export type CampoOrcamento = typeof camposOrcamento[number][0];
export class OrcamentoInvalido extends Error {}

export function calcularOrcamentoForrageiro(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new OrcamentoInvalido("Informe os dados do piquete e do lote.");
  }
  const dados = input as Record<string, unknown>;
  const valores = {} as Record<CampoOrcamento, number>;
  for (const [campo, rotulo, min, max, inteiro] of camposOrcamento) {
    const v = dados[campo];
    if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max || (inteiro && !Number.isInteger(v))) {
      throw new OrcamentoInvalido(rotulo + ": informe um valor válido.");
    }
    valores[campo] = v;
  }
  const v = valores;
  const oferta = Math.max(0, v.massa_ms_kg_ha - v.residuo_ms_kg_ha) * v.area_ha * v.aproveitamento_percent / 100;
  const demandaDia = v.animais * v.consumo_pasto_ms_kg_dia;
  const demanda = demandaDia * v.dias;
  const saldo = oferta - demanda;
  return {
    modelo: "orcamento-forrageiro-estatico-v1",
    natureza: "simulacao_nao_contabilizada",
    fonte: "dados_informados_pelo_usuario",
    premissas: v,
    lotacao_ua_ha: v.animais * v.peso_medio_kg / (450 * v.area_ha),
    oferta_util_ms_kg: oferta,
    demanda_ms_kg_dia: demandaDia,
    demanda_periodo_ms_kg: demanda,
    saldo_ms_kg: saldo,
    deficit_ms_kg: Math.max(0, -saldo),
    dias_cobertura_teorica: oferta / demandaDia,
    situacao: saldo < 0 ? "deficit_no_cenario" : "cobertura_no_cenario",
    massa_abaixo_residuo: v.massa_ms_kg_ha < v.residuo_ms_kg_ha,
    limitacoes: [
      "Sem projeção de rebrota, clima, alterações do lote ou suplementação; informe somente a fração de matéria seca consumida do pasto.",
      "A cobertura teórica não autoriza permanecer no piquete. Valide altura da cultivar, resíduo, qualidade da forragem e condições de campo.",
      "Não altera a lotação registrada, as dietas, o CFO ou o score do Motor π.",
    ],
  } as const;
}
export type ResultadoOrcamento = ReturnType<typeof calcularOrcamentoForrageiro>;
