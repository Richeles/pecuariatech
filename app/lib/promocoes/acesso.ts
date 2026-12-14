type FonteEntitlement = "assinatura" | "concessao_gratuita" | "trial";

export type Entitlement = {
  plano: string;
  origem: FonteEntitlement;
  expires_at: string | null;
  desconto_percentual: number;
};

export function concessaoGratuitaVigente(
  concessao: { ativo: boolean; desconto: number | string; data_inicio: string; data_fim: string },
  instante: number,
): boolean {
  return concessao.ativo === true &&
    Number(concessao.desconto) === 100 &&
    Date.parse(concessao.data_inicio) <= instante &&
    Date.parse(concessao.data_fim) > instante;
}

const ordemPorOrigem: Record<FonteEntitlement, number> = {
  assinatura: 0,
  concessao_gratuita: 1,
  trial: 2,
};

export function compararEntitlements(
  a: Entitlement & { nivel: number },
  b: Entitlement & { nivel: number },
): number {
  if (b.nivel !== a.nivel) return b.nivel - a.nivel;

  const expiryA = a.expires_at
    ? new Date(a.expires_at).getTime()
    : Number.MAX_SAFE_INTEGER;
  const expiryB = b.expires_at
    ? new Date(b.expires_at).getTime()
    : Number.MAX_SAFE_INTEGER;

  if (expiryB !== expiryA) return expiryB - expiryA;

  return ordemPorOrigem[a.origem] - ordemPorOrigem[b.origem];
}
