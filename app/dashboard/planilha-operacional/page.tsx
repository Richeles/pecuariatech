"use client";

import UploadPlanilha from "../components/UploadPlanilha";

/**
 * Planilha Operacional Inteligente.
 *
 * Mantém o único fluxo homologado de importação:
 * Dashboard -> /api/upload-arquivo -> Motor π -> PersistenceMotor -> Supabase.
 * Identidade, plano, benefícios e destino são validados no servidor.
 */
export default function PlanilhaOperacionalPage() {
  return <UploadPlanilha tipo="auto" />;
}
