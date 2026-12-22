"use client";

import CopiaTemporaria from "@/app/dashboard/components/CopiaTemporaria";

import FilaImportacao from "./FilaImportacao";
import { prepararArquivoImportacao } from "@/app/lib/fila-importacao";

import { useState, useEffect, useId } from "react";
import Link from "next/link";
import { useDashboard } from "../DashboardContext";

// ============================================================
// TIPOS DA RESPOSTA DO MOTOR π (PYTHON)
// ============================================================
type RespostaPython = {
  mensagem: string;
  modulo_importado: "financeiro" | "rebanho" | "pastagem" | "engorda" | "multissetorial";
  modulos_importados?: string[];
  planilhas_processadas?: number;
  abas?: {
    aba: string;
    modulo: string;
    linhas_extraidas: number;
    normalizados: number;
    inseridos: number;
    novos_confirmados: number;
    ja_existiam: number;
    erros: number;
    persistence_status: string;
    avisos?: string[];
    erros_validacao?: string[];
  }[];
  arquivo: string;
  formato: string;
  tamanho: string;
  planilhas_encontradas: number;
  lancamentos_estimados: number;
  periodo_inicio: string;
  periodo_fim: string;
  documento_tipo: string;
  confianca_documento: number;
  indice_implantacao: number;
  confiabilidade: number;
  qualidade_documento: number;
  cobertura_financeira: number;
  tempo_processamento: string;
  receitas: number;
  despesas: number;
  categorias: number;
  duplicidades: number | null;
  duplicidades_verificadas?: boolean;
  avisos_normalizacao?: string[];
  persistence_status?: string;
  novos_confirmados?: number;
  ja_existiam?: number;
  idempotencia_verificada?: boolean;
  inconsistencia: number;
  confianca_ia: number;
  auditoria: {
    receita_total: number;
    despesa_total: number;
    lucro: number;
    roi: number | null;
    margem?: number | null;
    resultado_sobre_despesas_percentual?: number | null;
  };
  analise_operacional?: any;
  risco: string;
  oportunidade: string;
  centro_custo: string;
  fonte_receita: string;
  recomendacao: string;
  modulos: {
    financeiro: boolean;
    rebanho: boolean;
    pastagem: boolean;
    engorda: boolean;
    dashboard: boolean;
    views: boolean;
    motor_pi: boolean;
    linha_tempo: boolean;
    planilha_operacional: boolean;
    especialistas: boolean;
  };
  especialistas: string[];
  proximas_acoes: string[];
  ia_usada: boolean;
  inseridos: number;
  erros: number;
};

type Plano = "starter" | "pro" | "master" | "dominus";

type Props = {
  tipo: "rebanho" | "financeiro" | "pastagem" | "engorda" | "auto";
  onSuccess?: () => void;
  onError?: (msg: string) => void;
  formatosNura?: boolean;
  onStatusPlano?: (status: unknown) => void;
};

// ============================================================
// COMPONENTE PRINCIPAL – IMPLANTAR FAZENDA (EQUAÇÃO X)
// ============================================================
export default function UploadPlanilha({ tipo, onSuccess, onError, formatosNura = false, onStatusPlano }: Props) {
  const idArquivo = useId();
  const [loading, setLoading] = useState(false);
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [versaoFila, setVersaoFila] = useState(0);
  const [filaOcupada, setFilaOcupada] = useState(false);
  const arquivo = arquivos.length === 1 ? arquivos[0] : null;
  const [mensagem, setMensagem] = useState<string>("");
  const [showForm, setShowForm] = useState(false);
  const [modoOrigem, setModoOrigem] = useState<"excel" | "pdf" | "csv" | "documento" | null>(null);
  const [destinoManual, setDestinoManual] = useState<"auto" | "financeiro" | "rebanho" | "pastagem" | "engorda">("auto");
  const tipoEfetivo = tipo === "auto" ? destinoManual : tipo;

  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadWarnings, setUploadWarnings] = useState<string[]>([]);
  const [uploadSuccess, setUploadSuccess] = useState(false);

  const [resposta, setResposta] = useState<RespostaPython | null>(null);
  const [implantacaoConcluida, setImplantacaoConcluida] = useState(false);

  const [plano, setPlano] = useState<Plano>("starter");
  const [nomePlano, setNomePlano] = useState<string>("Básico");

  const [etapas, setEtapas] = useState<
    { id: number; label: string; status: "pendente" | "em_andamento" | "concluido" | "erro" }[]
  >([]);
  const [showUpgrade, setShowUpgrade] = useState(false);

  const { triggerDashboardRefresh } = useDashboard(); // <-- para forçar atualização após upload

  // ============================================================
  // MAPEAMENTO DE PLANOS (EQUAÇÃO Z – GOVERNANÇA)
  // ============================================================
  const mapearPlano = (nome: string): { codigo: Plano; exibicao: string } => {
    const lower = nome.toLowerCase().trim();
    switch (lower) {
      case "básico":
      case "basico":
      case "starter":
        return { codigo: "starter", exibicao: "Básico" };
      case "profissional":
      case "pro":
        return { codigo: "pro", exibicao: "Profissional" };
      case "ultra":
      case "master":
        return { codigo: "master", exibicao: "Ultra" };
      case "empresarial":
      case "business":
        return { codigo: "master", exibicao: "Empresarial" };
      case "premium_dominus":
      case "premium dominus 360°":
      case "dominus":
      case "dominus 360°":
        return { codigo: "dominus", exibicao: "Premium Dominus 360°" };
      default:
        return { codigo: "starter", exibicao: "Básico" };
    }
  };

  // ============================================================
  // BUSCAR PLANO DO USUÁRIO (EQUAÇÃO Z)
  // ============================================================
  useEffect(() => {
    const fetchPlano = async () => {
      try {
        // A exibição usa somente o status central, que incorpora
        // assinatura, concessão gratuita, desconto, trial e Admin Master.
        const response = await fetch("/api/assinaturas/status", {
          cache: "no-store",
        });

        if (!response.ok) { onStatusPlano?.(null); return; }

        const data = await response.json();
        onStatusPlano?.(data);

        if (data?.ativo !== true || !data?.plano) return;

        // Admin Master possui acesso integral, não deve ser exibido como Ultra.
        if (data?.is_admin === true) {
          setPlano("dominus");
          setNomePlano("Admin Master");
          return;
        }

        const mapeado = mapearPlano(data.plano);
        setPlano(mapeado.codigo);
        setNomePlano(mapeado.exibicao);
      } catch (error) {
        onStatusPlano?.(null);
        console.error("Erro ao buscar plano:", error);
      }
    };

    fetchPlano();
  }, [onStatusPlano]);

  // ============================================================
  // VALIDAÇÃO DE FORMATO
  // ============================================================
  const isFormatoPermitido = (nome: string) => {
    const ext = nome.split('.').pop()?.toLowerCase();

    // Somente formatos efetivamente lidos pelos motores e normalizadores:
    // DOCX tabular pode alimentar os quatro módulos; TXT/MD permanecem
    // restritos a rascunhos financeiros, sem converter texto livre em cadastros.
    if (ext === "docx") return true;
    if (formatosNura && (ext === "ods" || ext === "tsv")) return true;
    if (
      (tipoEfetivo === "financeiro" || tipoEfetivo === "auto") &&
      ["txt", "md"].includes(ext || "")
    ) {
      return true;
    }

    if (plano === "starter") {
      return ["xlsx", "xls", "csv"].includes(ext || "");
    }
    return ["xlsx", "xls", "pdf", "csv"].includes(ext || "");
  };

  // ============================================================
  // HANDLE UPLOAD – ISOLADO, NUNCA RECARREGA O DASHBOARD
  // ============================================================
  const handleUpload = async () => {
    if (!arquivo) {
      setMensagem("❌ Selecione um arquivo primeiro.");
      return;
    }

    if (!isFormatoPermitido(arquivo.name)) {
      setMensagem(`❌ O formato não é permitido no plano ${nomePlano}.`);
      return;
    }

    setUploadError(null);
    setUploadWarnings([]);
    setUploadSuccess(false);
    setLoading(true);
    setMensagem("");
    setResposta(null);
    setImplantacaoConcluida(false);

    const etapasIniciais = [
      { id: 1, label: "📤 Recebendo arquivo", status: "em_andamento" as const },
      { id: 2, label: "🧠 Enviando ao Motor π (Python)", status: "pendente" as const },
      { id: 3, label: "🔍 Detectando formato (Equação Z)", status: "pendente" as const },
      { id: 4, label: "📖 Lendo documento", status: "pendente" as const },
      { id: 5, label: "📊 Normalizando dados", status: "pendente" as const },
      { id: 6, label: "✅ Validando informações", status: "pendente" as const },
      { id: 7, label: "💾 Persistindo na Equação Y", status: "pendente" as const },
      { id: 8, label: "📈 Gerando auditoria", status: "pendente" as const },
      { id: 9, label: "🔄 Sincronizando Dashboards", status: "pendente" as const },
    ];
    setEtapas(etapasIniciais);

    try {
      // A identidade e os benefícios são validados pelo gateway server-side.
      const finalTipo = tipoEfetivo;
      const formData = new FormData();
      const arquivoMotor = await prepararArquivoImportacao(arquivo, formatosNura);
      formData.append("file", arquivoMotor);
      formData.append("tipo", finalTipo);

      console.log("📤 Enviando arquivo ao gateway autenticado:", {
        file: arquivo.name,
        tipo: finalTipo,
      });

      const res = await fetch("/api/upload-arquivo", {
        method: "POST",
        body: formData,
      });

      // ✅ 2. VALIDAR RESPOSTA DA API
      let result: any = {};
      try {
        result = await res.json();
      } catch {
        throw new Error("Resposta inválida do servidor.");
      }

      if (res.ok && result?.ok === true && result?.persistence_status === "done") {
        setEtapas(etapasIniciais.map((e) => ({ ...e, status: "concluido" })));

        const dados: RespostaPython = {
          mensagem: result.mensagem || "✅ Importação concluída!",
          modulo_importado: result.modulo_importado || result.projection?.tipo || "financeiro",
          modulos_importados: Array.isArray(result.modulos_importados) ? result.modulos_importados : [],
          planilhas_processadas: Number(result.planilhas_processadas ?? 0),
          abas: Array.isArray(result.abas) ? result.abas : [],
          arquivo: result.arquivo || arquivo.name,
          formato: result.formato || (arquivo.name.endsWith('.pdf') ? "PDF" : arquivo.name.endsWith('.csv') ? "CSV" : "Excel"),
          tamanho: result.tamanho || "—",
          planilhas_encontradas: result.planilhas_encontradas || 0,
          lancamentos_estimados: result.lancamentos_estimados || 0,
          periodo_inicio: result.periodo_inicio || "—",
          periodo_fim: result.periodo_fim || "—",
          documento_tipo: result.documento_tipo || "Não identificado",
          confianca_documento: result.confianca_documento || 0,
          indice_implantacao: result.indice_implantacao || 0,
          confiabilidade: result.confiabilidade || 0,
          qualidade_documento: result.qualidade_documento || 0,
          cobertura_financeira: result.cobertura_financeira || 0,
          tempo_processamento: result.tempo_processamento || "—",
          receitas: result.receitas || 0,
          despesas: result.despesas || 0,
          categorias: result.categorias || 0,
          duplicidades: result.duplicidades ?? null,
          duplicidades_verificadas: result.duplicidades_verificadas === true,
          avisos_normalizacao: Array.isArray(result.avisos_normalizacao) ? result.avisos_normalizacao : [],
          persistence_status: result.persistence_status || "unknown",
          novos_confirmados: Number(result.novos_confirmados ?? 0),
          ja_existiam: Number(result.ja_existiam ?? 0),
          idempotencia_verificada: result.idempotencia_verificada === true,
          inconsistencia: result.inconsistencia || 0,   // 🔧 Corrigido: backend agora retorna "inconsistencia" (singular)
          confianca_ia: result.confianca_ia || 0,
          auditoria: {
            receita_total: result.auditoria?.receita_total || 0,
            despesa_total: result.auditoria?.despesa_total || 0,
            lucro: result.auditoria?.lucro || 0,
            roi: result.auditoria?.roi ?? null,
            margem: result.auditoria?.margem ?? null,
            resultado_sobre_despesas_percentual:
              result.auditoria?.resultado_sobre_despesas_percentual ?? result.auditoria?.roi ?? null,
          },
          analise_operacional: result.analise_operacional ?? undefined,
          risco: result.risco || "—",
          oportunidade: result.oportunidade || "—",
          centro_custo: result.centro_custo || "—",
          fonte_receita: result.fonte_receita || "—",
          recomendacao: result.recomendacao || "—",
          modulos: {
            financeiro: result.modulos?.financeiro === true || result.modulo_importado === "financeiro",
            rebanho: result.modulos?.rebanho === true || result.modulo_importado === "rebanho",
            pastagem: result.modulos?.pastagem === true || result.modulo_importado === "pastagem",
            engorda: result.modulos?.engorda === true || result.modulo_importado === "engorda",
            dashboard: result.modulos?.dashboard === true,
            views: result.modulos?.views === true,
            motor_pi: result.modulos?.motor_pi === true,
            linha_tempo: result.modulos?.linha_tempo === true,
            planilha_operacional: result.modulos?.planilha_operacional === true,
            especialistas: result.modulos?.especialistas === true,
          },
          especialistas: result.especialistas || [],
          proximas_acoes: result.proximas_acoes || [
            "Abrir Dashboard Financeiro",
            "Ver recomendações do CFO",
            "Explorar Linha do Tempo",
          ],
          ia_usada: result.ia_usada || false,
          inseridos: result.inseridos || 0,
          erros: result.erros || 0,
        };

        setResposta(dados);
        setImplantacaoConcluida(true);
        setMensagem(dados.mensagem);
        setUploadSuccess(true);

        if (onSuccess) onSuccess();          // callback original
        if (triggerDashboardRefresh) triggerDashboardRefresh();  // ⬅️ força atualização do Dashboard
      } else {
        const errorMsg = result.error || result.detail || result.mensagem || "A importação não foi confirmada pelo Supabase.";
        const persistenceStatus = result.status || result.persistence_status || "failed";
        const mayHavePersisted =
          persistenceStatus === "partial" ||
          persistenceStatus === "unknown" ||
          result.possivelmente_persistido === true ||
          result.possibly_persisted === true;

        setUploadError(errorMsg);
        setUploadWarnings([
          ...(Array.isArray(result.avisos_normalizacao) ? result.avisos_normalizacao : []),
          ...(Array.isArray(result.erros_validacao) ? result.erros_validacao : []),
          ...(Array.isArray(result.abas)
            ? result.abas.flatMap((aba: any) => [
                `Aba ${aba.aba} — ${aba.modulo}: ${aba.inseridos ?? 0} confirmados, ${aba.erros ?? 0} erros (${aba.persistence_status ?? "sem status"}).`,
                ...(Array.isArray(aba.avisos) ? aba.avisos : []),
                ...(Array.isArray(aba.erros_validacao) ? aba.erros_validacao : []),
              ])
            : []),
        ]);

        if (mayHavePersisted) {
          // Atualiza a tela, mas não marca a operação como concluída.
          // Em estado desconhecido, nunca incentivar um reenvio automático.
          if (triggerDashboardRefresh) triggerDashboardRefresh();
          const confirmed = Number(result.inseridos ?? 0);
          setMensagem(
            persistenceStatus === "partial"
              ? `⚠️ Importação parcial: ${confirmed} registro(s) confirmados. Revise o painel e os avisos antes de uma nova tentativa.`
              : `⚠️ Resultado de persistência inconclusivo. ${confirmed} registro(s) confirmados antes da falha; o lote pode conter outros. Confira o painel antes de reenviar.`
          );
        } else {
          setMensagem(`❌ ${errorMsg}`);
        }
        setEtapas(etapasIniciais.map((e) => ({ ...e, status: "erro" })));
        if (onError) onError(errorMsg);
      }
    } catch (error) {
      console.error("[X] Erro no envio:", error);
      const errorMsg = "Erro de conexão com o Motor π. Verifique se o servidor Python está rodando.";
      setUploadError(errorMsg);
      setUploadWarnings([]);
      setMensagem(`❌ ${errorMsg}`);

      // ✅ 3. USAR etapasIniciais (não o estado etapas)
      setEtapas(etapasIniciais.map((e) => ({ ...e, status: "erro" })));
    }
    setLoading(false);
  };

  // ============================================================
  // RENDERIZAÇÃO – IMPLANTAÇÃO CONCLUÍDA (inalterada)
  // ============================================================
  if (implantacaoConcluida && resposta) {
    const { auditoria, modulos, especialistas, proximas_acoes } = resposta;
    const moduloAtual = resposta.modulo_importado || "financeiro";
    const modulosConfig = {
      financeiro: { label: "Financeiro", href: "/pt/dashboard/financeiro" },
      rebanho: { label: "Rebanho", href: "/pt/dashboard/rebanho" },
      pastagem: { label: "Pastagem", href: "/pt/dashboard/pastagem" },
      engorda: { label: "Engorda", href: "/pt/dashboard/engorda" },
      multissetorial: { label: "Ecossistema operacional", href: "/pt/dashboard" },
    } as const;
    const destinoModulo = modulosConfig[moduloAtual];

    return (
      <div className="bg-[#1A3F2A]/60 rounded-3xl border border-[#34D399]/30 p-8 backdrop-blur-sm space-y-6">
        <div className="text-center">
          <div className="text-6xl">🏆</div>
          <h2 className="text-2xl font-bold text-white">{destinoModulo.label.toUpperCase()} ATUALIZADO</h2>
          <p className="text-sm text-[#A7F3D0]/60">{resposta.mensagem}</p>
          <p className="text-xs text-[#A7F3D0]/40">
            Arquivo: {resposta.arquivo} • {resposta.formato} • {resposta.tamanho}
          </p>
          {resposta.ia_usada && (
            <p className="text-xs text-yellow-400/70">🧠 IA Cognitiva auxiliou na interpretação (Equação Z).</p>
          )}
          {resposta.inseridos > 0 && (
            <p className="text-xs text-green-400/70">✅ {resposta.inseridos} registros confirmados na Equação Y.</p>
          )}
          {resposta.erros > 0 && (
            <p className="text-xs text-red-400/70">⚠️ {resposta.erros} registros ignorados.</p>
          )}
        </div>

        {moduloAtual === "multissetorial" && resposta.abas && resposta.abas.length > 0 && (
          <div className="max-w-3xl mx-auto rounded-xl border border-[#34D399]/20 bg-[#0F2A1A]/30 p-4 text-left">
            <div className="text-xs font-bold uppercase tracking-wider text-[#A7F3D0]/70">
              Resultado por aba · {resposta.planilhas_processadas ?? resposta.abas.length} processadas
            </div>
            <div className="mt-3 space-y-2">
              {resposta.abas.map((aba, index) => (
                <div key={`${aba.aba}-${index}`} className="rounded-lg border border-white/10 bg-[#0F2A1A]/35 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-bold text-white">{aba.aba}</div>
                    <span className={aba.persistence_status === "done" ? "text-xs font-bold text-green-300" : "text-xs font-bold text-amber-300"}>
                      {aba.persistence_status}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-[#A7F3D0]/65">
                    {aba.modulo} · {aba.linhas_extraidas} lidas · {aba.inseridos} confirmadas · {aba.erros} pendências
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {resposta.idempotencia_verificada && (
          <div className="max-w-2xl mx-auto grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-[#34D399]/20 bg-[#0F2A1A]/40 p-3 text-center">
              <div className="text-xl font-bold text-[#34D399]">{resposta.novos_confirmados ?? 0}</div>
              <div className="text-xs text-[#A7F3D0]/60">Novos confirmados</div>
            </div>
            <div className="rounded-xl border border-[#34D399]/20 bg-[#0F2A1A]/40 p-3 text-center">
              <div className="text-xl font-bold text-[#A7F3D0]">{resposta.ja_existiam ?? 0}</div>
              <div className="text-xs text-[#A7F3D0]/60">Já existiam deste arquivo</div>
            </div>
          </div>
        )}

        {resposta.avisos_normalizacao && resposta.avisos_normalizacao.length > 0 && (
          <div className="max-w-2xl mx-auto rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-left">
            <p className="text-sm font-bold text-amber-200">
              {resposta.avisos_normalizacao.length} linha(s) precisam de revisão
            </p>
            <p className="mt-1 text-xs text-amber-100/70">
              Esses registros não foram persistidos. Corrija o arquivo antes de tentar importá-los novamente.
            </p>
            <ul className="mt-2 space-y-1 text-xs text-amber-100/80">
              {resposta.avisos_normalizacao.slice(0, 8).map((aviso, index) => (
                <li key={index}>• {aviso}</li>
              ))}
              {resposta.avisos_normalizacao.length > 8 && (
                <li>• Mais {resposta.avisos_normalizacao.length - 8} aviso(s) não exibido(s).</li>
              )}
            </ul>
          </div>
        )}

        {moduloAtual === "financeiro" ? (
          <>
            {/* INDICADORES FINANCEIROS DO ARQUIVO */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 max-w-2xl mx-auto">
              <div className="bg-[#0F2A1A]/30 rounded-xl p-3 text-center border border-[#34D399]/10">
                <div className="text-2xl font-bold text-[#34D399]">{resposta.confiabilidade}%</div>
                <div className="text-xs text-[#A7F3D0]/60">Validação</div>
              </div>
              <div className="bg-[#0F2A1A]/30 rounded-xl p-3 text-center border border-[#34D399]/10">
                <div className="text-2xl font-bold text-[#34D399]">{resposta.lancamentos_estimados}</div>
                <div className="text-xs text-[#A7F3D0]/60">Registros reconhecidos</div>
              </div>
              <div className="bg-[#0F2A1A]/30 rounded-xl p-3 text-center border border-[#34D399]/10">
                <div className="text-2xl font-bold text-[#34D399]">{resposta.inseridos}</div>
                <div className="text-xs text-[#A7F3D0]/60">Persistidos</div>
              </div>
              <div className="bg-[#0F2A1A]/30 rounded-xl p-3 text-center border border-[#34D399]/10">
                <div className="text-2xl font-bold text-[#34D399]">{resposta.categorias}</div>
                <div className="text-xs text-[#A7F3D0]/60">Categorias</div>
              </div>
            </div>

            {/* MÓDULOS FINANCEIROS ATUALIZADOS */}
            <div className="max-w-2xl mx-auto">
              <p className="text-xs font-bold text-[#A7F3D0]/40 uppercase tracking-wider mb-2 text-center">Módulos atualizados</p>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {[
                  { key: "financeiro", label: "Financeiro" },
                  { key: "dashboard", label: "Dashboard HUB" },
                  { key: "views", label: "Views (Y)" },
                  { key: "motor_pi", label: "Motor π" },
                  { key: "linha_tempo", label: "Linha do Tempo" },
                  { key: "planilha_operacional", label: "Planilha Operacional" },
                  { key: "especialistas", label: "Especialistas", colSpan: true },
                ].map((item) => (
                  <div
                    key={item.key}
                    className={`bg-[#0F2A1A]/30 rounded-lg p-3 flex items-center gap-2 ${item.colSpan ? "col-span-2 justify-center" : ""}`}
                  >
                    <span className={modulos[item.key as keyof typeof modulos] ? "text-green-400" : "text-yellow-400"}>
                      {modulos[item.key as keyof typeof modulos] ? "✓" : "⏳"}
                    </span>
                    <span className="text-xs text-[#A7F3D0]/80">{item.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : (
          <>
            {/* RESULTADO OPERACIONAL — SEM INDICADORES FINANCEIROS ARTIFICIAIS */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 max-w-2xl mx-auto">
              {[
                { label: "Reconhecidos", value: resposta.lancamentos_estimados },
                { label: "Persistidos", value: resposta.inseridos },
                { label: "Validação", value: `${resposta.confiabilidade}%` },
                { label: "Avisos", value: resposta.avisos_normalizacao?.length ?? 0 },
              ].map((item) => (
                <div key={item.label} className="bg-[#0F2A1A]/30 rounded-xl p-3 text-center border border-[#34D399]/10">
                  <div className="text-2xl font-bold text-[#34D399]">{item.value}</div>
                  <div className="text-xs text-[#A7F3D0]/60">{item.label}</div>
                </div>
              ))}
            </div>
            <div className="max-w-2xl mx-auto grid grid-cols-2 gap-2">
              <div className="bg-[#0F2A1A]/30 rounded-lg p-3 flex items-center gap-2">
                <span className="text-green-400">✓</span>
                <span className="text-xs text-[#A7F3D0]/80">{destinoModulo.label} — fonte de dados oficial</span>
              </div>
              <div className="bg-[#0F2A1A]/30 rounded-lg p-3 flex items-center gap-2">
                <span className="text-green-400">✓</span>
                <span className="text-xs text-[#A7F3D0]/80">Motor π — persistência confirmada</span>
              </div>
            </div>
          </>
        )}

            {moduloAtual === "rebanho" && resposta.analise_operacional?.tipo === "rebanho" && (
              <div className="max-w-2xl mx-auto rounded-xl border border-[#34D399]/20 bg-[#0F2A1A]/40 p-4 text-left">
                <h3 className="text-sm font-bold text-[#34D399] mb-3">Indicadores zootécnicos calculados</h3>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div><span className="text-[#A7F3D0]/60">Animais analisados</span><p className="text-white font-semibold">{resposta.analise_operacional.resumo.animais}</p></div>
                  <div><span className="text-[#A7F3D0]/60">Peso atual médio</span><p className="text-white font-semibold">{resposta.analise_operacional.resumo.peso_atual_medio_kg == null ? "N/D" : resposta.analise_operacional.resumo.peso_atual_medio_kg + " kg"}</p></div>
                  <div><span className="text-[#A7F3D0]/60">Peso de entrada médio</span><p className="text-white font-semibold">{resposta.analise_operacional.resumo.peso_entrada_medio_kg == null ? "N/D" : resposta.analise_operacional.resumo.peso_entrada_medio_kg + " kg"}</p></div>
                  <div><span className="text-[#A7F3D0]/60">GMD médio informado</span><p className="text-white font-semibold">{resposta.analise_operacional.resumo.gmd_medio_informado_kg_dia == null ? "N/D" : resposta.analise_operacional.resumo.gmd_medio_informado_kg_dia + " kg/dia"}</p></div>
                </div>
                <p className="mt-3 text-xs text-[#A7F3D0]/50">
                  Pesos e GMD consideram somente registros preenchidos. GMD não é estimado sem datas confiáveis de pesagem.
                </p>
              </div>
            )}

        {/* ESPECIALISTAS */}
        {especialistas.length > 0 && (
          <div className="max-w-2xl mx-auto">
            <p className="text-xs font-bold text-[#A7F3D0]/40 uppercase tracking-wider mb-2 text-center">Especialistas Ativados</p>
            <div className="flex flex-wrap justify-center gap-2">
              {especialistas.map((esp, idx) => (
                <span key={idx} className="px-3 py-1 bg-[#34D399]/10 border border-[#34D399]/20 rounded-full text-xs text-[#A7F3D0]/80">
                  {esp}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* PRÓXIMAS AÇÕES */}
        {proximas_acoes.length > 0 && (
          <div className="max-w-2xl mx-auto">
            <p className="text-xs font-bold text-[#A7F3D0]/40 uppercase tracking-wider mb-2 text-center">Próximas Ações</p>
            <ul className="text-sm text-[#A7F3D0]/80 text-center space-y-1">
              {proximas_acoes.map((acao, idx) => (
                <li key={idx}>➡ {acao}</li>
              ))}
            </ul>
          </div>
        )}

        {moduloAtual === "financeiro" && (
          <div className="bg-[#0F2A1A]/50 rounded-xl p-5 border border-[#34D399]/20 text-left max-w-2xl mx-auto">
            <h3 className="text-sm font-bold text-[#34D399] mb-3">📊 Auditoria do Motor π</h3>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div className="flex justify-between border-b border-[#34D399]/10 py-1">
                <span className="text-[#A7F3D0]/60">Receitas</span>
                <span className="text-white font-medium">R$ {auditoria.receita_total.toLocaleString()}</span>
              </div>
              <div className="flex justify-between border-b border-[#34D399]/10 py-1">
                <span className="text-[#A7F3D0]/60">Despesas</span>
                <span className="text-white font-medium">R$ {auditoria.despesa_total.toLocaleString()}</span>
              </div>
              <div className="flex justify-between border-b border-[#34D399]/10 py-1">
                <span className="text-[#A7F3D0]/60">Lucro</span>
                <span className="text-green-400 font-medium">R$ {auditoria.lucro.toLocaleString()}</span>
              </div>
              <div className="flex justify-between border-b border-[#34D399]/10 py-1">
                <span className="text-[#A7F3D0]/60">Resultado / despesas</span>
                <span className="text-[#34D399] font-medium">
                  {auditoria.roi === null ? "N/D" : auditoria.roi + "%"}
                </span>
              </div>
              <div className="flex justify-between border-b border-[#34D399]/10 py-1 col-span-2">
                <span className="text-[#A7F3D0]/60">Margem sobre receita</span>
                <span className="text-[#34D399] font-medium">
                  {auditoria.margem == null ? "N/D" : auditoria.margem + "%"}
                </span>
              </div>
              <div className="flex justify-between border-b border-[#34D399]/10 py-1 col-span-2">
                <span className="text-[#A7F3D0]/60">Maior risco</span>
                <span className="text-yellow-400 font-medium">{resposta.risco}</span>
              </div>
              <div className="flex justify-between border-b border-[#34D399]/10 py-1 col-span-2">
                <span className="text-[#A7F3D0]/60">Maior oportunidade</span>
                <span className="text-green-400 font-medium">{resposta.oportunidade}</span>
              </div>
              <div className="flex justify-between border-b border-[#34D399]/10 py-1 col-span-2">
                <span className="text-[#A7F3D0]/60">Maior centro de custo</span>
                <span className="text-white font-medium">{resposta.centro_custo}</span>
              </div>
              <div className="flex justify-between border-b border-[#34D399]/10 py-1 col-span-2">
                <span className="text-[#A7F3D0]/60">Maior receita</span>
                <span className="text-white font-medium">{resposta.fonte_receita}</span>
              </div>
            </div>
            <div className="mt-3 p-3 bg-[#34D399]/10 rounded-lg border border-[#34D399]/20">
              <p className="text-xs text-[#A7F3D0]/80">💡 Recomendação do CFO (Equação Z)</p>
              <p className="text-sm text-white font-medium">{resposta.recomendacao}</p>
            </div>
            {resposta.analise_operacional?.tipo === "financeiro" && (
              <div className="mt-4 border-t border-[#34D399]/10 pt-4">
                <h4 className="text-xs font-bold text-[#34D399] mb-2">Consolidação analítica do Python</h4>
                <div className="text-xs text-[#A7F3D0]/70 mb-3">
                  {resposta.analise_operacional.mensal?.length ?? 0} período(s) mensal(is) •
                  {resposta.analise_operacional.categorias?.length ?? 0} grupo(s) de categoria •
                  cobertura por categoria: {resposta.analise_operacional.cobertura_categoria_percentual ?? 0}%
                </div>
                {Array.isArray(resposta.analise_operacional.categorias) &&
                  resposta.analise_operacional.categorias.length > 0 && (
                    <div className="space-y-1">
                      {resposta.analise_operacional.categorias.slice(0, 6).map((item: any, index: number) => (
                        <div key={item.tipo + item.categoria + index} className="flex justify-between gap-3 text-xs border-b border-[#34D399]/10 py-1">
                          <span className="text-[#A7F3D0]/70">{item.tipo} • {item.categoria}</span>
                          <span className="text-white">R$ {Number(item.valor).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                        </div>
                      ))}
                    </div>
                  )}
              </div>
            )}
          </div>
  
  
        )}

        {/* UPGRADE DE PLANO */}
        {moduloAtual === "financeiro" && plano !== "dominus" && (
          <div className="max-w-2xl mx-auto text-center">
            <button
              onClick={() => setShowUpgrade(!showUpgrade)}
              className="text-sm text-[#34D399] hover:text-[#10B981] transition underline"
            >
              {showUpgrade ? "Ocultar upgrade" : "🔓 Migrar para Dominus 360°"}
            </button>
            {showUpgrade && (
              <div className="mt-3 p-4 bg-[#0F2A1A]/50 rounded-xl border border-[#34D399]/20">
                <p className="text-sm text-[#A7F3D0]/80">
                  {plano === "starter" && "Atualize para Dominus 360° e tenha acesso a todos os recursos exclusivos."}
                  {plano === "pro" && "Leve sua gestão ao próximo nível com o Dominus 360°."}
                  {(plano === "master") && "Você já está no topo, mas o Dominus 360° oferece ainda mais inteligência e automação."}
                </p>
                <ul className="text-xs text-left list-disc list-inside text-[#A7F3D0]/60 mt-2 space-y-1">
                  <li>✓ CFO Autônomo com IA preditiva</li>
                  <li>✓ Suporte prioritário 24/7</li>
                  <li>✓ Relatórios personalizados executivos</li>
                  <li>✓ Auditoria contínua e recomendações estratégicas</li>
                  <li>✓ Integração total com Planilha Operacional e Linha do Tempo</li>
                </ul>
                <button className="mt-3 px-4 py-2 bg-[#34D399] text-[#0F2A1A] font-bold rounded-lg hover:bg-[#10B981] transition text-sm">
                  Migrar para Dominus 360°
                </button>
              </div>
            )}
          </div>
        )}

        {/* NAVEGAÇÃO POR MÓDULO */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 max-w-2xl mx-auto mt-4">
          <Link href={destinoModulo.href}>
            <button className="w-full px-4 py-3 rounded-xl bg-[#34D399] text-[#0F2A1A] font-bold hover:bg-[#10B981] transition text-sm">
              Abrir {destinoModulo.label}
            </button>
          </Link>
          {moduloAtual === "financeiro" && (
            <>
              <Link href="/pt/dashboard/cfo">
                <button className="w-full px-4 py-3 rounded-xl bg-[#34D399]/20 border border-[#34D399]/30 text-[#A7F3D0] font-bold hover:bg-[#34D399]/30 transition text-sm">
                  🧠 CFO Inteligente
                </button>
              </Link>
              <Link href="/pt/dashboard/linha-do-tempo">
                <button className="w-full px-4 py-3 rounded-xl bg-[#34D399]/20 border border-[#34D399]/30 text-[#A7F3D0] font-bold hover:bg-[#34D399]/30 transition text-sm">
                  📈 Linha do Tempo
                </button>
              </Link>
            </>
          )}
          <button
            onClick={() => {
              setImplantacaoConcluida(false);
              setResposta(null);
              setArquivos([]);
              setEtapas([]);
              setModoOrigem(null);
              setUploadError(null);
              setUploadSuccess(false);
            }}
            className="w-full px-4 py-3 rounded-xl bg-[#34D399]/10 border border-[#34D399]/20 text-[#A7F3D0] font-bold hover:bg-[#34D399]/20 transition text-sm col-span-2 md:col-span-1"
          >
            🔄 Nova Importação
          </button>
        </div>

      </div>
    );
  }

  // ============================================================
  // FORMULÁRIO DE IMPLANTAÇÃO (inalterado)
  // ============================================================
  return (
    <div className="bg-[#1A3F2A]/60 rounded-3xl border border-[#34D399]/20 p-6 backdrop-blur-sm">
      <button
        onClick={() => setShowForm(!showForm)}
        disabled={filaOcupada}
        className="text-sm font-bold text-[#34D399] hover:text-[#10B981] transition flex items-center gap-2"
      >
        {showForm ? "✕ Fechar" : "📥 Importar dados"}
      </button>

      {showForm && (
        <div className="mt-6 space-y-4">
          <p className="text-sm text-[#A7F3D0]/60">
            Envie arquivos ou rascunhos para o Motor π. O destino será validado pelo módulo e pelos benefícios do seu plano.
            <br />
            <span className="text-xs text-[#A7F3D0]/40">
              Plano atual: <span className="uppercase font-bold text-[#34D399]">{nomePlano}</span>
            </span>
          </p>

          {tipo === "auto" && (
            <label className="block rounded-xl border border-[#34D399]/20 bg-[#0F2A1A]/30 p-4">
              <span className="block text-xs font-bold uppercase tracking-wider text-[#A7F3D0]/70 mb-2">
                Destino dos dados
              </span>
              <select
                value={destinoManual}
                disabled={filaOcupada}
                onChange={(event) => {
                  setDestinoManual(event.target.value as "auto" | "financeiro" | "rebanho" | "pastagem" | "engorda");
                  setArquivos([]);
                  setMensagem("");
                  setUploadError(null);
                  setUploadWarnings([]);
                  setUploadSuccess(false);
                }}
                className="w-full rounded-lg border border-[#34D399]/30 bg-[#0B2418] px-3 py-3 text-sm text-white outline-none focus:border-[#34D399] focus:ring-2 focus:ring-[#34D399]/20"
              >
                <option value="auto">Detectar automaticamente pelo cabeçalho</option>
                <option value="financeiro">Financeiro</option>
                <option value="rebanho">Rebanho</option>
                <option value="pastagem">Pastagem</option>
                <option value="engorda">Engorda</option>
              </select>
              <span className="mt-2 block text-xs text-[#A7F3D0]/50">
                Se a estrutura não identificar o módulo com segurança, escolha Financeiro, Rebanho, Pastagem ou Engorda manualmente.
              </span>
            </label>
          )}

          <div>
            <p className="text-xs font-bold text-[#A7F3D0]/40 uppercase tracking-wider mb-2">Origem dos Dados</p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <button
                disabled={filaOcupada}
                onClick={() => {
                  if (filaOcupada) return;
                  setModoOrigem("excel");
                  setArquivos([]);
                  setMensagem("");
                  setUploadError(null);
                  setUploadSuccess(false);
                }}
                className={`p-4 rounded-xl border-2 text-center transition ${
                  modoOrigem === "excel"
                    ? "border-[#34D399] bg-[#34D399]/10"
                    : "border-[#34D399]/20 hover:border-[#34D399]/40"
                }`}
              >
                <div className="text-3xl">📊</div>
                <div className={`text-sm font-bold ${modoOrigem === "excel" ? "text-[#34D399]" : "text-[#A7F3D0]/60"}`}>
                  {formatosNura ? "Excel / LibreOffice" : "Excel (.xlsx)"}
                </div>
                <div className="text-[8px] text-[#A7F3D0]/30">✓ Disponível</div>
              </button>
              <button
                onClick={() => {
                  if (filaOcupada) return;
                  setModoOrigem("pdf");
                  setArquivos([]);
                  setMensagem("");
                  setUploadError(null);
                  setUploadSuccess(false);
                }}
                className={`p-4 rounded-xl border-2 text-center transition ${
                  modoOrigem === "pdf"
                    ? "border-[#34D399] bg-[#34D399]/10"
                    : "border-[#34D399]/20 hover:border-[#34D399]/40"
                } ${plano === "starter" ? "opacity-50 cursor-not-allowed" : ""}`}
                disabled={filaOcupada || plano === "starter"}
                title={plano === "starter" ? "Disponível a partir do plano Profissional" : ""}
              >
                <div className="text-3xl">📄</div>
                <div className={`text-sm font-bold ${modoOrigem === "pdf" ? "text-[#34D399]" : "text-[#A7F3D0]/60"}`}>
                  PDF estruturado
                </div>
                {plano === "starter" && <div className="text-[8px] text-yellow-400/50">🔒 Upgrade</div>}
                {plano !== "starter" && <div className="text-[8px] text-[#34D399]/50">✓ Disponível</div>}
              </button>
              <button
                disabled={filaOcupada}
                onClick={() => {
                  if (filaOcupada) return;
                  setModoOrigem("csv");
                  setArquivos([]);
                  setMensagem("");
                  setUploadError(null);
                  setUploadSuccess(false);
                }}
                className={`p-4 rounded-xl border-2 text-center transition ${
                  modoOrigem === "csv"
                    ? "border-[#34D399] bg-[#34D399]/10"
                    : "border-[#34D399]/20 hover:border-[#34D399]/40"
                }`}
              >
                <div className="text-3xl">📋</div>
                <div className={`text-sm font-bold ${modoOrigem === "csv" ? "text-[#34D399]" : "text-[#A7F3D0]/60"}`}>
                  {formatosNura ? "CSV / TSV" : "CSV"}
                </div>
                <div className="text-[8px] text-[#A7F3D0]/30">✓ Disponível</div>
              </button>
              <button
                disabled={filaOcupada}
                onClick={() => {
                  if (filaOcupada) return;
                  setModoOrigem("documento");
                  setArquivos([]);
                  setMensagem("");
                  setUploadError(null);
                  setUploadSuccess(false);
                }}
                className={`p-4 rounded-xl border-2 text-center transition ${
                  modoOrigem === "documento"
                    ? "border-[#34D399] bg-[#34D399]/10"
                    : "border-[#34D399]/20 hover:border-[#34D399]/40"
                }`}
              >
                <div className="text-3xl">📝</div>
                <div className={`text-sm font-bold ${
                  modoOrigem === "documento" ? "text-[#34D399]" : "text-[#A7F3D0]/60"
                }`}>
                  Documento / rascunho
                </div>
                <div className="text-[8px] text-[#A7F3D0]/30">DOCX • TXT • MD</div>
              </button>
            </div>
            <div className="mt-3 p-3 bg-[#0F2A1A]/30 rounded-xl border border-dashed border-[#34D399]/10">
              <p className="text-xs text-[#A7F3D0]/50 text-center">
                Imagens e PDFs digitalizados dependem de OCR. Essa leitura ainda não está habilitada neste runtime.
              </p>
            </div>
          </div>

          {modoOrigem && (
            <div className="border-2 border-dashed border-[#34D399]/20 rounded-xl p-4 text-center hover:border-[#34D399]/40 transition cursor-pointer">
              <input
                type="file"
                accept={
                  modoOrigem === "excel"
                    ? formatosNura ? ".xlsx,.xls,.ods" : ".xlsx,.xls"
                    : modoOrigem === "pdf"
                    ? ".pdf"
                    : modoOrigem === "csv"
                    ? formatosNura ? ".csv,.tsv" : ".csv"
                    : (tipoEfetivo === "financeiro" || tipoEfetivo === "auto") ? ".docx,.txt,.md" : ".docx"
                }
                className="hidden"
                id={idArquivo}
                multiple
                disabled={loading || filaOcupada}
                onChange={(e) => {
                  const selecionados = Array.from(e.target.files ?? []);
                  const invalido = selecionados.find(file => !isFormatoPermitido(file.name));
                  if (invalido) {
                    e.target.value = "";
                    setMensagem(`❌ O formato de ${invalido.name} não é permitido no plano ${nomePlano}.`);
                    return;
                  }
                  if (!selecionados.length) return;
                  setArquivos(selecionados);
                  setVersaoFila(v => v + 1);
                  setMensagem("");
                  setResposta(null);
                  setEtapas([]);
                  setUploadError(null);
                  setUploadSuccess(false);
                  e.target.value = "";
                }}
              />
              <label htmlFor={idArquivo} className="cursor-pointer block">
                <div className="text-3xl mb-2">📂</div>
                <p className="text-[#A7F3D0]/60 text-sm">
                  {arquivo ? arquivo.name : arquivos.length ? `${arquivos.length} arquivos selecionados` : `Selecione um ou mais arquivos ${modoOrigem.toUpperCase()}`}
                </p>
                <p className="text-xs text-[#A7F3D0]/40 mt-1">
                  {modoOrigem === "excel" ? ".xlsx, .xls" : modoOrigem === "pdf" ? ".pdf" : modoOrigem === "csv" ? ".csv" : (tipoEfetivo === "financeiro" || tipoEfetivo === "auto") ? ".docx, .txt, .md" : ".docx"}
                </p>
              </label>
            </div>
          )}

          {modoOrigem && !arquivos.length && (
            <CopiaTemporaria key={tipoEfetivo + modoOrigem}
              formatos={(modoOrigem === "excel" ? ["xlsx", "xls", "ods"] : modoOrigem === "csv"
                ? ["csv", "tsv"] : modoOrigem === "pdf" ? ["pdf"] : ["docx", "txt", "md"])
                .filter(ext => isFormatoPermitido("copia." + ext))}
              limiteMB={modoOrigem === "excel" && formatosNura ? 2 : 4}
              bloqueado={loading || filaOcupada} revisar={file => {
                if (!isFormatoPermitido(file.name)) return;
                setArquivos([file]);
                setVersaoFila(v => v + 1);
                setMensagem("");
                setResposta(null);
                setEtapas([]);
                setUploadError(null);
                setUploadSuccess(false);
              }} />
          )}
          {arquivos.length > 1 && (
            <FilaImportacao key={versaoFila} arquivos={arquivos} tipo={tipoEfetivo} formatosNura={formatosNura}
              onBusy={setFilaOcupada} onSuccess={() => {
                onSuccess?.();
                triggerDashboardRefresh?.();
              }} />
          )}

          {etapas.length > 0 && (
            <div className="bg-[#0F2A1A]/30 rounded-xl p-4 space-y-1 border border-[#34D399]/10">
              {etapas.map((etapa) => (
                <div key={etapa.id} className="flex items-center gap-2 text-xs text-[#A7F3D0]/60">
                  <span className="w-4">
                    {etapa.status === "concluido" && "✅"}
                    {etapa.status === "em_andamento" && "⏳"}
                    {etapa.status === "pendente" && "⬜"}
                    {etapa.status === "erro" && "❌"}
                  </span>
                  <span className={etapa.status === "concluido" ? "text-[#34D399]" : ""}>
                    {etapa.label}
                  </span>
                </div>
              ))}
            </div>
          )}

          {mensagem && (
            <div className="bg-[#0F2A1A]/30 rounded-xl p-3">
              <p className="text-xs text-[#A7F3D0]/70">{mensagem}</p>
            </div>
          )}

          {uploadWarnings.length > 0 && (
            <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-left">
              <p className="text-sm font-bold text-amber-200">
                {uploadWarnings.length} aviso(s) na leitura do arquivo
              </p>
              <ul className="mt-2 space-y-1 text-xs text-amber-100/80">
                {uploadWarnings.slice(0, 10).map((warning, index) => (
                  <li key={index}>• {warning}</li>
                ))}
                {uploadWarnings.length > 10 && (
                  <li>• Mais {uploadWarnings.length - 10} aviso(s) não exibido(s).</li>
                )}
              </ul>
            </div>
          )}

          {arquivo && !implantacaoConcluida && (
            <button
              onClick={handleUpload}
              disabled={loading}
              className="w-full px-6 py-3 rounded-xl bg-[#34D399] text-[#0F2A1A] font-bold hover:bg-[#10B981] transition disabled:opacity-50 text-sm"
            >
              {loading ? "⏳ Processando..." : "🚀 Enviar para o Motor π"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

