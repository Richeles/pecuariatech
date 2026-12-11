// app/lib/planos.ts
import {
  normalizarPlanoNivel,
  permissoesDoPlano,
} from "@/app/lib/planos/permissoes";

export function getModulesForPlan(plano?: string | null): string[] {
  if (plano?.trim().toLowerCase() === "master") {
    return [
      "",
      "/financeiro",
      "/rebanho",
      "/pastagem",
      "/engorda",
      "/cfo",
      "/planilha-operacional",
      "/linha-do-tempo",
      "/equipes",
      "/multi",
      "/relatorios",
      "/alertas",
      "/relatorios-avancados",
    ];
  }

  const nivel = normalizarPlanoNivel(plano);
  if (!nivel) return ["", "/financeiro", "/rebanho", "/pastagem"];

  const acesso = permissoesDoPlano(nivel);
  const modules = ["", "/financeiro"];

  if (acesso.rebanho) modules.push("/rebanho");
  if (acesso.pastagem) modules.push("/pastagem");

  // Mantém a hierarquia anterior do menu: relatórios/alertas de entrada
  // aparecem no Profissional; Ultra+ conserva seus módulos próprios abaixo.
  if (nivel === "profissional") {
    modules.push("/relatorios", "/alertas");
  }

  // A área de Engorda completa e o motor analítico são benefícios Ultra+.
  if (acesso.engorda_ultra) {
    modules.push("/engorda", "/planilha-operacional", "/linha-do-tempo");
  }

  if (acesso.cfo) modules.push("/cfo");

  if (acesso.multiusuario) modules.push("/equipes", "/multi");

  if (nivel === "premium_dominus") {
    modules.push("/relatorios-avancados");
  }

  return [...new Set(modules)];
}
