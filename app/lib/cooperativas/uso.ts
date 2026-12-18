// Somente os totais do convênio. Nenhum dado produtivo ou financeiro individual.
export function usoConvenio(
  pacote: { vagas: string | null; total_centavos: string; meio_pagamento: string },
  total: number,
  ativadas: number,
) {
  if (!Number.isSafeInteger(total) || !Number.isSafeInteger(ativadas) || ativadas < 0 || total < ativadas) return null;
  if (!/^\d+$/.test(pacote.total_centavos)) return null;
  const vagas = pacote.vagas === null ? null : BigInt(pacote.vagas);
  if (vagas !== null && (vagas <= 0n || BigInt(total) > vagas)) return null;
  const custo = pacote.meio_pagamento === "gratuidade" ? 0n : BigInt(pacote.total_centavos);
  const divisor = BigInt(ativadas);
  const taxa = (n: bigint) => n > 0n ? Number((divisor * 1000n + n / 2n) / n) / 10 : null;
  return {
    ocupacao: vagas === null ? null : taxa(vagas),
    adesao: taxa(BigInt(total)),
    custoPorAtivacao: ativadas ? String((custo + divisor / 2n) / divisor) : null,
  };
}
