// app/lib/planos/permissoes.ts
// ÂNCORA CANÔNICA — Equação Y
// Matriz única de acesso comercial e operacional por plano.
// Não importar APIs neste módulo: as regras devem permanecer puras.

export type PlanoNivel =
  | "basico"
  | "profissional"
  | "ultra"
  | "empresarial"
  | "premium_dominus";

export type Permissoes = {
  all: boolean;
  rebanho: boolean;
  pastagem: boolean;
  engorda_base: boolean;
  engorda_ultra: boolean;
  financeiro: boolean;
  financeiro_profissional: boolean;
  financeiro_ultra: boolean;
  cfo: boolean;
  cfo_ultra: boolean;
  motor_pi: boolean;
  esg: boolean;
  multiusuario: boolean;
};

const MATRIZ: Record<PlanoNivel, Permissoes> = {
  basico: {
    all: false,
    rebanho: true,
    pastagem: true,
    engorda_base: false,
    engorda_ultra: false,
    financeiro: true,
    financeiro_profissional: false,
    financeiro_ultra: false,
    cfo: false,
    cfo_ultra: false,
    motor_pi: false,
    esg: false,
    multiusuario: false,
  },
  profissional: {
    all: false,
    rebanho: true,
    pastagem: true,
    engorda_base: true,
    engorda_ultra: false,
    financeiro: true,
    financeiro_profissional: true,
    financeiro_ultra: false,
    cfo: false,
    cfo_ultra: false,
    motor_pi: false,
    esg: false,
    multiusuario: false,
  },
  ultra: {
    all: false,
    rebanho: true,
    pastagem: true,
    engorda_base: true,
    engorda_ultra: true,
    financeiro: true,
    financeiro_profissional: true,
    financeiro_ultra: true,
    cfo: false,
    cfo_ultra: false,
    motor_pi: true,
    esg: false,
    multiusuario: false,
  },
  empresarial: {
    all: false,
    rebanho: true,
    pastagem: true,
    engorda_base: true,
    engorda_ultra: true,
    financeiro: true,
    financeiro_profissional: true,
    financeiro_ultra: true,
    cfo: false,
    cfo_ultra: false,
    motor_pi: true,
    esg: false,
    multiusuario: true,
  },
  premium_dominus: {
    all: false,
    rebanho: true,
    pastagem: true,
    engorda_base: true,
    engorda_ultra: true,
    financeiro: true,
    financeiro_profissional: true,
    financeiro_ultra: true,
    cfo: true,
    cfo_ultra: true,
    motor_pi: true,
    esg: true,
    multiusuario: true,
  },
};

const ALIASES: Record<string, PlanoNivel> = {
  basic: "basico",
  pro: "profissional",
  enterprise: "empresarial",
  dominus: "premium_dominus",
  premium_dominus: "premium_dominus",
  basico: "basico",
  profissional: "profissional",
  ultra: "ultra",
  empresarial: "empresarial",
};

export function normalizarPlanoNivel(valor: unknown): PlanoNivel | null {
  const codigo = String(valor ?? "").trim().toLowerCase();
  return ALIASES[codigo] ?? null;
}

export function permissoesDoPlano(plano: PlanoNivel): Permissoes {
  return { ...MATRIZ[plano] };
}

const BENEFICIOS_PT: Record<PlanoNivel, string[]> = {
  basico: [
    "Dashboard simples e intuitivo",
    "Controle básico de rebanho",
    "Controle essencial de pastagem",
    "Relatório mensal automático",
  ],
  profissional: [
    "Relatórios avançados",
    "Exportação Excel",
    "Indicadores financeiros",
    "Alertas inteligentes",
  ],
  ultra: [
    "IA operacional",
    "Análises avançadas",
    "Alertas estratégicos",
    "Motor analítico",
  ],
  empresarial: [
    "Gestão de equipes",
    "Governança operacional",
    "Relatórios personalizados",
    "Multioperações",
  ],
  premium_dominus: [
    "CFO Autônomo",
    "IA preditiva",
    "Valuation financeiro",
    "Suporte prioritário",
  ],
};

const BENEFICIOS_ES: Record<PlanoNivel, string[]> = {
  basico: [
    "Dashboard simple e intuitivo",
    "Control básico del ganado",
    "Control esencial de pasturas",
    "Informe mensual automático",
  ],
  profissional: [
    "Informes avanzados",
    "Exportación a Excel",
    "Indicadores financieros",
    "Alertas inteligentes",
  ],
  ultra: [
    "IA operativa",
    "Análisis avanzados",
    "Alertas estratégicas",
    "Motor analítico",
  ],
  empresarial: [
    "Gestión de equipos",
    "Gobernanza operativa",
    "Informes personalizados",
    "Operaciones múltiples",
  ],
  premium_dominus: [
    "CFO Autónomo",
    "IA predictiva",
    "Valuación financiera",
    "Soporte prioritario",
  ],
};

export function beneficiosComerciaisDoPlano(
  plano: PlanoNivel,
  idioma: "pt" | "es" = "pt"
): string[] {
  return [...(idioma === "es" ? BENEFICIOS_ES[plano] : BENEFICIOS_PT[plano])];
}
