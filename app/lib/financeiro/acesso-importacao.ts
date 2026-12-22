// Equação Z: somente benefícios canônicos da sessão; nunca o nome do plano,
// a função de gestor da cooperativa ou a origem da concessão isoladamente.
// Esta classificação controla a pré-conciliação LOCAL; operações de servidor
// continuam exigindo os gates próprios sobre a sessão autenticada.
export function acessoImportacaoFinanceira(status: unknown): "bloqueado" | "essencial" | "avancado" {
  if (!status || typeof status !== "object" || Array.isArray(status)) return "bloqueado";
  const s = status as Record<string, unknown>;
  if (s.ativo !== true || s.degraded === true || s.reason === "rtv_operational_access_denied") return "bloqueado";
  if (!s.beneficios || typeof s.beneficios !== "object" || Array.isArray(s.beneficios)) return "bloqueado";
  const b = s.beneficios as Record<string, unknown>;
  if (b.financeiro !== true) return "bloqueado";
  return b.financeiro_profissional === true ? "avancado" : "essencial";
}
