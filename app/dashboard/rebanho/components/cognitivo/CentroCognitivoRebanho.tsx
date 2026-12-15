"use client";

import Link from "next/link";
import ImportacaoOperacional from "@/app/dashboard/components/ImportacaoOperacional";
import { SANIDADE_COLUNAS, VACINA_COLUNAS } from "@/app/lib/importacao-operacional";
import { useCallback, useEffect, useMemo, useState } from "react";

type PreventiveAlert = {
  id: string;
  level: "info" | "attention" | "critical";
  title: string;
  message: string;
  action: string;
  confidence: "high" | "partial";
  source_name?: string | null;
  source_url?: string | null;
  source_date?: string | null;
  rule_id?: string | null;
  rule_version?: string | null;
  rule_valid_from?: string | null;
  rule_valid_until?: string | null;
  rule_applicability_status?: string | null;
  property_uf?: string | null;
};

type PreventiveAction = {
  id: string;
  animal_id: string | null;
  alert_id: string;
  alert_title: string;
  alert_message: string;
  alert_level: "info" | "attention" | "critical";
  titulo: string;
  descricao: string;
  responsavel: string;
  prazo: string | null;
  prioridade: "baixa" | "normal" | "alta" | "critica";
  status: "pendente" | "em_andamento" | "concluida" | "cancelada";
  conclusao_observacao: string | null;
  evidencia_texto: string | null;
  evidencia_url: string | null;
  historico: Array<Record<string, unknown>>;
  started_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
  animal: { brinco: string | null; lote: string | null } | null;
};

type PreventiveActionStatus = PreventiveAction["status"];
type PreventiveActionPriority = PreventiveAction["prioridade"];

type NuraPreventiva = {
  version?: string;
  records?: {
    animals?: Array<{ animal_id: string; brinco: string | null; lote: string | null; sexo: string | null; data_nascimento: string | null }>;
    brucellosis_candidates?: Array<{
      animal_id: string | null;
      brinco: string | null;
      lote: string | null;
      data_nascimento: string;
      idade_meses: number;
      status_registro: "registro_localizado_na_janela" | "registro_localizado_data_indeterminada" | "registro_localizado_fora_da_janela" | "registro_localizado_imunogeno_nao_confirmado" | "sem_registro_localizado";
      registros_brucelose: Array<{
        imunogeno: string | null;
        data_aplicacao: string | null;
        lote_imunogeno: string | null;
        responsavel_tecnico: string | null;
        idade_na_aplicacao_meses: number | null;
      }>;
    }>;
    brucellosis_regularization_review?: Array<{
      animal_id: string | null;
      brinco: string | null;
      lote: string | null;
      data_nascimento: string;
      idade_meses: number;
      status_registro: "registro_sem_imunogeno_confirmado" | "sem_registro_localizado";
      registros_encontrados: number;
      acao: string;
    }>;
    sanitary_calendar?: {
      rule_id: string;
      rule_version: string;
      valid_from: string;
      valid_until: string | null;
      norm: string;
      source_name: string;
      source_url: string;
      source_date: string;
      minimum_age_months: number;
      maximum_age_months: number;
      property_ufs: string[];
      primary_uf: string | null;
      brucellosis_risk_class: string | null;
      applicability_status: string;
      campaign_windows: Array<{
        semester: string;
        year: number;
        vaccination_start: string;
        vaccination_end: string;
        proof_deadline_iso: string;
        proof_deadline: string;
      }>;
    };
    vaccinations?: Array<{ animal_id: string | null; brinco: string | null; lote: string | null; tipo: string | null; descricao: string | null; data_aplicacao: string | null; imunogeno: string | null; lote_imunogeno: string | null; responsavel_tecnico: string | null; proxima_dose: string | null }>;
    generic_vaccination_dates?: Array<{ animal_id: string; brinco: string | null; lote: string | null; data_vacina: string; data_nascimento: string | null; imunogeno_identificado: boolean }>;
    treatments?: Array<{ animal_id: string | null; brinco: string | null; lote: string | null; tipo: string | null; descricao: string | null; data_aplicacao: string | null; imunogeno: string | null; lote_imunogeno: string | null; responsavel_tecnico: string | null; proxima_dose: string | null }>;
    sanitary_events?: Array<{ animal_id: string | null; brinco: string | null; lote: string | null; tipo: string | null; descricao: string | null; data_evento: string | null }>;
    management?: {
      animals_with_paddock_label?: Array<{ animal_id: string; brinco: string | null; lote: string | null; piquete_informado: string; nome_correspondente_no_cadastro: string | null; correspondencia_exata_por_nome: boolean; area_ha: number | string | null; capacidade_ua: number | string | null }>;
      animals_without_paddock_label?: Array<{ animal_id: string; brinco: string | null; lote: string | null }>;
      animals_with_paddock_label_total?: number;
      animals_without_paddock_label_total?: number;
      animals_with_exact_paddock_name_match?: number;
      animals_without_exact_paddock_name_match?: number;
      paddocks?: Array<{ id: string; nome: string; area_ha: number | string | null; capacidade_ua: number | string | null; status: string | null }>;
      relationship_note?: string;
    };
    regional_health_radar?: {
      status: "available" | "partial" | "unavailable";
      data_status: "official_publications_found" | "no_publications_found_in_search" | "unavailable";
      source_name: string;
      source_url: string;
      information_system_url: string;
      dashboard_data_type: "confirmed_foci_and_cases";
      dashboard_update_cadence: "semestral";
      dashboard_direct_api_available: boolean;
      retrieved_at: string | null;
      property_ufs: string[];
      property_municipalities: string[];
      items: Array<{
        title: string;
        summary: string;
        url: string;
        domain: string;
        published_at: string | null;
        evidence_status: "official_publication_not_confirmed_outbreak";
        review_required: boolean;
      }>;
      reason: string | null;
      methodology: string;
      confirmation_note: string;
    };
    climate?: {
      provider_configured?: boolean;
      data_available?: boolean;
      source_name?: string | null;
      source_url?: string | null;
      source_date?: string | null;
      license_url?: string | null;
      attribution_text?: string | null;
      forecast_model?: string | null;
      reason?: string | null;
      location_name?: string | null;
      location_precision?: "property_coordinates" | "approximate_region" | null;
      location_basis?: "pasture_coordinates" | "pecuariatech_headquarters_reference" | null;
      reference_location?: { nome: string; latitude: number; longitude: number } | null;
      current_weather?: { time: string | null; temperature_2m: number | null; relative_humidity_2m: number | null; dew_point_temperature: number | null; dew_point_source?: "provider" | "estimated_from_temperature_humidity" | "unavailable"; temperature_humidity_index: number | null; apparent_temperature: number | null; precipitation: number | null; wind_speed_10m: number | null } | null;
      daily_forecast?: Array<{ date: string; temperature_max: number | null; temperature_min: number | null; precipitation_mm: number | null }>;
      locations?: Array<{ nome: string; latitude: number | string; longitude: number | string }>;
    };
  };
  status?: "READY" | "PARTIAL" | "UNAVAILABLE";
  generated_at?: string | null;
  alerts?: PreventiveAlert[];
  data_gaps?: string[];
  evidence?: {
    animals?: number | null;
    females?: number | null;
    females_with_generic_vaccine_date?: number | null;
    females_in_brucellosis_age_range?: number | null;
    birth_date_available?: boolean | null;
    vaccine_type_available?: boolean | null;
    treatment_records?: number | null;
    sanitary_event_records?: number | null;
    temperature_sensor_records?: number | null;
    regional_health_radar_status?: "available" | "partial" | "unavailable";
    regional_health_official_publications?: number;
    pastures?: number | null;
    paddocks?: number | null;
  };
  disclaimer?: string;
};

type NuraRecords = NonNullable<NuraPreventiva["records"]>;
type SanitaryAnimalProfile = NonNullable<NuraRecords["animals"]>[number];
type IndividualSanitaryRow = {
  animal: SanitaryAnimalProfile;
  vaccinations: NonNullable<NuraRecords["vaccinations"]>;
  treatments: NonNullable<NuraRecords["treatments"]>;
  genericVaccinationDates: NonNullable<NuraRecords["generic_vaccination_dates"]>;
  sanitaryEvents: NonNullable<NuraRecords["sanitary_events"]>;
  brucellosisCandidate?: NonNullable<NuraRecords["brucellosis_candidates"]>[number];
  brucellosisReview?: NonNullable<NuraRecords["brucellosis_regularization_review"]>[number];
};

type Props = {
  acessoAcoesPreventivas: boolean;
  diagnostico?: {
    score_biologico?: number | null;
    risco?: string | null;
    compliance?: number | null;
    pressao?: number | null;
    temperatura?: number | null;
    sanidade?: number | null;
    peso?: number | null;
    ganho?: number | null;
  } | null;
  gmdRecordsWithoutValidatedUnit?: number | null;
  advisory?: string[];
  decisao?: string;
  runtimeOnline?: boolean;
  runtimeStatus?: string;
  nuraPreventiva?: NuraPreventiva | null;
  engordaRows?: Array<{
    id: string;
    lote: string | null;
    peso_inicial: number | string | null;
    peso_final: number | string | null;
    data_inicio: string | null;
    data_fim: string | null;
    duracao_dias: number | null;
  }>;
  engordaStatus?: "loading" | "available" | "not_included" | "error";
  onRefresh?: () => void;
};

type TopicId = "vaccination" | "health" | "actions" | "radar" | "climate" | "management" | "gmd" | "data";

type Topic = {
  id: TopicId;
  label: string;
  subtitle: string;
  emoji: string;
  counterLabel: string;
  accent: "teal" | "green" | "lime" | "blue" | "amber";
};

const TOPICS: Topic[] = [
  {
    id: "vaccination",
    label: "Vacinação",
    subtitle: "Calendário e campanhas",
    emoji: "💉",
    counterLabel: "alertas",
    accent: "teal",
  },
  {
    id: "health",
    label: "Sanidade",
    subtitle: "Tratamentos e ocorrências",
    emoji: "🩺",
    counterLabel: "alertas",
    accent: "green",
  },
  {
    id: "actions",
    label: "Ações preventivas",
    subtitle: "Organizar e acompanhar alertas",
    emoji: "✅",
    counterLabel: "em aberto",
    accent: "amber",
  },
  {
    id: "radar",
    label: "Radar regional",
    subtitle: "Publicações oficiais de sanidade",
    emoji: "📡",
    counterLabel: "publicações",
    accent: "blue",
  },
  {
    id: "climate",
    label: "Clima",
    subtitle: "Temperatura e conforto",
    emoji: "🌤️",
    counterLabel: "alertas",
    accent: "blue",
  },
  {
    id: "management",
    label: "Manejo",
    subtitle: "Pastagem e lotação",
    emoji: "🌱",
    counterLabel: "alertas",
    accent: "lime",
  },
  {
    id: "gmd",
    label: "GMD",
    subtitle: "Ganho e evolução do peso",
    emoji: "📈",
    counterLabel: "ciclos",
    accent: "lime",
  },
  {
    id: "data",
    label: "Dados pendentes",
    subtitle: "Completar informações",
    emoji: "📋",
    counterLabel: "pendências",
    accent: "amber",
  },
];

const ANNUAL_VACCINATION_GUIDE = [
  {
    name: "Brucelose · B19 / RB51",
    status: "Obrigatória · PNCEBT",
    audience: "Bezerras bovinas e bubalinas de 3 a 8 meses",
    schedule: "Dose única B19; em bovinos, RB51 pode ser utilizada como alternativa. Bezerras cuja situação vacinal precise ser regularizada fora da janela devem ser avaliadas para RB51.",
    note: "Aplicação sob responsabilidade de médico-veterinário cadastrado no Serviço Veterinário Estadual. Exige marcação e comprovação oficial. A campanha nacional de 2026 exclui UFs classificadas como risco A.",
    source: "MAPA · PNCEBT e Portaria SDA/MAPA nº 1.633/2026",
    href: "https://www.gov.br/agricultura/pt-br/assuntos/sanidade-animal-e-vegetal/saude-animal/programas-de-saude-animal/pncebt/arquivos/vacinacao-contra-brucelose",
  },
  {
    name: "Clostridioses",
    status: "Recomendação técnica",
    audience: "Bezerros no maternal e rebanho",
    schedule: "Referência Embrapa: primovacinação no maternal, reforço após 30 dias e reforço anual no rebanho. Ajustar ao produto, histórico e orientação veterinária.",
    note: "A composição das vacinas varia; confirme quais agentes estão cobertos pelo imunógeno utilizado.",
    source: "Embrapa Gado de Corte · Calendário de manejos 2025",
    href: "https://cloud.cnpgc.embrapa.br/calendario-manejo/files/2025/05/calendario_manejo_2025.pdf",
  },
  {
    name: "IBR / BVD",
    status: "Conforme risco e veterinário",
    audience: "Maternal, recria e animais de reprodução",
    schedule: "Referência Embrapa: dose no maternal, reforço após 30 dias e reforço anual. Protocolos reprodutivos devem considerar histórico, categoria e produto.",
    note: "Não é uma obrigação vacinal federal uniforme para todas as propriedades.",
    source: "Embrapa Gado de Corte · Calendário de manejos 2025",
    href: "https://cloud.cnpgc.embrapa.br/calendario-manejo/files/2025/05/calendario_manejo_2025.pdf",
  },
  {
    name: "Leptospirose",
    status: "Conforme risco e veterinário",
    audience: "Maternal e animais adultos, sobretudo reprodutores",
    schedule: "Referência Embrapa: dose no maternal e reforço após 30 dias; reforços posteriores podem ser semestrais ou trimestrais conforme risco e avaliação veterinária.",
    note: "Respeitar o intervalo indicado na bula do produto e pelo responsável técnico.",
    source: "Embrapa Gado de Corte · Calendário de manejos 2025",
    href: "https://cloud.cnpgc.embrapa.br/calendario-manejo/files/2025/05/calendario_manejo_2025.pdf",
  },
  {
    name: "Diarreia neonatal",
    status: "Pré-parto · quando indicada",
    audience: "Novilhas e matrizes com parto previsto",
    schedule: "Referência Embrapa: vacinação das novilhas 60 e 30 dias antes do parto; matrizes conforme reforço anual e protocolo do produto.",
    note: "É um protocolo materno para proteção do bezerro via colostro, não uma vacina aplicada indistintamente a todo o rebanho.",
    source: "Embrapa Gado de Corte · Calendário de manejos 2025",
    href: "https://cloud.cnpgc.embrapa.br/calendario-manejo/files/2025/05/calendario_manejo_2025.pdf",
  },
  {
    name: "Raiva dos herbívoros",
    status: "Condicional · foco / área de risco",
    audience: "Bovinos e outros herbívoros em área de risco",
    schedule: "MAPA recomenda vacinação quando há focos; primovacinação preferencialmente a partir de 3 meses, reforço 30 dias depois e revacinação considerando duração máxima de imunidade de 12 meses.",
    note: "A obrigatoriedade pode ser temporária e definida pelo Serviço Veterinário Estadual. Não presumir obrigação nacional para toda propriedade.",
    source: "MAPA · Programa Nacional de Controle da Raiva dos Herbívoros",
    href: "https://www.gov.br/agricultura/pt-br/assuntos/sanidade-animal-e-vegetal/saude-animal/programas-de-saude-animal/raiva-dos-herbivoros-e-eeb/vacina-antirrabica",
  },
] as const;

function categoryForAlert(alert: PreventiveAlert): Exclude<TopicId, "data" | "radar"> {
  const text = `${alert.id} ${alert.title} ${alert.message}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  // Alertas de vigilância epidemiológica não são campanhas de vacinação.
  if (alert.id === "febre-aftosa-sem-vacinacao" || alert.id === "raiva-focos-locais") return "health";
  if (/brucelose|vacina|vacin/.test(text)) return "vaccination";
  if (/\bgmd\b|ganho medio|ganho de peso|peso evolutivo/.test(text)) return "gmd";
  if (/sanidade|sanitario|tratamento|historico sanit|evento sanit|imun/.test(text)) return "health";
  if (/clima|temperatura|telemetria|termic|thi/.test(text)) return "climate";
  return "management";
}

function radarPublicationCategory(item: { title: string; summary: string }) {
  const content = `${item.title} ${item.summary}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  if (/diario oficial|portaria|instrucao normativa|resolucao|decreto|ato normativo/.test(content)) {
    return "Ato oficial";
  }
  if (/foco|surto|ocorrencia|notificacao|investigacao|suspeita|alerta|vigilancia|febre aftosa|brucelose|tuberculose|raiva|influenza/.test(content)) {
    return "Alerta ou vigilância";
  }
  if (/programa|manual|guia|campanha|orientacao|orientacoes/.test(content)) {
    return "Programa ou referência técnica";
  }
  return "Informação institucional";
}

function currentDateOnlyInBrazil(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Cuiaba",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function civilDate(value?: string | null) {
  if (!value) return null;

  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (match) return `${match[3]}/${match[2]}/${match[1]}`;

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(parsed);
}

type EngordaRow = {
  id: string;
  lote: string | null;
  peso_inicial: number | string | null;
  peso_final: number | string | null;
  data_inicio: string | null;
  data_fim: string | null;
  duracao_dias: number | null;
};

function dateOrdinal(value?: string | null): number | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const timestamp = Date.UTC(year, month - 1, day);
  const date = new Date(timestamp);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return Math.floor(timestamp / 86_400_000);
}

function calculateGmd(row: EngordaRow): number | null {
  const initial = Number(row.peso_inicial);
  const final = Number(row.peso_final);
  const start = dateOrdinal(row.data_inicio);
  const end = dateOrdinal(row.data_fim);
  if (!Number.isFinite(initial) || !Number.isFinite(final) || initial <= 0 || final <= 0 || start === null || end === null) return null;
  const days = end - start;
  if (days <= 0) return null;
  return Number(((final - initial) / days).toFixed(3));
}

function gapDestination(gap: string): { href: string; label: string } {
  const value = gap.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/gmd|pesagem|peso|engorda/.test(value)) return { href: "/pt/dashboard/engorda", label: "Abrir Engorda" };
  if (/clima|coordenada|latitude|longitude|pastagem|piquete|lotacao|capacidade|area/.test(value)) return { href: "/pt/dashboard/pastagem", label: "Abrir Pastagem" };
  if (/sanidade|tratamento|evento/.test(value)) return { href: "/pt/dashboard/rebanho#sanidade-animal", label: "Ver sanidade" };
  return { href: "/pt/dashboard/rebanho#cadastro-animal", label: "Atualizar rebanho" };
}

function IndividualRecord({
  title,
  identifier,
  lot,
  date,
  description,
  immunogen,
  immunogenBatch,
  technicalResponsible,
  nextDose,
}: {
  title: string;
  identifier?: string | null;
  lot?: string | null;
  date?: string | null;
  description?: string | null;
  immunogen?: string | null;
  immunogenBatch?: string | null;
  technicalResponsible?: string | null;
  nextDose?: string | null;
}) {
  const evidence = [
    { label: "Imunógeno", value: immunogen },
    { label: "Lote do imunógeno", value: immunogenBatch },
    { label: "Responsável técnico", value: technicalResponsible },
    { label: "Próxima dose informada", value: nextDose ? civilDate(nextDose) : null },
  ].filter((item) => Boolean(item.value));

  return (
    <article className="rounded-xl border border-[#355C46] bg-[#183D2C] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold text-[#F0F7F2]">{title}</div>
        <div className="text-[10px] font-semibold text-[#8DE0BF]">
          {identifier ? `Brinco ${identifier}` : "Animal sem brinco identificado"}
          {lot ? ` · Lote ${lot}` : ""}
        </div>
      </div>
      {description && <p className="mt-1 text-[11px] leading-relaxed text-[#BBD2C4]">{description}</p>}
      {date && <p className="mt-2 text-[10px] text-[#8FAF9C]">Data registrada: {civilDate(date)}</p>}
      {evidence.length > 0 && (
        <dl className="mt-3 grid gap-2 border-t border-[#355C46] pt-3 sm:grid-cols-2">
          {evidence.map((item) => (
            <div key={item.label} className="min-w-0">
              <dt className="text-[9px] font-bold uppercase tracking-wide text-[#8FAF9C]">{item.label}</dt>
              <dd className="mt-0.5 break-words text-[11px] font-semibold text-[#DDECE1]">{item.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </article>
  );
}

function levelLabel(level: PreventiveAlert["level"]) {
  if (level === "critical") return "Prioridade";
  if (level === "attention") return "Atenção";
  return "Orientação";
}

function topicPalette(accent: Topic["accent"], selected: boolean) {
  const palettes = {
    teal: {
      icon: "bg-[#D7F3EE] text-[#087F72]",
      ring: "border-[#40BFB0]",
      count: "bg-[#E0F5F1] text-[#087F72]",
      bar: "bg-[#20A99B]",
    },
    green: {
      icon: "bg-[#DFF3E5] text-[#27824B]",
      ring: "border-[#54B77A]",
      count: "bg-[#E5F5E9] text-[#27824B]",
      bar: "bg-[#36A65F]",
    },
    lime: {
      icon: "bg-[#DFF3E5] text-[#17613A]",
      ring: "border-[#54B77A]",
      count: "bg-[#E5F5E9] text-[#27824B]",
      bar: "bg-[#36A65F]",
    },
    blue: {
      icon: "bg-[#D7F3EE] text-[#087F72]",
      ring: "border-[#40BFB0]",
      count: "bg-[#E0F5F1] text-[#087F72]",
      bar: "bg-[#20A99B]",
    },
    amber: {
      icon: "bg-[#FFF0D5] text-[#A86A10]",
      ring: "border-[#D7A34A]",
      count: "bg-[#FFF3DE] text-[#A86A10]",
      bar: "bg-[#D69A36]",
    },
  }[accent];

  return {
    ...palettes,
    border: selected ? palettes.ring : "border-[#DCE8E1]",
    shadow: selected ? "shadow-[0_8px_24px_rgba(20,100,70,0.12)]" : "shadow-sm",
  };
}

export default function CentroCognitivoRebanho({
  diagnostico,
  advisory = [],
  runtimeOnline,
  runtimeStatus,
  nuraPreventiva,
  gmdRecordsWithoutValidatedUnit,
  engordaRows = [],
  engordaStatus = "loading",
  acessoAcoesPreventivas,
  onRefresh,
}: Props) {
  const [activeTopic, setActiveTopic] = useState<TopicId | null>(null);
  const [expandedAlert, setExpandedAlert] = useState<string | null>(null);
  const [selectedSanitaryAnimalId, setSelectedSanitaryAnimalId] = useState("");
  const [vaccinationForm, setVaccinationForm] = useState({
    animal_id: "",
    imunogeno: "",
    data_aplicacao: "",
    lote_imunogeno: "",
    responsavel_tecnico: "",
    proxima_dose: "",
  });
  const [vaccinationSubmitting, setVaccinationSubmitting] = useState(false);
  const [vaccinationFeedback, setVaccinationFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [birthDateDrafts, setBirthDateDrafts] = useState<Record<string, string>>({});
  const [birthDateSaving, setBirthDateSaving] = useState<string | null>(null);
  const [birthDateFeedback, setBirthDateFeedback] = useState<Record<string, { type: "success" | "error"; message: string }>>({});
  const [healthForm, setHealthForm] = useState({
    action: "registrar_tratamento" as "registrar_tratamento" | "registrar_evento_sanitario",
    animal_id: "",
    tipo: "",
    descricao: "",
    data_registro: "",
  });
  const [healthSubmitting, setHealthSubmitting] = useState(false);
  const [healthFeedback, setHealthFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [preventiveActions, setPreventiveActions] = useState<PreventiveAction[]>([]);
  const [preventiveActionsStatus, setPreventiveActionsStatus] = useState<
    "idle" | "loading" | "available" | "locked" | "error"
  >(acessoAcoesPreventivas ? "idle" : "locked");
  const [creatingActionAlert, setCreatingActionAlert] = useState<PreventiveAlert | null>(null);
  const [preventiveActionForm, setPreventiveActionForm] = useState({
    animal_id: "",
    titulo: "",
    descricao: "",
    responsavel: "",
    prazo: "",
    prioridade: "normal" as PreventiveActionPriority,
  });
  const [preventiveActionSubmitting, setPreventiveActionSubmitting] = useState(false);
  const [preventiveActionFeedback, setPreventiveActionFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [actionEvidenceDrafts, setActionEvidenceDrafts] = useState<Record<string, string>>({});

  const alerts = nuraPreventiva?.alerts ?? [];
  const dataGaps = nuraPreventiva?.data_gaps ?? [];
  const records = nuraPreventiva?.records;
  const individualSanitaryRows = useMemo<IndividualSanitaryRow[]>(() => {
    const animalsById = new Map((records?.animals ?? []).map((animal) => [animal.animal_id, animal]));
    const rows = new Map<string, IndividualSanitaryRow>();

    const ensureRow = (
      animalId: string | null | undefined,
      fallback?: { brinco?: string | null; lote?: string | null; data_nascimento?: string | null },
    ) => {
      if (!animalId) return null;
      const existing = rows.get(animalId);
      if (existing) return existing;
      const animal = animalsById.get(animalId) ?? {
        animal_id: animalId,
        brinco: fallback?.brinco ?? null,
        lote: fallback?.lote ?? null,
        sexo: null,
        data_nascimento: fallback?.data_nascimento ?? null,
      };
      const row: IndividualSanitaryRow = {
        animal,
        vaccinations: [],
        treatments: [],
        genericVaccinationDates: [],
        sanitaryEvents: [],
      };
      rows.set(animalId, row);
      return row;
    };

    // Mantém todos os animais cadastrados selecionáveis, mesmo sem histórico.
    for (const animal of records?.animals ?? []) {
      ensureRow(animal.animal_id, animal);
    }
    for (const record of records?.vaccinations ?? []) {
      ensureRow(record.animal_id, record)?.vaccinations.push(record);
    }
    for (const record of records?.treatments ?? []) {
      ensureRow(record.animal_id, record)?.treatments.push(record);
    }
    for (const record of records?.generic_vaccination_dates ?? []) {
      ensureRow(record.animal_id, record)?.genericVaccinationDates.push(record);
    }
    for (const record of records?.sanitary_events ?? []) {
      ensureRow(record.animal_id, record)?.sanitaryEvents.push(record);
    }
    for (const candidate of records?.brucellosis_candidates ?? []) {
      const row = ensureRow(candidate.animal_id, candidate);
      if (row) row.brucellosisCandidate = candidate;
    }
    for (const review of records?.brucellosis_regularization_review ?? []) {
      const row = ensureRow(review.animal_id, review);
      if (row) row.brucellosisReview = review;
    }

    return Array.from(rows.values()).sort((a, b) =>
      (a.animal.brinco || a.animal.animal_id).localeCompare(
        b.animal.brinco || b.animal.animal_id,
        "pt-BR"
      )
    );
  }, [records]);
  const selectedSanitaryRow = useMemo(
    () => individualSanitaryRows.find((row) => row.animal.animal_id === selectedSanitaryAnimalId) ?? null,
    [individualSanitaryRows, selectedSanitaryAnimalId]
  );
  const scheduledVaccinationDoses = useMemo(() => {
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Cuiaba",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const todayOrdinal = dateOrdinal(today);

    return (records?.vaccinations ?? [])
      .flatMap((record, index) => {
        const dueOrdinal = dateOrdinal(record.proxima_dose);
        if (dueOrdinal === null) return [];
        return [{
          ...record,
          doseOrdinal: dueOrdinal,
          recordKey: `${record.animal_id ?? "na"}-${record.proxima_dose}-${index}`,
          dateStatus: todayOrdinal !== null && dueOrdinal < todayOrdinal ? "past" as const : "current" as const,
        }];
      })
      .sort((a, b) => a.doseOrdinal - b.doseOrdinal);
  }, [records?.vaccinations]);
  const validatedEngorda = useMemo(
    () => engordaRows.map((row) => ({ ...row, calculated_gmd: calculateGmd(row) })),
    [engordaRows]
  );
  const validatedEngordaCount = validatedEngorda.filter((row) => row.calculated_gmd !== null).length;

  const topicCounts = useMemo(
    () =>
      TOPICS.map((topic) => ({
        ...topic,
        count:
          topic.id === "data"
            ? dataGaps.length
            : topic.id === "actions"
              ? preventiveActionsStatus === "available"
                ? preventiveActions.filter((item) => item.status === "pendente" || item.status === "em_andamento").length
                : preventiveActionsStatus === "locked" ? "Ultra+" : "—"
              : topic.id === "gmd"
                ? engordaStatus === "available" ? validatedEngordaCount : gmdRecordsWithoutValidatedUnit ?? "—"
                : topic.id === "radar"
                  ? records?.regional_health_radar?.status === "unavailable"
                    ? "—"
                    : records?.regional_health_radar?.items?.length ?? "—"
                  : alerts.filter((alert) => categoryForAlert(alert) === topic.id).length,
      })),
    [alerts, dataGaps, gmdRecordsWithoutValidatedUnit, engordaStatus, validatedEngordaCount, records?.regional_health_radar, preventiveActions, preventiveActionsStatus]
  );

  const selectedTopic = TOPICS.find((topic) => topic.id === activeTopic) ?? null;

  const loadPreventiveActions = useCallback(async () => {
    if (!acessoAcoesPreventivas) return;
    setPreventiveActionsStatus("loading");
    try {
      const response = await fetch("/api/rebanho?resource=acoes_preventivas", {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      });
      const payload = await response.json().catch(() => null);
      if (response.status === 403 || payload?.code === "MOTOR_PI_BENEFIT_REQUIRED") {
        setPreventiveActions([]);
        setPreventiveActionsStatus("locked");
        return;
      }
      if (!response.ok || payload?.ok !== true || !Array.isArray(payload.data)) {
        throw new Error(payload?.error || "Não foi possível consultar as ações preventivas.");
      }
      setPreventiveActions(payload.data as PreventiveAction[]);
      setPreventiveActionsStatus("available");
    } catch {
      setPreventiveActionsStatus("error");
    }
  }, [acessoAcoesPreventivas]);

  useEffect(() => {
    if (activeTopic !== "actions" || !acessoAcoesPreventivas) return;
    void loadPreventiveActions();
  }, [activeTopic, acessoAcoesPreventivas, loadPreventiveActions]);

  const selectedAlerts = useMemo(
    () =>
      activeTopic && activeTopic !== "data"
        ? alerts.filter((alert) => categoryForAlert(alert) === activeTopic)
        : [],
    [activeTopic, alerts]
  );

  const runtimeLabel =
    runtimeOnline === true
      ? "Motor conectado"
      : runtimeOnline === false
        ? runtimeStatus?.toUpperCase() || "Motor indisponível"
        : "Status não confirmado";

  const analysisLabel =
    nuraPreventiva?.status === "READY"
      ? "Dados disponíveis"
      : nuraPreventiva?.status === "UNAVAILABLE"
        ? "Análise indisponível"
        : "Análise parcial";

  const updatedAt = civilDate(nuraPreventiva?.generated_at);
  const visibleAdvisory = advisory.filter(
    (item) => !alerts.some((alert) => alert.message === item)
  );

  function startPreventiveAction(alert: PreventiveAlert) {
    setCreatingActionAlert(alert);
    setPreventiveActionFeedback(null);
    setPreventiveActionForm({
      animal_id: "",
      titulo: alert.action || alert.title,
      descricao: alert.action || alert.message,
      responsavel: "",
      prazo: "",
      prioridade:
        alert.level === "critical" ? "critica" :
        alert.level === "attention" ? "alta" : "normal",
    });
  }

  async function handleCreatePreventiveAction(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!creatingActionAlert) return;
    setPreventiveActionSubmitting(true);
    setPreventiveActionFeedback(null);
    try {
      const response = await fetch("/api/rebanho", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          action: "criar_acao_preventiva",
          alert_id: creatingActionAlert.id,
          alert_title: creatingActionAlert.title,
          alert_message: creatingActionAlert.message,
          alert_level: creatingActionAlert.level,
          rule_id: creatingActionAlert.rule_id ?? null,
          rule_version: creatingActionAlert.rule_version ?? null,
          alert_snapshot: creatingActionAlert,
          ...preventiveActionForm,
          animal_id: preventiveActionForm.animal_id || null,
        }),
      });
      const payload = await response.json().catch(() => null);
      if (response.status === 403 || payload?.code === "MOTOR_PI_BENEFIT_REQUIRED") {
        setPreventiveActionsStatus("locked");
        throw new Error("O gerenciamento de ações preventivas exige o benefício Motor π (Ultra ou superior).");
      }
      if (!response.ok || payload?.ok !== true) {
        throw new Error(payload?.error || "Não foi possível criar a ação preventiva.");
      }
      setPreventiveActionFeedback({ type: "success", message: "Ação criada e vinculada ao alerta da NURA." });
      setCreatingActionAlert(null);
      await loadPreventiveActions();
    } catch (error) {
      setPreventiveActionFeedback({
        type: "error",
        message: error instanceof Error ? error.message : "Falha ao criar a ação preventiva.",
      });
    } finally {
      setPreventiveActionSubmitting(false);
    }
  }

  async function handleUpdatePreventiveAction(actionId: string, status: PreventiveActionStatus) {
    const evidence = actionEvidenceDrafts[actionId]?.trim() ?? "";
    if ((status === "concluida" || status === "cancelada") && !evidence) {
      setPreventiveActionFeedback({
        type: "error",
        message: status === "concluida"
          ? "Registre a evidência antes de concluir a ação."
          : "Registre o motivo antes de cancelar a ação.",
      });
      return;
    }
    setPreventiveActionSubmitting(true);
    setPreventiveActionFeedback(null);
    try {
      const response = await fetch("/api/rebanho", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          action: "atualizar_acao_preventiva",
          id: actionId,
          status,
          ...(status === "concluida" || status === "cancelada"
            ? { evidencia_texto: evidence, conclusao_observacao: evidence }
            : {}),
        }),
      });
      const payload = await response.json().catch(() => null);
      if (response.status === 403 || payload?.code === "MOTOR_PI_BENEFIT_REQUIRED") {
        setPreventiveActionsStatus("locked");
        throw new Error("O gerenciamento de ações preventivas exige o benefício Motor π.");
      }
      if (!response.ok || payload?.ok !== true) {
        throw new Error(payload?.error || "Não foi possível atualizar a ação preventiva.");
      }
      setPreventiveActionFeedback({
        type: "success",
        message: status === "em_andamento"
          ? "Ação iniciada."
          : status === "concluida"
            ? "Ação concluída com evidência registrada."
            : status === "cancelada"
              ? "Ação cancelada e motivo registrado."
              : "Ação atualizada.",
      });
      await loadPreventiveActions();
    } catch (error) {
      setPreventiveActionFeedback({
        type: "error",
        message: error instanceof Error ? error.message : "Falha ao atualizar a ação preventiva.",
      });
    } finally {
      setPreventiveActionSubmitting(false);
    }
  }

  async function handleRegisterVaccination(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setVaccinationSubmitting(true);
    setVaccinationFeedback(null);
    try {
      const response = await fetch("/api/rebanho", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action: "registrar_vacinacao", ...vaccinationForm }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || payload?.ok !== true) {
        throw new Error(payload?.error || "Não foi possível registrar a vacinação.");
      }
      setVaccinationFeedback({ type: "success", message: "Vacinação registrada no histórico individual do animal." });
      setVaccinationForm((current) => ({
        ...current,
        imunogeno: "",
        data_aplicacao: "",
        lote_imunogeno: "",
        responsavel_tecnico: "",
        proxima_dose: "",
      }));
      onRefresh?.();
    } catch (error) {
      setVaccinationFeedback({
        type: "error",
        message: error instanceof Error ? error.message : "Falha ao registrar a vacinação.",
      });
    } finally {
      setVaccinationSubmitting(false);
    }
  }

  async function handleRegisterHealthRecord(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setHealthSubmitting(true);
    setHealthFeedback(null);
    try {
      const payload = {
        action: healthForm.action,
        animal_id: healthForm.animal_id,
        tipo: healthForm.tipo,
        descricao: healthForm.descricao,
        ...(healthForm.action === "registrar_evento_sanitario"
          ? { data_evento: healthForm.data_registro }
          : { data_aplicacao: healthForm.data_registro }),
      };
      const response = await fetch("/api/rebanho", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true) {
        throw new Error(result?.error || "Não foi possível registrar a informação sanitária.");
      }
      setHealthFeedback({
        type: "success",
        message: healthForm.action === "registrar_evento_sanitario"
          ? "Ocorrência registrada no histórico sanitário."
          : "Tratamento registrado no histórico individual.",
      });
      setHealthForm((current) => ({ ...current, tipo: "", descricao: "", data_registro: "" }));
      onRefresh?.();
    } catch (error) {
      setHealthFeedback({
        type: "error",
        message: error instanceof Error ? error.message : "Falha ao registrar a informação sanitária.",
      });
    } finally {
      setHealthSubmitting(false);
    }
  }

  async function handleUpdateBirthDate(animalId: string) {
    const dataNascimento = birthDateDrafts[animalId];
    if (!dataNascimento) {
      setBirthDateFeedback((current) => ({
        ...current,
        [animalId]: { type: "error", message: "Informe a data de nascimento." },
      }));
      return;
    }
    setBirthDateSaving(animalId);
    try {
      const response = await fetch("/api/rebanho", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          action: "atualizar_nascimento",
          animal_id: animalId,
          data_nascimento: dataNascimento,
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || payload?.ok !== true) {
        throw new Error(payload?.error || "Não foi possível atualizar o nascimento.");
      }
      setBirthDateFeedback((current) => ({
        ...current,
        [animalId]: { type: "success", message: "Nascimento atualizado." },
      }));
      onRefresh?.();
    } catch (error) {
      setBirthDateFeedback((current) => ({
        ...current,
        [animalId]: {
          type: "error",
          message: error instanceof Error ? error.message : "Falha ao atualizar o nascimento.",
        },
      }));
    } finally {
      setBirthDateSaving(null);
    }
  }

  useEffect(() => {
    const syncTopicFromLocation = () => {
      const hash = window.location.hash.replace(/^#/, "");
      const topicId = hash.startsWith("nura-rebanho-")
        ? hash.slice("nura-rebanho-".length)
        : "";
      const topic = TOPICS.find((item) => item.id === topicId);
      setActiveTopic(topic?.id ?? null);
      setExpandedAlert(null);
    };

    syncTopicFromLocation();
    window.addEventListener("hashchange", syncTopicFromLocation);
    return () => window.removeEventListener("hashchange", syncTopicFromLocation);
  }, []);

  function selectTopic(topicId: TopicId | null) {
    setActiveTopic(topicId);
    setExpandedAlert(null);
    const target = topicId ? `#nura-rebanho-${topicId}` : "#nura-rebanho-overview";
    if (window.location.hash !== target) window.location.hash = target;
  }

  return (
    <section id="nura-rebanho-cognitive-panel" className="scroll-mt-6 overflow-hidden rounded-[26px] border border-[#284B3A] bg-[#0D251B] shadow-[0_20px_65px_rgba(4,35,22,0.18)]">
      <div className="p-4 md:p-6">
        {!selectedTopic && (
          <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-black uppercase tracking-[0.18em] text-[#57CDA8]">
                Acompanhamento inteligente
              </div>
              <h3 className="mt-1 text-base font-extrabold text-[#F0F7F2] md:text-lg">
                O que precisa da sua atenção?
              </h3>
            </div>
            {updatedAt && (
              <span className="text-[10px] font-medium text-[#A9C5B5]">
                Atualizado em {updatedAt}
              </span>
            )}
          </div>
  
          {/* Clickable topic tiles: no alert copy until the user selects a topic. */}
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6">
            {topicCounts.map((topic) => {
              const selected = activeTopic === topic.id;
              const palette = topicPalette(topic.accent, selected);
              return (
                <button
                  key={topic.id}
                  id={`nura-rebanho-${topic.id}`}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => selectTopic(topic.id)}
                  className={`group min-w-0 rounded-2xl border bg-[#153A2A] p-3 text-left transition duration-150 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#168D75] md:p-4 ${palette.border} ${palette.shadow}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${palette.icon}`}>
                      <span className="text-[25px] leading-none drop-shadow-sm" role="img" aria-label={topic.label}>{topic.emoji}</span>
                    </span>
                    <span className={`inline-flex items-baseline rounded-lg px-2 py-1 ${palette.count}`} aria-label={`${topic.count} ${topic.counterLabel}`}>
                      <span className="text-xs font-black tabular-nums">{topic.count}</span>
                      <span className="ml-1 text-[8px] font-bold uppercase tracking-wide">{topic.counterLabel}</span>
                    </span>
                  </div>
                  <div className="mt-3 text-sm font-extrabold leading-tight text-[#F0F7F2]">
                    {topic.label}
                  </div>
                  <p className="mt-1 min-h-[30px] text-[10px] leading-snug text-[#B0C8B8]">
                    {topic.subtitle}
                  </p>
                  <div className="mt-3 flex items-center justify-between">
                    <span className="text-[10px] font-bold text-[#5BD7B2]">
                      {selected ? "Fechar" : "Ver acompanhamento"}
                    </span>
                    <span className="text-sm font-bold text-[#5BD7B2]" aria-hidden="true">
                      {selected ? "−" : "↗"}
                    </span>
                  </div>
                  <div className="mt-3 h-px w-full bg-[#315342]" />
                </button>
              );
            })}
          </div>
  
  
          </>
        )}

        {/* Selected topic: content appears only after click. */}
        {selectedTopic && (
          <section
            id={`nura-rebanho-${activeTopic}`}
            className="scroll-mt-6 overflow-hidden rounded-2xl border border-[#355C46] bg-[#153A2A] shadow-sm"
            aria-live="polite"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#31523F] bg-[#183D2C] px-4 py-3 md:px-5">
              <div>
                <div className="text-[9px] font-black uppercase tracking-[0.17em] text-[#71D7B7]">
                  Assunto selecionado
                </div>
                <h4 className="mt-1 text-base font-extrabold text-[#F0F7F2]">
                  {selectedTopic.label}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => selectTopic(null)}
                className="rounded-lg border border-[#355C46] bg-[#153A2A] px-3 py-2 text-[10px] font-bold text-[#C3D8CA] transition hover:bg-[#F0F7F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#168D75]"
              >
                ← Voltar à visão preventiva
              </button>
            </div>

            {activeTopic === "vaccination" && (
              <ImportacaoOperacional
                titulo="Importar vacinação"
                orientacao="Use o brinco cadastrado e informe a vacina aplicada, a data e, se registrada, a próxima dose."
                colunas={VACINA_COLUNAS}
                obrigatorias={["brinco", "imunogeno", "data_aplicacao"]}
                endpoint="/api/rebanho"
                action="importar_vacinacao"
                onSuccess={onRefresh}
              />
            )}

            {activeTopic === "vaccination" && (
              <div className="space-y-3 p-4 md:p-5">
                {records?.sanitary_calendar && (
                  <div className="space-y-3 rounded-xl border border-[#355C46] bg-[#183D2C] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[10px] font-black uppercase tracking-[0.14em] text-[#8DE0BF]">Brucelose · calendário oficial versionado</div>
                      <span className="rounded-full bg-[#DFF3E5] px-2 py-1 text-[9px] font-black text-[#17613A]">
                        {records.sanitary_calendar.rule_id} · v{records.sanitary_calendar.rule_version}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-[#C4D8CB]">
                      {records.sanitary_calendar.norm} · Vigência desde {civilDate(records.sanitary_calendar.valid_from)}.
                      A classificação da UF não é presumida pelo sistema.
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="rounded-lg bg-[#153A2A] p-3">
                        <div className="text-[9px] font-black uppercase text-[#A9C5B5]">UF da propriedade</div>
                        <div className="mt-1 text-sm font-bold text-[#F0F7F2]">
                          {records.sanitary_calendar.property_ufs.length
                            ? records.sanitary_calendar.property_ufs.join(", ")
                            : "Não informada"}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#153A2A] p-3">
                        <div className="text-[9px] font-black uppercase text-[#A9C5B5]">Aplicabilidade</div>
                        <div className="mt-1 text-xs font-bold text-[#F0F7F2]">
                          {records.sanitary_calendar.applicability_status === "exempted_risk_a"
                            ? "Exceção nacional · risco A"
                            : records.sanitary_calendar.applicability_status === "campaign_applies"
                              ? "Classificação recebida · conferir regra estadual"
                              : records.sanitary_calendar.applicability_status === "multiple_ufs_require_site_review"
                                ? "Revisão por estabelecimento necessária"
                                : "Classificação oficial da UF pendente"}
                        </div>
                      </div>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {records.sanitary_calendar.campaign_windows.map((window) => (
                        <div key={window.semester} className="rounded-lg border border-[#355C46] bg-[#153A2A] p-3">
                          <div className="text-[10px] font-bold text-[#8DE0BF]">{window.semester} · {window.year}</div>
                          <div className="mt-1 text-[11px] text-[#E1EEE5]">
                            Vacinação: {civilDate(window.vaccination_start)} a {civilDate(window.vaccination_end)}
                          </div>
                          <div className="mt-1 text-[10px] text-[#A9C5B5]">
                            Comprovação federal: {civilDate(window.proof_deadline_iso)}
                          </div>
                        </div>
                      ))}
                    </div>
                    <a href={records.sanitary_calendar.source_url} target="_blank" rel="noopener noreferrer" className="inline-flex text-[10px] font-bold text-[#5BD7B2] underline">
                      Consultar norma e fonte oficial ↗
                    </a>
                  </div>
                )}
                <section className="space-y-3 rounded-xl border border-[#355C46] bg-[#183D2C] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-black uppercase tracking-[0.14em] text-[#8DE0BF]">Calendário vacinal anual de referência · {new Date().getUTCFullYear()}</div>
                      <p className="mt-1 text-[11px] leading-relaxed text-[#C4D8CB]">
                        Guia para bovinos e bubalinos. Não existe um único calendário mensal obrigatório para todas as fazendas: a agenda deve acompanhar idade, data da última dose, reprodução, risco epidemiológico, bula e regra do Serviço Veterinário Estadual.
                      </p>
                    </div>
                    <span className="rounded-full bg-[#DFF3E5] px-2 py-1 text-[9px] font-black text-[#17613A]">Guia orientativo + regra oficial</span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <article className="rounded-lg border border-[#355C46] bg-[#153A2A] p-3">
                      <div className="text-[10px] font-black uppercase text-[#8DE0BF]">Janeiro a junho</div>
                      <div className="mt-1 text-xs font-bold text-[#F0F7F2]">Campanha de brucelose · 1º semestre</div>
                      <p className="mt-1 text-[10px] leading-relaxed text-[#C4D8CB]">Vacinação das fêmeas elegíveis de 3 a 8 meses; comprovação ao SVE até 10 de julho do ano da aplicação.</p>
                    </article>
                    <article className="rounded-lg border border-[#355C46] bg-[#153A2A] p-3">
                      <div className="text-[10px] font-black uppercase text-[#8DE0BF]">Julho a dezembro</div>
                      <div className="mt-1 text-xs font-bold text-[#F0F7F2]">Campanha de brucelose · 2º semestre</div>
                      <p className="mt-1 text-[10px] leading-relaxed text-[#C4D8CB]">Vacinação das fêmeas elegíveis de 3 a 8 meses; comprovação ao SVE até 10 de janeiro do ano seguinte.</p>
                    </article>
                    <article className="rounded-lg border border-[#355C46] bg-[#153A2A] p-3">
                      <div className="text-[10px] font-black uppercase text-[#8DE0BF]">Por idade · maternal</div>
                      <div className="mt-1 text-xs font-bold text-[#F0F7F2]">Série inicial e reforço</div>
                      <p className="mt-1 text-[10px] leading-relaxed text-[#C4D8CB]">Conferir o protocolo de clostridioses, IBR/BVD e leptospirose no maternal (aprox. 3 a 5 meses) e o reforço indicado, frequentemente após 30 dias.</p>
                    </article>
                    <article className="rounded-lg border border-[#355C46] bg-[#153A2A] p-3">
                      <div className="text-[10px] font-black uppercase text-[#8DE0BF]">Por reprodução · pré-parto</div>
                      <div className="mt-1 text-xs font-bold text-[#F0F7F2]">Diarreia neonatal</div>
                      <p className="mt-1 text-[10px] leading-relaxed text-[#C4D8CB]">Quando indicada, planejar doses para 60 e 30 dias antes do parto, conforme protocolo veterinário e bula.</p>
                    </article>
                  </div>
                  <div className="space-y-2">
                    {ANNUAL_VACCINATION_GUIDE.map((item) => (
                      <article key={item.name} className="rounded-lg border border-[#355C46] bg-[#153A2A] p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-bold text-[#F0F7F2]">{item.name}</div>
                          <span className="rounded-full border border-[#47765B] px-2 py-1 text-[9px] font-bold text-[#8DE0BF]">{item.status}</span>
                        </div>
                        <div className="mt-1 text-[10px] font-semibold text-[#BBD2C4]">{item.audience}</div>
                        <p className="mt-2 text-[11px] leading-relaxed text-[#DDECE1]">{item.schedule}</p>
                        <p className="mt-1 text-[10px] leading-relaxed text-[#A9C5B5]">{item.note}</p>
                        <a href={item.href} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex text-[10px] font-bold text-[#5BD7B2] underline">
                          {item.source} ↗
                        </a>
                      </article>
                    ))}
                  </div>
                  <div className="rounded-lg border border-[#806B39] bg-[#3C3520] p-3">
                    <div className="text-[10px] font-black uppercase tracking-[0.12em] text-[#F0C978]">Febre aftosa · não incluir vacinação de rotina</div>
                    <p className="mt-1 text-[10px] leading-relaxed text-[#F2E4BD]">
                      O Brasil é reconhecido como livre de febre aftosa sem vacinação desde maio de 2025. Mantenha vigilância e notifique suspeitas ao Serviço Veterinário Oficial; não agende vacina de rotina contra aftosa.
                    </p>
                    <a href="https://www.gov.br/agricultura/pt-br/assuntos/sanidade-animal-e-vegetal/saude-animal/programas-de-saude-animal/febre-aftosa/combate-febre-aftosa" target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex text-[10px] font-bold text-[#F0C978] underline">
                      Consultar orientação do MAPA ↗
                    </a>
                  </div>
                  <p className="text-[9px] leading-relaxed text-[#91AD9C]">
                    Referências: MAPA (PNCEBT, atualização de 10/12/2026; Portaria SDA/MAPA nº 1.633/2026) e Embrapa Gado de Corte (Calendário de manejos 2025). As vacinas orientativas não são obrigações nacionais uniformes. O médico-veterinário deve validar o protocolo da fazenda, a bula e as exigências estaduais antes de aplicar.
                  </p>
                </section>

                <div className="rounded-xl border border-[#355C46] bg-[#183D2C] p-4">
                  <div className="text-[10px] font-black uppercase tracking-[0.14em] text-[#8DE0BF]">Histórico individual disponível</div>
                  <p className="mt-2 text-xs leading-relaxed text-[#C4D8CB]">
                    A NURA apresenta os registros encontrados por animal. Datas genéricas não identificam, sozinhas, qual imunógeno foi aplicado nem comprovam a elegibilidade para uma campanha.
                  </p>
                </div>
                {scheduledVaccinationDoses.length > 0 && (
                  <section className="space-y-3 rounded-xl border border-[#355C46] bg-[#183D2C] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[10px] font-black uppercase tracking-[0.14em] text-[#8DE0BF]">Próximas doses informadas</div>
                        <p className="mt-1 text-[10px] leading-relaxed text-[#A9C5B5]">Acompanhamento baseado somente nas datas de próxima dose registradas no histórico. Nenhum reforço é calculado automaticamente.</p>
                      </div>
                      <div className="flex gap-2 text-[9px] font-bold">
                        <span className="rounded-full bg-[#DFF3E5] px-2 py-1 text-[#17613A]">{scheduledVaccinationDoses.filter((dose) => dose.dateStatus === "current").length} agendadas</span>
                        <span className="rounded-full bg-[#FFF0D5] px-2 py-1 text-[#80520F]">{scheduledVaccinationDoses.filter((dose) => dose.dateStatus === "past").length} datas passadas</span>
                      </div>
                    </div>
                    <div className="space-y-2">
                      {scheduledVaccinationDoses.slice(0, 12).map((dose) => (
                        <article key={dose.recordKey} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#355C46] bg-[#153A2A] p-3">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[#F0F7F2]">{dose.imunogeno || dose.tipo || dose.descricao || "Vacinação registrada"}</div>
                            <div className="mt-1 text-[10px] text-[#A9C5B5]">Brinco {dose.brinco || "não identificado"}{dose.lote ? ` · Lote ${dose.lote}` : ""}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-bold text-[#DDECE1]">Próxima dose: {civilDate(dose.proxima_dose)}</span>
                            <span className={`rounded-full px-2 py-1 text-[9px] font-bold ${dose.dateStatus === "past" ? "bg-[#FFF0D5] text-[#80520F]" : "bg-[#DFF3E5] text-[#17613A]"}`}>
                              {dose.dateStatus === "past" ? "Data informada passada" : "Data agendada"}
                            </span>
                          </div>
                        </article>
                      ))}
                    </div>
                    {scheduledVaccinationDoses.length > 12 && (
                      <p className="text-[9px] text-[#91AD9C]">Exibindo 12 de {scheduledVaccinationDoses.length} datas registradas.</p>
                    )}
                  </section>
                )}
                {records?.vaccinations?.length ? (
                  <div className="space-y-2">
                    <div className="text-[10px] font-black uppercase tracking-[0.12em] text-[#A9C5B5]">Aplicações registradas em tratamentos</div>
                    {records.vaccinations.map((record, index) => (
                      <IndividualRecord key={`vaccine-${record.animal_id ?? "na"}-${record.data_aplicacao ?? index}-${index}`} title={record.imunogeno || record.tipo || record.descricao || "Vacinação registrada"} identifier={record.brinco} lot={record.lote} date={record.data_aplicacao} description={[
                          record.descricao,
                          record.lote_imunogeno ? "Lote do imunógeno: " + record.lote_imunogeno : null,
                          record.responsavel_tecnico ? "Responsável: " + record.responsavel_tecnico : null,
                          record.proxima_dose ? "Próxima dose: " + (civilDate(record.proxima_dose) ?? record.proxima_dose) : null,
                        ].filter(Boolean).join(" · ")} />
                    ))}
                  </div>
                ) : (
                  <EmptyTopic text="Nenhuma aplicação identificada nos registros de tratamentos consultados. Isso não comprova ausência de vacinação." />
                )}
                {records?.generic_vaccination_dates?.some((record) => !record.imunogeno_identificado) ? (
                  <div className="space-y-2">
                    <div className="text-[10px] font-black uppercase tracking-[0.12em] text-[#A9C5B5]">Datas genéricas cadastradas</div>
                    {records.generic_vaccination_dates.filter((record) => !record.imunogeno_identificado).map((record, index) => (
                      <IndividualRecord key={`generic-vaccine-${record.animal_id}-${index}`} title="Data de vacina sem imunógeno identificado" identifier={record.brinco} lot={record.lote} date={record.data_vacina} description="O cadastro possui uma data, mas ainda não identifica a vacina ou o protocolo aplicado." />
                    ))}
                  </div>
                ) : null}
                {records?.brucellosis_candidates?.length ? (
                  <div className="space-y-2 rounded-xl border border-[#806B39] bg-[#3C3520] p-4">
                    <div>
                      <div className="text-[10px] font-black uppercase tracking-[0.14em] text-[#F0C978]">
                        Triagem etária individual · 3 a 8 meses
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-[#E4D7B5]">
                        Fêmeas com idade calculada a partir do nascimento registrado. A lista não declara atraso nem substitui a conferência da UF, da classificação de risco e do comprovante oficial.
                      </p>
                    </div>
                    {records.brucellosis_candidates.map((candidate, index) => {
                      const statusLabel =
                        candidate.status_registro === "registro_localizado_na_janela"
                          ? "Imunógeno confirmado na janela"
                          : candidate.status_registro === "registro_localizado_imunogeno_nao_confirmado"
                            ? "Imunógeno não confirmado"
                            : candidate.status_registro === "registro_localizado_data_indeterminada"
                              ? "Registro localizado · data indeterminada"
                              : candidate.status_registro === "registro_localizado_fora_da_janela"
                                ? "Registro localizado fora da janela"
                                : "Sem registro localizado no sistema";
                      const statusClass =
                        candidate.status_registro === "registro_localizado_na_janela"
                          ? "bg-[#DFF3E5] text-[#17613A]"
                          : "bg-[#FFF0D5] text-[#80520F]";
                      return (
                        <article key={candidate.animal_id || "candidate-" + index} className="rounded-lg border border-[#79663A] bg-[#4A3E25] p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs font-bold text-[#FFF4D8]">
                              Brinco {candidate.brinco || candidate.animal_id?.slice(0, 8) || "Não identificado"}
                              {candidate.lote ? " · Lote " + candidate.lote : ""}
                            </div>
                            <span className={"rounded-full px-2 py-1 text-[9px] font-black " + statusClass}>
                              {statusLabel}
                            </span>
                          </div>
                          <div className="mt-1 text-[10px] text-[#E4D7B5]">
                            {candidate.idade_meses} meses · Nascimento {civilDate(candidate.data_nascimento)}
                          </div>
                          {candidate.registros_brucelose?.length ? (
                            <div className="mt-2 space-y-1">
                              {candidate.registros_brucelose.map((record, recordIndex) => (
                                <div key={recordIndex} className="text-[10px] leading-relaxed text-[#E4D7B5]">
                                  {record.imunogeno || "Imunógeno identificado"} · Aplicação {civilDate(record.data_aplicacao) || "Data não informada"}
                                  {record.idade_na_aplicacao_meses == null ? "" : " · " + record.idade_na_aplicacao_meses + " meses na aplicação"}
                                </div>
                              ))}
                            </div>
                          ) : null}
                        </article>
                      );
                    })}
                    <p className="text-[10px] leading-relaxed text-[#E4D7B5]">
                      “Sem registro localizado” significa ausência de evidência no histórico consultado, não comprovação de que a vacinação não ocorreu. Confirme o registro no Serviço Veterinário Estadual e com o responsável técnico.
                    </p>
                  </div>
                ) : null}
                {records?.brucellosis_regularization_review?.length ? (
                  <div className="space-y-2 rounded-xl border border-[#806B39] bg-[#3C3520] p-4">
                    <div className="text-[10px] font-black uppercase tracking-[0.14em] text-[#F0C978]">
                      Conferência de histórico · fêmeas acima de 8 meses
                    </div>
                    <p className="text-[11px] leading-relaxed text-[#E4D7B5]">
                      A lista identifica lacunas de registro de B19/RB51 na janela de 3 a 8 meses. Não declara falha vacinal: confira prontuário, atestado e marcação antes de qualquer regularização.
                    </p>
                    {records.brucellosis_regularization_review.map((animal) => (
                      <article key={animal.animal_id || animal.brinco || animal.data_nascimento} className="rounded-lg border border-[#79663A] bg-[#4A3E25] p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-bold text-[#FFF4D8]">
                            Brinco {animal.brinco || animal.animal_id?.slice(0, 8) || "Não identificado"}{animal.lote ? " · Lote " + animal.lote : ""}
                          </div>
                          <span className="rounded-full bg-[#FFF0D5] px-2 py-1 text-[9px] font-black text-[#80520F]">
                            {animal.status_registro === "sem_registro_localizado" ? "Sem registro localizado" : "Imunógeno não confirmado"}
                          </span>
                        </div>
                        <div className="mt-1 text-[10px] text-[#E4D7B5]">
                          {animal.idade_meses} meses · Nascimento {civilDate(animal.data_nascimento)} · Registros consultados: {animal.registros_encontrados}
                        </div>
                        <p className="mt-2 text-[10px] leading-relaxed text-[#E4D7B5]">{animal.acao}</p>
                      </article>
                    ))}
                  </div>
                ) : null}
                {records?.animals?.length ? (
                  <form onSubmit={handleRegisterVaccination} className="space-y-3 rounded-xl border border-[#3D7557] bg-[#1D4935] p-4">
                    <div>
                      <div className="text-[10px] font-black uppercase tracking-[0.14em] text-[#8DE0BF]">Registrar aplicação</div>
                      <p className="mt-1 text-[11px] leading-relaxed text-[#C4D8CB]">Grave a aplicação no histórico do animal. O registro não substitui a validação do protocolo pelo médico-veterinário responsável.</p>
                    </div>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-[#BBD2C4]">Animal</span>
                      <select required value={vaccinationForm.animal_id} onChange={(event) => setVaccinationForm((current) => ({ ...current, animal_id: event.target.value }))} className="w-full rounded-lg border border-[#47765B] bg-[#102F22] px-3 py-2 text-xs text-white">
                        <option value="">Selecione o animal</option>
                        {records.animals.map((animal) => (
                          <option key={animal.animal_id} value={animal.animal_id}>
                            {animal.brinco || animal.animal_id.slice(0, 8)}{animal.lote ? " · Lote " + animal.lote : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="mb-1 block text-[10px] font-bold text-[#BBD2C4]">Vacina / imunógeno</span>
                        <input required maxLength={180} value={vaccinationForm.imunogeno} onChange={(event) => setVaccinationForm((current) => ({ ...current, imunogeno: event.target.value }))} placeholder="Identificação do imunógeno" className="w-full rounded-lg border border-[#47765B] bg-[#102F22] px-3 py-2 text-xs text-white placeholder:text-[#779887]" />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[10px] font-bold text-[#BBD2C4]">Data da aplicação</span>
                        <input type="date" required max={currentDateOnlyInBrazil()} value={vaccinationForm.data_aplicacao} onChange={(event) => setVaccinationForm((current) => ({ ...current, data_aplicacao: event.target.value }))} className="w-full rounded-lg border border-[#47765B] bg-[#102F22] px-3 py-2 text-xs text-white" />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[10px] font-bold text-[#BBD2C4]">Lote do imunógeno</span>
                        <input maxLength={120} value={vaccinationForm.lote_imunogeno} onChange={(event) => setVaccinationForm((current) => ({ ...current, lote_imunogeno: event.target.value }))} placeholder="Lote (opcional)" className="w-full rounded-lg border border-[#47765B] bg-[#102F22] px-3 py-2 text-xs text-white placeholder:text-[#779887]" />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[10px] font-bold text-[#BBD2C4]">Responsável técnico</span>
                        <input maxLength={180} value={vaccinationForm.responsavel_tecnico} onChange={(event) => setVaccinationForm((current) => ({ ...current, responsavel_tecnico: event.target.value }))} placeholder="Profissional responsável" className="w-full rounded-lg border border-[#47765B] bg-[#102F22] px-3 py-2 text-xs text-white placeholder:text-[#779887]" />
                      </label>
                      <label className="block sm:col-span-2">
                        <span className="mb-1 block text-[10px] font-bold text-[#BBD2C4]">Próxima dose (quando indicada)</span>
                        <input type="date" min={vaccinationForm.data_aplicacao || undefined} value={vaccinationForm.proxima_dose} onChange={(event) => setVaccinationForm((current) => ({ ...current, proxima_dose: event.target.value }))} className="w-full rounded-lg border border-[#47765B] bg-[#102F22] px-3 py-2 text-xs text-white" />
                      </label>
                    </div>
                    {vaccinationFeedback && (
                      <p role="status" className={vaccinationFeedback.type === "success" ? "text-[11px] text-[#8DE0BF]" : "text-[11px] text-[#F2B9A9]"}>{vaccinationFeedback.message}</p>
                    )}
                    <button type="submit" disabled={vaccinationSubmitting} className="rounded-lg bg-[#DFF3E5] px-4 py-2 text-xs font-black text-[#17613A] disabled:opacity-60">
                      {vaccinationSubmitting ? "Registrando..." : "Salvar vacinação"}
                    </button>
                  </form>
                ) : (
                  <EmptyTopic text="Cadastre ou importe os animais do rebanho antes de registrar uma aplicação." />
                )}
                <Link href="/pt/dashboard/rebanho#cadastro-animal" className="inline-flex rounded-lg border border-[#3D7557] bg-[#1D4935] px-3 py-2 text-[11px] font-bold text-[#8DE0BF] hover:bg-[#24563D]">
                  Atualizar cadastro do rebanho →
                </Link>
              </div>
            )}

            {activeTopic === "climate" && (
              <div className="space-y-3 p-4 md:p-5">
                <div className="rounded-xl border border-[#355C46] bg-[#183D2C] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[10px] font-black uppercase tracking-[0.14em] text-[#8DE0BF]">Origem meteorológica</div>
                    <span className="rounded-full bg-[#3C3520] px-2 py-1 text-[9px] font-bold text-[#F0C978]">{records?.climate?.data_available ? "Dados recebidos" : "Pendente"}</span>
                  </div>
                  <div className="mt-2 text-sm font-bold text-[#F0F7F2]">{records?.climate?.source_name || (records?.climate?.reason === "weather_contact_identity_not_configured" ? "MET Norway — identificação pública pendente" : "Provedor meteorológico não configurado")}</div>
                  <p className="mt-1 text-xs leading-relaxed text-[#C4D8CB]">
                    {records?.climate?.data_available
                      ? records.climate.location_precision === "approximate_region"
                        ? "Previsão meteorológica regional aproximada para Costa Rica–MS, usando o ponto de referência da sede PecuariaTech. Ela representa a área próxima, não a posição GPS exata de uma fazenda ou de cada piquete."
                        : "Previsão meteorológica obtida para as coordenadas cadastradas da propriedade. O horário e o modelo de previsão acompanham a fonte."
                      : records?.climate?.location_precision === "approximate_region"
                        ? "O ponto regional aproximado foi localizado, mas o provedor ainda não retornou uma previsão validada."
                        : "O painel ainda não recebeu uma previsão local validada. Confira a localização da propriedade e a identificação pública exigida pelo provedor."}
                  </p>
                  {records?.climate?.source_date && (
                    <p className="mt-2 text-[10px] text-[#A9C5B5]">
                      Atualizado pela fonte em {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Campo_Grande" }).format(new Date(records.climate.source_date))}
                    </p>
                  )}
                </div>
                {records?.climate?.reference_location ? (
                  <div className="space-y-2">
                    <div className="text-[10px] font-black uppercase tracking-[0.12em] text-[#F0C978]">Ponto de referência meteorológica — aproximado</div>
                    <div className="rounded-xl border border-[#806B39] bg-[#3C3520] p-3">
                      <div className="text-xs font-bold text-[#F0F7F2]">{records.climate.reference_location.nome}</div>
                      <div className="mt-1 text-[10px] text-[#D7CBA7]">
                        {Number(records.climate.reference_location.latitude).toFixed(4)}, {Number(records.climate.reference_location.longitude).toFixed(4)}
                      </div>
                      <p className="mt-2 text-[10px] leading-relaxed text-[#F0DDAE]">
                        Ponto regional usado porque a pastagem não possui GPS próprio. Substitua-o pelas coordenadas aproximadas da propriedade quando estiverem disponíveis.
                      </p>
                    </div>
                  </div>
                ) : records?.climate?.locations?.length ? (
                  <div className="space-y-2">
                    <div className="text-[10px] font-black uppercase tracking-[0.12em] text-[#A9C5B5]">Localizações cadastradas em Pastagem</div>
                    {records.climate.locations.map((location, index) => (
                      <div key={`climate-location-${index}`} className="rounded-xl border border-[#355C46] bg-[#183D2C] p-3">
                        <div className="text-xs font-bold text-[#F0F7F2]">{location.nome || "Pastagem"}</div>
                        <div className="mt-1 text-[10px] text-[#A9C5B5]">{Number(location.latitude).toFixed(5)}, {Number(location.longitude).toFixed(5)}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyTopic text="Cadastre o município e a UF da propriedade ou das pastagens para habilitar uma referência climática regional; coordenadas próprias oferecem maior precisão." />
                )}
                {records?.climate?.current_weather && (
                  <div className="rounded-xl border border-[#3D7557] bg-[#1D4935] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[10px] font-black uppercase tracking-[0.14em] text-[#8DE0BF]">
                        {records.climate.location_precision === "approximate_region" ? "Previsão da região de referência" : "Previsão mais próxima da propriedade"}
                      </div>
                      <span className="text-[9px] text-[#A9C5B5]">{records.climate.current_weather.time || "Horário não informado"}</span>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                      <div><div className="text-[9px] text-[#A9C5B5]">Temperatura</div><div className="text-xl font-black text-[#F0F7F2]">{records.climate.current_weather.temperature_2m == null ? "—" : `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(records.climate.current_weather.temperature_2m)} °C`}</div></div>
                      <div><div className="text-[9px] text-[#A9C5B5]">Umidade relativa</div><div className="text-xl font-black text-[#F0F7F2]">{records.climate.current_weather.relative_humidity_2m == null ? "—" : `${records.climate.current_weather.relative_humidity_2m}%`}</div></div>
                      <div><div className="text-[9px] text-[#A9C5B5]">Sensação térmica</div><div className="text-xl font-black text-[#F0F7F2]">{records.climate.current_weather.apparent_temperature == null ? "—" : `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(records.climate.current_weather.apparent_temperature)} °C`}</div></div>
                      <div><div className="text-[9px] text-[#A9C5B5]">{records.climate.current_weather.dew_point_source === "estimated_from_temperature_humidity" ? "Ponto de orvalho (estimado)" : "Ponto de orvalho"}</div><div className="text-sm font-bold text-[#DDECE1]">{records.climate.current_weather.dew_point_temperature == null ? "—" : `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(records.climate.current_weather.dew_point_temperature)} °C`}</div></div>
                      <div><div className="text-[9px] text-[#A9C5B5]">THI (Embrapa)</div><div className="text-xl font-black text-[#F0F7F2]">{records.climate.current_weather.temperature_humidity_index == null ? "—" : new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(records.climate.current_weather.temperature_humidity_index)}</div></div>
                      <div><div className="text-[9px] text-[#A9C5B5]">Precipitação</div><div className="text-sm font-bold text-[#DDECE1]">{records.climate.current_weather.precipitation == null ? "—" : `${records.climate.current_weather.precipitation} mm`}</div></div>
                      <div><div className="text-[9px] text-[#A9C5B5]">Vento</div><div className="text-sm font-bold text-[#DDECE1]">{records.climate.current_weather.wind_speed_10m == null ? "—" : `${records.climate.current_weather.wind_speed_10m} km/h`}</div></div>
                    </div>
                    <p className="mt-3 text-[9px] text-[#A9C5B5]">
                      {records.climate.location_precision === "approximate_region"
                        ? "Previsão do modelo para um ponto regional aproximado da sede PecuariaTech; representa a área próxima e não a posição GPS exata da propriedade, de cada piquete ou animal. "
                        : "Previsão do modelo para a coordenada-base cadastrada; não é uma medição direta em cada piquete ou animal. "}
                      O THI combina temperatura do ar e ponto de orvalho pela fórmula da Embrapa. Quando o provedor não informa o ponto de orvalho, ele é estimado matematicamente com temperatura e umidade e identificado acima. O THI não determina, isoladamente, estresse térmico.
                    </p>
                  </div>
                )}
                {records?.climate?.daily_forecast?.length ? (
                  <div className="rounded-xl border border-[#355C46] bg-[#183D2C] p-4">
                    <div className="text-[10px] font-black uppercase tracking-[0.14em] text-[#8DE0BF]">Previsão dos próximos dias</div>
                    <div className="mt-3 grid gap-2 sm:grid-cols-3">
                      {records.climate.daily_forecast.map((day) => (
                        <div key={day.date} className="rounded-lg bg-[#153A2A] p-3">
                          <div className="text-[10px] font-bold text-[#F0F7F2]">{civilDate(day.date)}</div>
                          <div className="mt-1 text-xs text-[#C4D8CB]">Máx. {day.temperature_max ?? "—"}° · Mín. {day.temperature_min ?? "—"}°</div>
                          <div className="mt-1 text-[10px] text-[#8FC8E5]">Chuva: {day.precipitation_mm ?? "—"} mm</div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
                {records?.climate?.source_url && (
                  <div className="space-y-1">
                    <a href={records.climate.source_url} target="_blank" rel="noopener noreferrer" className="block text-[11px] font-bold text-[#5BD7B2] underline">
                      {records.climate.attribution_text || "Dados meteorológicos por MET Norway"} →
                    </a>
                    {records.climate.license_url && (
                      <a href={records.climate.license_url} target="_blank" rel="noopener noreferrer" className="block text-[10px] text-[#A9C5B5] underline">
                        Licença Creative Commons CC BY 4.0
                      </a>
                    )}
                    {records.climate.forecast_model && (
                      <p className="text-[9px] text-[#A9C5B5]">Modelo: {records.climate.forecast_model}</p>
                    )}
                  </div>
                )}
                <Link href="/pt/dashboard/pastagem" className="inline-flex rounded-lg border border-[#3D7557] bg-[#1D4935] px-3 py-2 text-[11px] font-bold text-[#8DE0BF] hover:bg-[#24563D]">
                  Configurar localização em Pastagem →
                </Link>
              </div>
            )}


            {activeTopic === "radar" && (
              <div className="space-y-3 p-4 md:p-5">
                <div className="rounded-xl border border-[#355C46] bg-[#183D2C] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[10px] font-black uppercase tracking-[0.14em] text-[#8DE0BF]">Vigilância zoossanitária regional</div>
                    <span className={`rounded-full px-2 py-1 text-[9px] font-bold ${
                      records?.regional_health_radar?.status === "available"
                        ? "bg-[#DFF3E5] text-[#17613A]"
                        : records?.regional_health_radar?.status === "partial"
                          ? "bg-[#3C3520] text-[#F0C978]"
                          : "bg-[#3B3030] text-[#F2B9A9]"
                    }`}>
                      {records?.regional_health_radar?.status === "available"
                        ? "Consulta concluída"
                        : records?.regional_health_radar?.status === "partial"
                          ? "Consulta parcial"
                          : "Fonte indisponível"}
                    </span>
                  </div>
                  <div className="mt-2 text-sm font-bold text-[#F0F7F2]">
                    {records?.regional_health_radar?.source_name || "MAPA — Painel Saúde Animal"}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#C4D8CB]">
                    Localidades usadas na consulta: {records?.regional_health_radar?.property_municipalities?.length
                      ? records.regional_health_radar.property_municipalities.join(", ")
                      : "município não cadastrado"} · UFs: {records?.regional_health_radar?.property_ufs?.length
                        ? records.regional_health_radar.property_ufs.join(", ")
                        : "não informadas"}.
                  </p>
                  {records?.regional_health_radar?.retrieved_at && (
                    <p className="mt-2 text-[10px] text-[#A9C5B5]">
                      Consulta realizada em {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Campo_Grande" }).format(new Date(records.regional_health_radar.retrieved_at))}
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-[#355C46] bg-[#183D2C] p-4">
                  <div className="text-[10px] font-black uppercase tracking-[0.14em] text-[#8DE0BF]">Indicador epidemiológico oficial</div>
                  <p className="mt-2 text-xs leading-relaxed text-[#C4D8CB]">
                    O painel do MAPA publica quantitativos de focos e casos confirmados, com atualização semestral. A interface consultada não documenta uma API pública direta; por isso os quantitativos oficiais são consultados no próprio painel, sem extrair endpoints internos.
                  </p>
                  <p className="mt-2 text-[10px] text-[#A9C5B5]">
                    API direta documentada: {records?.regional_health_radar?.dashboard_direct_api_available ? "disponível" : "não identificada"} · Atualização do painel: {records?.regional_health_radar?.dashboard_update_cadence || "semestral"}.
                  </p>
                </div>

                {records?.regional_health_radar?.items?.length ? (
                  <div className="space-y-2">
                    <div>
                      <div className="text-[10px] font-black uppercase tracking-[0.12em] text-[#A9C5B5]">
                        Publicações oficiais localizadas ({records.regional_health_radar.items.length})
                      </div>
                      <p className="mt-1 text-[9px] leading-relaxed text-[#789F8A]">
                        Classificação editorial automática pelo título e resumo; não representa confirmação epidemiológica.
                      </p>
                    </div>
                    {records.regional_health_radar.items.map((item) => (
                      <article key={item.url} className="rounded-xl border border-[#355C46] bg-[#183D2C] p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[9px] font-bold text-[#8DE0BF]">{item.domain}</span>
                            <span className="rounded-full border border-[#3D7557] px-2 py-0.5 text-[8px] font-semibold text-[#C4D8CB]">
                              {radarPublicationCategory(item)}
                            </span>
                          </div>
                          <span className="text-[9px] text-[#A9C5B5]">{item.published_at || "Data não informada pela busca"}</span>
                        </div>
                        <a href={item.url} target="_blank" rel="noopener noreferrer" className="mt-1 block text-xs font-bold leading-relaxed text-[#F0F7F2] underline decoration-[#5BD7B2] underline-offset-2">
                          {item.title}
                        </a>
                        {item.summary && <p className="mt-2 text-[11px] leading-relaxed text-[#C4D8CB]">{item.summary}</p>}
                        <p className="mt-2 text-[9px] font-semibold text-[#F0C978]">Publicação oficial para conferência — não representa confirmação de foco.</p>
                      </article>
                    ))}
                  </div>
                ) : (
                  <EmptyTopic text={
                    records?.regional_health_radar?.data_status === "no_publications_found_in_search"
                      ? "A consulta foi concluída, mas não localizou publicações oficiais correspondentes aos termos e localidades pesquisados. Isso não comprova ausência de doença ou de focos."
                      : records?.regional_health_radar?.reason === "property_uf_missing"
                        ? "Cadastre a UF e o município na Pastagem para regionalizar a busca zoossanitária."
                        : "A busca de publicações oficiais não está disponível neste retorno. O restante da análise NURA continua independente deste radar."
                  } />
                )}

                <div className="rounded-xl border border-[#806B39] bg-[#3C3520] p-3">
                  <p className="text-[10px] leading-relaxed text-[#F0DDAE]">
                    {records?.regional_health_radar?.confirmation_note || "Publicação oficial não equivale a foco confirmado. A ausência de resultado de busca não comprova ausência de ocorrência."}
                  </p>
                  <p className="mt-2 text-[9px] leading-relaxed text-[#D7CBA7]">
                    {records?.regional_health_radar?.methodology || "Consulta de publicações em domínios oficiais. Dados epidemiológicos devem ser confirmados junto ao Serviço Veterinário Oficial."}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <a href={records?.regional_health_radar?.source_url || "https://mapa-indicadores.agricultura.gov.br/publico/extensions/Saude_animal/Saude_animal.html"} target="_blank" rel="noopener noreferrer" className="inline-flex rounded-lg border border-[#3D7557] bg-[#1D4935] px-3 py-2 text-[11px] font-bold text-[#8DE0BF] hover:bg-[#24563D]">
                    Abrir painel de focos e casos do MAPA →
                  </a>
                  <a href={records?.regional_health_radar?.information_system_url || "https://www.gov.br/agricultura/pt-br/assuntos/defesa-agropecuaria/animal/planejamento-saude-animal/sistema-de-informacao-em-saude-animal/sistema-informacao-saude-animal"} target="_blank" rel="noopener noreferrer" className="inline-flex rounded-lg border border-[#3D7557] bg-[#1D4935] px-3 py-2 text-[11px] font-bold text-[#8DE0BF] hover:bg-[#24563D]">
                    Consultar sistema oficial e-SISBRAVET →
                  </a>
                </div>
              </div>
            )}

            {activeTopic === "management" && (
              <div className="space-y-3 p-4 md:p-5">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-[#355C46] bg-[#183D2C] p-3">
                    <div className="text-[9px] font-black uppercase tracking-[0.12em] text-[#A9C5B5]">Com piquete informado</div>
                    <div className="mt-2 text-2xl font-black text-[#8AE0B7]">{records?.management?.animals_with_paddock_label_total ?? records?.management?.animals_with_paddock_label?.length ?? 0}</div>
                  </div>
                  <div className="rounded-xl border border-[#355C46] bg-[#183D2C] p-3">
                    <div className="text-[9px] font-black uppercase tracking-[0.12em] text-[#A9C5B5]">Nome confere (texto)</div>
                    <div className="mt-2 text-2xl font-black text-[#8AE0B7]">{records?.management?.animals_with_exact_paddock_name_match ?? 0}</div>
                  </div>
                  <div className="rounded-xl border border-[#806B39] bg-[#3C3520] p-3">
                    <div className="text-[9px] font-black uppercase tracking-[0.12em] text-[#D7CBA7]">Sem piquete informado</div>
                    <div className="mt-2 text-2xl font-black text-[#F0C978]">{records?.management?.animals_without_paddock_label_total ?? records?.management?.animals_without_paddock_label?.length ?? 0}</div>
                  </div>
                </div>
                {records?.management?.animals_with_paddock_label?.length ? (
                  <div className="space-y-2">
                    <div className="text-[10px] font-black uppercase tracking-[0.12em] text-[#A9C5B5]">Conferência animal × piquete</div>
                    {records.management.animals_with_paddock_label.map((animal) => (
                      <div key={animal.animal_id} className="rounded-xl border border-[#355C46] bg-[#183D2C] p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-bold text-[#F0F7F2]">Brinco {animal.brinco || "não identificado"} {animal.lote ? `· Lote ${animal.lote}` : ""}</div>
                          <span className="rounded-full bg-[#FFF0D5] px-2 py-1 text-[9px] font-bold text-[#A86A10]">
                            {animal.correspondencia_exata_por_nome ? "Só nome confere" : "Vínculo pendente"}
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-[#BBD2C4]">Piquete informado: {animal.piquete_informado}</div>
                        {animal.correspondencia_exata_por_nome && <div className="mt-1 text-[10px] text-[#D7CBA7]">Referência textual: {animal.nome_correspondente_no_cadastro} · Área cadastrada: {animal.area_ha ?? "—"} ha · Capacidade cadastrada: {animal.capacidade_ua ?? "—"} UA. Não comprova vínculo nem calcula lotação.</div>}
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyTopic text="Não há animais com piquete atual informado na consulta. Confira os vínculos no Rebanho e em Pastagem." />
                )}
                {records?.management?.animals_without_paddock_label?.length ? (
                  <div className="rounded-xl border border-[#806B39] bg-[#3C3520] p-3">
                    <div className="text-[10px] font-black uppercase tracking-[0.12em] text-[#F0C978]">Animais sem piquete atual informado</div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {records.management.animals_without_paddock_label.slice(0, 12).map((animal) => (
                        <span key={animal.animal_id} className="rounded-lg bg-[#514527] px-2 py-1 text-[10px] text-[#F2E4BD]">
                          {animal.brinco || "Sem brinco"}{animal.lote ? ` · ${animal.lote}` : ""}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}
                {records?.management?.paddocks?.length ? (
                  <div className="rounded-xl border border-[#355C46] bg-[#183D2C] p-3">
                    <div className="text-[10px] font-black uppercase tracking-[0.12em] text-[#A9C5B5]">Piquetes cadastrados</div>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      {records.management.paddocks.slice(0, 8).map((paddock) => (
                        <div key={paddock.id} className="rounded-lg bg-[#153A2A] p-2">
                          <div className="text-xs font-bold text-[#F0F7F2]">{paddock.nome}</div>
                          <div className="mt-1 text-[10px] text-[#A9C5B5]">Área {paddock.area_ha ?? "—"} ha · Capacidade {paddock.capacidade_ua ?? "—"} UA · {paddock.status || "Status não informado"}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
                {records?.management?.relationship_note && <p className="text-[10px] leading-relaxed text-[#91AD9C]">{records.management.relationship_note}</p>}
                <div className="flex flex-wrap gap-2">
                  <Link href="/pt/dashboard/rebanho#cadastro-animal" className="rounded-lg border border-[#3D7557] bg-[#1D4935] px-3 py-2 text-[11px] font-bold text-[#8DE0BF]">Conferir animais →</Link>
                  <Link href="/pt/dashboard/pastagem" className="rounded-lg border border-[#3D7557] bg-[#1D4935] px-3 py-2 text-[11px] font-bold text-[#8DE0BF]">Abrir Pastagem →</Link>
                </div>
              </div>
            )}

            {activeTopic === "health" && (
              <ImportacaoOperacional
                titulo="Importar ocorrências sanitárias"
                orientacao="Use o brinco cadastrado e registre a data de exame, vermifugação, tratamento ou mortalidade."
                colunas={SANIDADE_COLUNAS}
                obrigatorias={SANIDADE_COLUNAS}
                endpoint="/api/rebanho"
                action="importar_sanidade"
                onSuccess={onRefresh}
              />
            )}

            {activeTopic === "health" ? (
              <div className="space-y-3 p-4 md:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#355C46] bg-[#183D2C] p-3">
                  <div>
                    <div className="text-[10px] font-black uppercase tracking-[0.12em] text-[#8DE0BF]">Planejamento preventivo</div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#C4D8CB]">Consulte o calendário anual de vacinas, as faixas etárias e as regras oficiais antes de programar aplicações.</p>
                  </div>
                  <button type="button" onClick={() => selectTopic("vaccination")} className="shrink-0 rounded-lg bg-[#DFF3E5] px-3 py-2 text-[10px] font-black text-[#17613A]">
                    Abrir calendário vacinal →
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-[#355C46] bg-[#183D2C] p-3">
                    <div className="text-[9px] font-black uppercase tracking-[0.12em] text-[#A9C5B5]">
                      Tratamentos consultados
                    </div>
                    <div className="mt-2 text-2xl font-black text-[#8AE0B7]">
                      {typeof nuraPreventiva?.evidence?.treatment_records === "number"
                        ? nuraPreventiva.evidence.treatment_records
                        : "—"}
                    </div>
                    <div className="mt-1 text-[10px] text-[#9AB7A7]">
                      {nuraPreventiva?.evidence?.treatment_records == null
                        ? "Fonte indisponível"
                        : "Registros vinculados"}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#355C46] bg-[#183D2C] p-3">
                    <div className="text-[9px] font-black uppercase tracking-[0.12em] text-[#A9C5B5]">
                      Eventos sanitários
                    </div>
                    <div className="mt-2 text-2xl font-black text-[#8AE0B7]">
                      {typeof nuraPreventiva?.evidence?.sanitary_event_records === "number"
                        ? nuraPreventiva.evidence.sanitary_event_records
                        : "—"}
                    </div>
                    <div className="mt-1 text-[10px] text-[#9AB7A7]">
                      {nuraPreventiva?.evidence?.sanitary_event_records == null
                        ? "Fonte indisponível"
                        : "Registros vinculados"}
                    </div>
                  </div>
                </div>
                {typeof diagnostico?.sanidade === "number" && Number.isFinite(diagnostico.sanidade) && (
                  <div className="rounded-xl border border-[#3D7557] bg-[#1D4935] p-3">
                    <div className="text-[9px] font-black uppercase tracking-[0.12em] text-[#57CDA8]">
                      Indicador sanitário retornado pela fonte
                    </div>
                    <div className="mt-1 text-xl font-black text-[#DDECE1]">
                      {new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(diagnostico.sanidade)}
                    </div>
                    <div className="mt-1 text-[10px] text-[#A9C5B5]">
                      Valor exibido sem presumir escala ou classificação clínica.
                    </div>
                  </div>
                )}
                <section className="space-y-3 rounded-xl border border-[#355C46] bg-[#183D2C] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-black uppercase tracking-[0.14em] text-[#8DE0BF]">Consulta individual de sanidade</div>
                      <p className="mt-1 text-[10px] leading-relaxed text-[#A9C5B5]">Selecione um animal para encontrar o histórico e a situação sanitária em um único painel.</p>
                    </div>
                    <span className="rounded-full bg-[#DFF3E5] px-2 py-1 text-[9px] font-black text-[#17613A]">{individualSanitaryRows.length} animais cadastrados</span>
                  </div>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-bold text-[#BBD2C4]">Animal</span>
                    <select value={selectedSanitaryAnimalId} onChange={(event) => setSelectedSanitaryAnimalId(event.target.value)} className="w-full rounded-lg border border-[#47765B] bg-[#102F22] px-3 py-3 text-sm font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5BD7B2]">
                      <option value="">Selecione o animal pelo brinco ou lote</option>
                      {individualSanitaryRows.map((row) => (
                        <option key={row.animal.animal_id} value={row.animal.animal_id}>
                          {row.animal.brinco ? `Brinco ${row.animal.brinco}` : `Animal ${row.animal.animal_id.slice(0, 8)}`}{row.animal.lote ? ` · Lote ${row.animal.lote}` : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  {!selectedSanitaryAnimalId ? (
                    <div className="rounded-lg border border-dashed border-[#47765B] bg-[#153A2A] p-4 text-center">
                      <div className="text-sm font-bold text-[#F0F7F2]">Escolha um animal</div>
                      <p className="mt-1 text-[10px] leading-relaxed text-[#A9C5B5]">O histórico, as vacinações, as ocorrências e a triagem individual aparecerão aqui.</p>
                    </div>
                  ) : selectedSanitaryRow ? (
                    (() => {
                      const row = selectedSanitaryRow;
                      const recordCount = row.vaccinations.length + row.treatments.length + row.genericVaccinationDates.length + row.sanitaryEvents.length;
                      const hasIndividualReview = Boolean(row.brucellosisCandidate || row.brucellosisReview);
                      return (
                        <div className="space-y-3 rounded-lg border border-[#355C46] bg-[#153A2A] p-3">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="text-sm font-black text-[#F0F7F2]">{row.animal.brinco ? `Brinco ${row.animal.brinco}` : `Animal ${row.animal.animal_id.slice(0, 8)}`}</div>
                              <div className="mt-1 text-[10px] text-[#A9C5B5]">Lote {row.animal.lote || "não informado"} · {row.animal.sexo || "Sexo não informado"} · Nascimento {civilDate(row.animal.data_nascimento) || "não informado"}</div>
                            </div>
                            <span className="rounded-full bg-[#204B37] px-2 py-1 text-[9px] font-bold text-[#BDEAD0]">{recordCount} registros encontrados</span>
                          </div>
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            <div className="rounded-lg bg-[#204B37] p-2"><div className="text-lg font-black text-[#F0F7F2]">{row.vaccinations.length}</div><div className="text-[9px] text-[#BBD2C4]">Vacinações</div></div>
                            <div className="rounded-lg bg-[#204B37] p-2"><div className="text-lg font-black text-[#F0F7F2]">{row.treatments.length}</div><div className="text-[9px] text-[#BBD2C4]">Tratamentos</div></div>
                            <div className="rounded-lg bg-[#204B37] p-2"><div className="text-lg font-black text-[#F0F7F2]">{row.sanitaryEvents.length}</div><div className="text-[9px] text-[#BBD2C4]">Ocorrências</div></div>
                            <div className="rounded-lg bg-[#204B37] p-2"><div className="text-lg font-black text-[#F0F7F2]">{hasIndividualReview ? "Sim" : "—"}</div><div className="text-[9px] text-[#BBD2C4]">Triagem PNCEBT</div></div>
                          </div>
                          {hasIndividualReview && (
                            <section className="space-y-2 rounded-lg border border-[#806B39] bg-[#3C3520] p-3">
                              <div className="text-[9px] font-black uppercase tracking-[0.12em] text-[#F0C978]">Acompanhamento individual PNCEBT</div>
                              {row.brucellosisCandidate && (
                                <div>
                                  <div className="text-[11px] font-bold text-[#FFF4D8]">{row.brucellosisCandidate.status_registro === "registro_localizado_na_janela" ? "Registro localizado na janela" : row.brucellosisCandidate.status_registro === "registro_localizado_data_indeterminada" ? "Registro localizado · data indeterminada" : row.brucellosisCandidate.status_registro === "registro_localizado_fora_da_janela" ? "Registro localizado fora da janela" : row.brucellosisCandidate.status_registro === "registro_localizado_imunogeno_nao_confirmado" ? "Imunógeno não confirmado" : "Sem registro localizado no histórico consultado"}</div>
                                  <p className="mt-1 text-[10px] leading-relaxed text-[#E4D7B5]">{row.brucellosisCandidate.idade_meses} meses · Nascimento {civilDate(row.brucellosisCandidate.data_nascimento) || "não informado"}. Triagem de registro; não comprova ausência de vacinação nem declara atraso.</p>
                                  {row.brucellosisCandidate.registros_brucelose.map((vaccine, index) => <p key={index} className="mt-1 text-[10px] text-[#E4D7B5]">{vaccine.imunogeno || "Imunógeno não informado"} · Aplicação {civilDate(vaccine.data_aplicacao) || "data não informada"}{vaccine.lote_imunogeno ? ` · Lote ${vaccine.lote_imunogeno}` : ""}</p>)}
                                </div>
                              )}
                              {row.brucellosisReview && (
                                <div>
                                  <div className="text-[11px] font-bold text-[#FFF4D8]">{row.brucellosisReview.status_registro === "sem_registro_localizado" ? "Sem registro localizado" : "Imunógeno não confirmado"}</div>
                                  <p className="mt-1 text-[10px] leading-relaxed text-[#E4D7B5]">{row.brucellosisReview.acao}</p>
                                </div>
                              )}
                            </section>
                          )}
                          <section className="space-y-2">
                            <div className="text-[9px] font-black uppercase tracking-[0.12em] text-[#8DE0BF]">Histórico do animal</div>
                            {row.vaccinations.map((record, index) => <IndividualRecord key={`vaccine-${row.animal.animal_id}-${index}`} title={record.imunogeno || record.tipo || "Vacinação registrada"} identifier={row.animal.brinco} lot={row.animal.lote} date={record.data_aplicacao} description={[record.descricao, record.lote_imunogeno ? "Lote do imunógeno: " + record.lote_imunogeno : null, record.responsavel_tecnico ? "Responsável: " + record.responsavel_tecnico : null, record.proxima_dose ? "Próxima dose: " + (civilDate(record.proxima_dose) ?? record.proxima_dose) : null].filter(Boolean).join(" · ")} />)}
                            {row.treatments.map((record, index) => <IndividualRecord key={`treatment-${row.animal.animal_id}-${index}`} title={record.tipo || "Tratamento"} identifier={row.animal.brinco} lot={row.animal.lote} date={record.data_aplicacao} description={record.descricao} immunogen={record.imunogeno} immunogenBatch={record.lote_imunogeno} technicalResponsible={record.responsavel_tecnico} nextDose={record.proxima_dose} />)}
                            {row.genericVaccinationDates.map((record, index) => <IndividualRecord key={`generic-vaccine-${row.animal.animal_id}-${index}`} title="Data de vacina sem imunógeno identificado" identifier={row.animal.brinco} lot={row.animal.lote} date={record.data_vacina} description="A data existe no cadastro, mas não identifica qual imunógeno foi aplicado." />)}
                            {row.sanitaryEvents.map((record, index) => <IndividualRecord key={`event-${row.animal.animal_id}-${index}`} title={record.tipo || "Evento sanitário"} identifier={row.animal.brinco} lot={row.animal.lote} date={record.data_evento} description={record.descricao} />)}
                            {recordCount === 0 && <EmptyTopic text="Nenhum tratamento, vacinação ou evento individual foi retornado para este animal." />}
                          </section>
                        </div>
                      );
                    })()
                  ) : (
                    <EmptyTopic text="O animal selecionado não está presente no retorno atual da consulta." />
                  )}
                </section>
                {(records?.treatments?.some((record) => !record.animal_id) || records?.sanitary_events?.some((record) => !record.animal_id)) && (
                  <section className="space-y-2 rounded-xl border border-[#806B39] bg-[#3C3520] p-3">
                    <div className="text-[9px] font-black uppercase tracking-[0.12em] text-[#F0C978]">Registros sem vínculo individual</div>
                    <p className="text-[10px] leading-relaxed text-[#E4D7B5]">Estes registros não possuem animal_id na resposta e, por isso, não foram atribuídos a nenhum animal.</p>
                    {(records?.treatments ?? []).filter((record) => !record.animal_id).map((record, index) => <IndividualRecord key={`unlinked-treatment-${index}`} title={record.tipo || "Tratamento"} identifier={record.brinco} lot={record.lote} date={record.data_aplicacao} description={record.descricao} />)}
                    {(records?.sanitary_events ?? []).filter((record) => !record.animal_id).map((record, index) => <IndividualRecord key={`unlinked-event-${index}`} title={record.tipo || "Evento sanitário"} identifier={record.brinco} lot={record.lote} date={record.data_evento} description={record.descricao} />)}
                  </section>
                )}
                                {records?.animals?.length ? (
                  <form onSubmit={handleRegisterHealthRecord} className="space-y-3 rounded-xl border border-[#3D7557] bg-[#1D4935] p-4">
                    <div>
                      <div className="text-[10px] font-black uppercase tracking-[0.14em] text-[#8DE0BF]">Atualizar histórico sanitário</div>
                      <p className="mt-1 text-[11px] leading-relaxed text-[#C4D8CB]">Registre tratamentos e ocorrências vinculados a um animal. A NURA organiza os dados e não substitui avaliação veterinária.</p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="mb-1 block text-[10px] font-bold text-[#BBD2C4]">Tipo de registro</span>
                        <select
                          value={healthForm.action}
                          onChange={(event) => {
                            const action = event.target.value as
                              | "registrar_tratamento"
                              | "registrar_evento_sanitario";
                            setHealthForm((current) => ({ ...current, action, tipo: "" }));
                          }}
                          className="w-full rounded-lg border border-[#47765B] bg-[#102F22] px-3 py-2 text-xs text-white"
                        >
                          <option value="registrar_tratamento">Tratamento / aplicação</option>
                          <option value="registrar_evento_sanitario">Ocorrência sanitária</option>
                        </select>
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[10px] font-bold text-[#BBD2C4]">Animal</span>
                        <select required value={healthForm.animal_id} onChange={(event) => setHealthForm((current) => ({ ...current, animal_id: event.target.value }))} className="w-full rounded-lg border border-[#47765B] bg-[#102F22] px-3 py-2 text-xs text-white">
                          <option value="">Selecione o animal</option>
                          {records.animals.map((animal) => (
                            <option key={animal.animal_id} value={animal.animal_id}>
                              {animal.brinco || animal.animal_id.slice(0, 8)}{animal.lote ? " · Lote " + animal.lote : ""}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[10px] font-bold text-[#BBD2C4]">Tipo</span>
                        <select
                          required
                          value={healthForm.tipo}
                          onChange={(event) => setHealthForm((current) => ({ ...current, tipo: event.target.value }))}
                          className="w-full rounded-lg border border-[#47765B] bg-[#102F22] px-3 py-2 text-xs text-white"
                        >
                          <option value="">Selecione o tipo</option>
                          {healthForm.action === "registrar_evento_sanitario" ? (
                            <>
                              <option value="vermifugacao">Vermifugação</option>
                              <option value="exame">Exame</option>
                              <option value="tratamento">Tratamento</option>
                              <option value="mortalidade">Mortalidade</option>
                            </>
                          ) : (
                            <>
                              <option value="medicamento">Medicamento / tratamento medicamentoso</option>
                              <option value="manejo">Manejo</option>
                            </>
                          )}
                        </select>
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[10px] font-bold text-[#BBD2C4]">Data</span>
                        <input type="date" required max={currentDateOnlyInBrazil()} value={healthForm.data_registro} onChange={(event) => setHealthForm((current) => ({ ...current, data_registro: event.target.value }))} className="w-full rounded-lg border border-[#47765B] bg-[#102F22] px-3 py-2 text-xs text-white" />
                      </label>
                    </div>
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-bold text-[#BBD2C4]">Descrição</span>
                      <textarea required maxLength={500} rows={2} value={healthForm.descricao} onChange={(event) => setHealthForm((current) => ({ ...current, descricao: event.target.value }))} placeholder="Descreva o que foi realizado ou observado" className="w-full rounded-lg border border-[#47765B] bg-[#102F22] px-3 py-2 text-xs text-white placeholder:text-[#779887]" />
                    </label>
                    {healthFeedback && (
                      <p role="status" className={healthFeedback.type === "success" ? "text-[11px] text-[#8DE0BF]" : "text-[11px] text-[#F2B9A9]"}>{healthFeedback.message}</p>
                    )}
                    <button type="submit" disabled={healthSubmitting} className="rounded-lg bg-[#DFF3E5] px-4 py-2 text-xs font-black text-[#17613A] disabled:opacity-60">
                      {healthSubmitting ? "Salvando..." : "Salvar registro sanitário"}
                    </button>
                  </form>
                ) : (
                  <EmptyTopic text="Cadastre ou importe os animais antes de registrar tratamentos ou ocorrências." />
                )}
{selectedAlerts.length > 0 ? (
                  <div className="divide-y divide-[#31523F] rounded-xl border border-[#31523F] bg-[#153A2A]">
                    {selectedAlerts.map((alert) => {
                      const expanded = expandedAlert === alert.id;
                      return (
                        <article key={alert.id} className="px-4 py-4">
                          <button
                            type="button"
                            aria-expanded={expanded}
                            onClick={() => setExpandedAlert(expanded ? null : alert.id)}
                            className="flex w-full items-center justify-between gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#168D75]"
                          >
                            <span className="text-sm font-bold text-[#F0F7F2]">{alert.title}</span>
                            <span className="text-[10px] font-bold text-[#5BD7B2]">{expanded ? "Recolher" : "Ver dados"}</span>
                          </button>
                          {expanded && (
                            <div className="mt-3 space-y-2 text-xs leading-relaxed text-[#C4D8CB]">
                              <p>{alert.message}</p>
                              {alert.action && <p className="font-semibold">Próxima ação: {alert.action}</p>}
                              {alert.source_name && <p>Fonte: {alert.source_name}</p>}
                              {alert.source_date && <p>Referência: {civilDate(alert.source_date)}</p>}
                              {alert.rule_id && <p>Regra: {alert.rule_id} · versão {alert.rule_version || "não informada"}</p>}
                              {alert.rule_valid_from && <p>Vigência: {civilDate(alert.rule_valid_from)}{alert.rule_valid_until ? " até " + civilDate(alert.rule_valid_until) : " · vigente sem data final cadastrada"}</p>}
                              {alert.property_uf && <p>UF aplicada: {alert.property_uf} · {alert.rule_applicability_status || "aplicabilidade pendente"}</p>}
                              {alert.source_url && <a href={alert.source_url} target="_blank" rel="noopener noreferrer" className="font-bold text-[#5BD7B2] underline">Consultar fonte ↗</a>}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <EmptyTopic text="Não há alertas gerais adicionais de sanidade neste retorno do motor." />
                )}
              </div>
            ) : activeTopic === "gmd" ? (
              <div className="space-y-3 p-4 md:p-5">
                <div className="rounded-xl border border-[#355C46] bg-[#183D2C] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[10px] font-black uppercase tracking-[0.14em] text-[#8DE0BF]">Ciclos consultados na Engorda</div>
                    <span className="rounded-full bg-[#DFF3E5] px-2 py-1 text-[9px] font-bold text-[#27824B]">{validatedEngordaCount} GMD calculáveis</span>
                  </div>
                  {engordaStatus === "loading" ? (
                    <p className="mt-2 text-xs text-[#BBD2C4]">Consultando a API de Engorda...</p>
                  ) : engordaStatus === "not_included" ? (
                    <p className="mt-2 text-xs text-[#BBD2C4]">O acesso aos registros da Engorda não foi liberado pelo benefício do plano. A NURA respeitou o Plan Gate.</p>
                  ) : engordaStatus === "error" ? (
                    <p className="mt-2 text-xs text-[#BBD2C4]">Não foi possível consultar a API da Engorda nesta atualização.</p>
                  ) : validatedEngorda.length ? (
                    <div className="mt-3 space-y-2">
                      {validatedEngorda.slice(0, 8).map((row) => (
                        <div key={row.id} className="rounded-lg border border-[#355C46] bg-[#153A2A] p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs font-bold text-[#F0F7F2]">{row.lote || "Lote sem identificação"}</div>
                            <span className={`rounded-full px-2 py-1 text-[9px] font-bold ${row.calculated_gmd === null ? "bg-[#FFF0D5] text-[#A86A10]" : "bg-[#DFF3E5] text-[#27824B]"}`}>
                              {row.calculated_gmd === null ? "Dados incompletos" : `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(row.calculated_gmd)} kg/dia`}
                            </span>
                          </div>
                          <div className="mt-1 text-[10px] text-[#A9C5B5]">Peso: {row.peso_inicial ?? "—"} → {row.peso_final ?? "—"} kg · Período: {civilDate(row.data_inicio) ?? "—"} até {civilDate(row.data_fim) ?? "—"}</div>
                          {row.calculated_gmd === null && <p className="mt-1 text-[10px] text-[#D7CBA7]">Informe pesos positivos e datas válidas de início e fim para calcular o ganho diário.</p>}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-[#BBD2C4]">A API da Engorda respondeu, mas ainda não há ciclos cadastrados para analisar.</p>
                  )}
                  <Link href="/pt/dashboard/engorda" className="mt-3 inline-flex text-[11px] font-bold text-[#5BD7B2] underline">Abrir módulo Engorda →</Link>
                </div>
                <div className="rounded-xl border border-[#806B39] bg-[#3C3520] p-4">
                  <div className="text-[10px] font-black uppercase tracking-[0.14em] text-[#F0C978]">
                    Validação do GMD
                  </div>
                  <div className="mt-2 text-2xl font-black text-[#DDECE1]">
                    {gmdRecordsWithoutValidatedUnit == null
                      ? "—"
                      : new Intl.NumberFormat("pt-BR").format(gmdRecordsWithoutValidatedUnit)}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#D7CBA7]">
                    {gmdRecordsWithoutValidatedUnit == null
                      ? "A quantidade de registros com GMD ainda não foi retornada pela fonte operacional."
                      : gmdRecordsWithoutValidatedUnit > 0
                        ? "Registros possuem valor de GMD, mas unidade e intervalo de pesagem ainda não validados. O motor não interpreta esses valores como kg/dia."
                        : "Nenhum registro com valor de GMD pendente de validação foi identificado na consulta atual."}
                  </p>
                </div>
                <div className="rounded-lg border border-[#355C46] bg-[#183D2C] p-3">
                  <div className="text-[10px] font-black uppercase tracking-[0.12em] text-[#8DE0BF]">Alertas gerais da fazenda</div>
                  <p className="mt-1 text-[10px] leading-relaxed text-[#A9C5B5]">Os avisos abaixo se aplicam à propriedade ou à região. Eles não possuem animal_id no retorno atual e, por isso, não são atribuídos individualmente.</p>
                </div>
                {selectedAlerts.length > 0 ? (
                  <div className="divide-y divide-[#31523F] rounded-xl border border-[#31523F] bg-[#153A2A]">
                    {selectedAlerts.map((alert) => {
                      const expanded = expandedAlert === alert.id;
                      return (
                        <article key={alert.id} className="px-4 py-4">
                          <button
                            type="button"
                            aria-expanded={expanded}
                            onClick={() => setExpandedAlert(expanded ? null : alert.id)}
                            className="flex w-full items-center justify-between gap-3 text-left"
                          >
                            <span className="text-sm font-bold text-[#F0F7F2]">{alert.title}</span>
                            <span className="text-[10px] font-bold text-[#5BD7B2]">{expanded ? "Recolher" : "Ver dados"}</span>
                          </button>
                          {expanded && (
                            <div className="mt-3 space-y-2 text-xs leading-relaxed text-[#C4D8CB]">
                              <p>{alert.message}</p>
                              {alert.action && <p className="font-semibold">Próxima ação: {alert.action}</p>}
                              {alert.source_name && <p>Fonte: {alert.source_name}</p>}
                              {alert.source_url && <a href={alert.source_url} target="_blank" rel="noopener noreferrer" className="font-bold text-[#5BD7B2] underline">Consultar fonte ↗</a>}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <EmptyTopic text="Não há alertas de GMD adicionais. Complete os registros de pesagem para ampliar a análise." />
                )}
              </div>
            ) : activeTopic === "actions" ? (
              <div className="space-y-4 p-4 md:p-5">
                <section className="rounded-xl border border-[#355C46] bg-[#183D2C] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-black uppercase tracking-[0.14em] text-[#8DE0BF]">Organização operacional</div>
                      <h5 className="mt-1 text-sm font-extrabold text-[#F0F7F2]">Transforme alertas em tarefas acompanháveis</h5>
                    </div>
                    <span className="rounded-full bg-[#DFF3E5] px-2 py-1 text-[9px] font-black text-[#17613A]">Motor π · Ultra+</span>
                  </div>
                  <p className="mt-2 text-[11px] leading-relaxed text-[#C4D8CB]">
                    A NURA identifica situações. O produtor define responsável, prazo e prioridade; depois acompanha a execução e registra a evidência. Criar uma ação não registra vacinação nem tratamento realizado.
                  </p>
                </section>

                {!acessoAcoesPreventivas || preventiveActionsStatus === "locked" ? (
                  <section className="rounded-xl border border-[#806B39] bg-[#3C3520] p-4">
                    <div className="text-sm font-extrabold text-[#FFF4D8]">Gerenciamento avançado disponível a partir do Ultra</div>
                    <p className="mt-2 text-xs leading-relaxed text-[#E4D7B5]">
                      O organizador de ações utiliza o benefício Motor π, incluído nos planos Ultra, Empresarial e Dominus 360°. Os alertas e consultas que seu plano já oferece continuam disponíveis.
                    </p>
                    <Link href="/pt/planos" className="mt-3 inline-flex rounded-lg bg-[#FFF0D5] px-3 py-2 text-[10px] font-black text-[#80520F]">Consultar planos →</Link>
                  </section>
                ) : preventiveActionsStatus === "loading" || preventiveActionsStatus === "idle" ? (
                  <EmptyTopic text="Consultando ações preventivas da fazenda..." />
                ) : preventiveActionsStatus === "error" ? (
                  <section className="rounded-xl border border-[#806B39] bg-[#3C3520] p-4">
                    <p className="text-xs text-[#E4D7B5]">Não foi possível carregar as ações. Nenhum alerta foi convertido automaticamente.</p>
                    <button type="button" onClick={() => void loadPreventiveActions()} className="mt-3 rounded-lg bg-[#FFF0D5] px-3 py-2 text-[10px] font-black text-[#80520F]">Tentar novamente</button>
                  </section>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {[
                        { label: "Pendentes", count: preventiveActions.filter((item) => item.status === "pendente").length },
                        { label: "Em andamento", count: preventiveActions.filter((item) => item.status === "em_andamento").length },
                        { label: "Concluídas", count: preventiveActions.filter((item) => item.status === "concluida").length },
                        { label: "Canceladas", count: preventiveActions.filter((item) => item.status === "cancelada").length },
                      ].map((item) => (
                        <div key={item.label} className="rounded-xl border border-[#355C46] bg-[#183D2C] p-3">
                          <div className="text-xl font-black text-[#DDECE1]">{item.count}</div>
                          <div className="text-[9px] font-bold uppercase text-[#A9C5B5]">{item.label}</div>
                        </div>
                      ))}
                    </div>

                    <section className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-[10px] font-black uppercase tracking-[0.14em] text-[#8DE0BF]">Alertas disponíveis</div>
                          <p className="mt-1 text-[10px] text-[#A9C5B5]">Escolha somente os alertas que realmente exigem acompanhamento.</p>
                        </div>
                        <span className="rounded-full bg-[#204B37] px-2 py-1 text-[9px] font-bold text-[#BDEAD0]">{alerts.length} alertas</span>
                      </div>
                      {alerts.length ? alerts.map((alert) => (
                        <article key={alert.id} className="flex flex-col gap-3 rounded-xl border border-[#355C46] bg-[#183D2C] p-3 sm:flex-row sm:items-center">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-full bg-[#204B37] px-2 py-1 text-[9px] font-bold text-[#BDEAD0]">{levelLabel(alert.level)}</span>
                              <span className="text-[9px] text-[#91AD9C]">{alert.confidence === "high" ? "Fonte identificada" : "Evidência parcial"}</span>
                            </div>
                            <div className="mt-1 text-xs font-bold text-[#F0F7F2]">{alert.title}</div>
                            <p className="mt-1 text-[10px] leading-relaxed text-[#BBD2C4]">{alert.action || alert.message}</p>
                          </div>
                          <button type="button" onClick={() => startPreventiveAction(alert)} className="shrink-0 rounded-lg bg-[#DFF3E5] px-3 py-2 text-[10px] font-black text-[#17613A]">Organizar ação →</button>
                        </article>
                      )) : (
                        <EmptyTopic text="Nenhum alerta foi retornado nesta análise. Atualize a análise antes de criar ações." />
                      )}
                    </section>

                    {creatingActionAlert && (
                      <form onSubmit={handleCreatePreventiveAction} className="space-y-3 rounded-xl border border-[#3D7557] bg-[#1D4935] p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="text-[10px] font-black uppercase tracking-[0.14em] text-[#8DE0BF]">Nova ação preventiva</div>
                            <p className="mt-1 text-xs font-bold text-[#F0F7F2]">{creatingActionAlert.title}</p>
                          </div>
                          <button type="button" onClick={() => setCreatingActionAlert(null)} className="text-[10px] font-bold text-[#BBD2C4] underline">Fechar</button>
                        </div>
                        <label className="block">
                          <span className="mb-1 block text-[10px] font-bold text-[#BBD2C4]">O que precisa ser feito?</span>
                          <input required maxLength={180} value={preventiveActionForm.titulo} onChange={(event) => setPreventiveActionForm((current) => ({ ...current, titulo: event.target.value }))} className="w-full rounded-lg border border-[#47765B] bg-[#102F22] px-3 py-2 text-xs text-white" />
                        </label>
                        <label className="block">
                          <span className="mb-1 block text-[10px] font-bold text-[#BBD2C4]">Detalhes da ação</span>
                          <textarea maxLength={2000} rows={2} value={preventiveActionForm.descricao} onChange={(event) => setPreventiveActionForm((current) => ({ ...current, descricao: event.target.value }))} className="w-full rounded-lg border border-[#47765B] bg-[#102F22] px-3 py-2 text-xs text-white" />
                        </label>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="block">
                            <span className="mb-1 block text-[10px] font-bold text-[#BBD2C4]">Animal relacionado (opcional)</span>
                            <select value={preventiveActionForm.animal_id} onChange={(event) => setPreventiveActionForm((current) => ({ ...current, animal_id: event.target.value }))} className="w-full rounded-lg border border-[#47765B] bg-[#102F22] px-3 py-2 text-xs text-white">
                              <option value="">Sem vínculo individual</option>
                              {(records?.animals ?? []).map((animal) => (
                                <option key={animal.animal_id} value={animal.animal_id}>
                                  {(animal.brinco || animal.animal_id.slice(0, 8)) + (animal.lote ? " · Lote " + animal.lote : "")}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="block">
                            <span className="mb-1 block text-[10px] font-bold text-[#BBD2C4]">Responsável</span>
                            <input required maxLength={180} value={preventiveActionForm.responsavel} onChange={(event) => setPreventiveActionForm((current) => ({ ...current, responsavel: event.target.value }))} placeholder="Nome de quem acompanhará" className="w-full rounded-lg border border-[#47765B] bg-[#102F22] px-3 py-2 text-xs text-white placeholder:text-[#779887]" />
                          </label>
                          <label className="block">
                            <span className="mb-1 block text-[10px] font-bold text-[#BBD2C4]">Prazo</span>
                            <input required type="date" value={preventiveActionForm.prazo} onChange={(event) => setPreventiveActionForm((current) => ({ ...current, prazo: event.target.value }))} className="w-full rounded-lg border border-[#47765B] bg-[#102F22] px-3 py-2 text-xs text-white" />
                          </label>
                          <label className="block">
                            <span className="mb-1 block text-[10px] font-bold text-[#BBD2C4]">Prioridade</span>
                            <select value={preventiveActionForm.prioridade} onChange={(event) => setPreventiveActionForm((current) => ({ ...current, prioridade: event.target.value as PreventiveActionPriority }))} className="w-full rounded-lg border border-[#47765B] bg-[#102F22] px-3 py-2 text-xs text-white">
                              <option value="baixa">Baixa</option>
                              <option value="normal">Normal</option>
                              <option value="alta">Alta</option>
                              <option value="critica">Crítica</option>
                            </select>
                          </label>
                        </div>
                        {preventiveActionFeedback && <p role="status" className={preventiveActionFeedback.type === "success" ? "text-[11px] text-[#8DE0BF]" : "text-[11px] text-[#F2B9A9]"}>{preventiveActionFeedback.message}</p>}
                        <button type="submit" disabled={preventiveActionSubmitting} className="rounded-lg bg-[#DFF3E5] px-4 py-2 text-xs font-black text-[#17613A] disabled:opacity-60">
                          {preventiveActionSubmitting ? "Salvando..." : "Criar ação preventiva"}
                        </button>
                      </form>
                    )}

                    <section className="space-y-2">
                      <div className="text-[10px] font-black uppercase tracking-[0.14em] text-[#8DE0BF]">Plano de acompanhamento</div>
                      {preventiveActions.length ? preventiveActions.map((action) => (
                        <article key={action.id} className="space-y-3 rounded-xl border border-[#355C46] bg-[#183D2C] p-4">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-extrabold text-[#F0F7F2]">{action.titulo}</div>
                              <p className="mt-1 text-[10px] text-[#A9C5B5]">Origem: {action.alert_title}</p>
                              {action.animal && <p className="mt-1 text-[10px] text-[#A9C5B5]">Animal: {action.animal.brinco || "Brinco não informado"}{action.animal.lote ? " · Lote " + action.animal.lote : ""}</p>}
                              <p className="mt-2 text-xs leading-relaxed text-[#C4D8CB]">{action.descricao}</p>
                            </div>
                            <span className={action.status === "concluida" ? "rounded-full bg-[#DFF3E5] px-2 py-1 text-[9px] font-black text-[#17613A]" : action.status === "cancelada" ? "rounded-full bg-[#3C3520] px-2 py-1 text-[9px] font-black text-[#F0C978]" : action.status === "em_andamento" ? "rounded-full bg-[#DCEBFA] px-2 py-1 text-[9px] font-black text-[#315D83]" : "rounded-full bg-[#FFF0D5] px-2 py-1 text-[9px] font-black text-[#80520F]"}>
                              {action.status === "em_andamento" ? "Em andamento" : action.status === "concluida" ? "Concluída" : action.status === "cancelada" ? "Cancelada" : "Pendente"}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-[#A9C5B5]">
                            <span>Responsável: {action.responsavel}</span>
                            <span>Prazo: {civilDate(action.prazo) || "Sem prazo"}</span>
                            <span>Prioridade: {action.prioridade}</span>
                          </div>
                          {(action.status === "pendente" || action.status === "em_andamento") && (
                            <div className="space-y-2 border-t border-[#31523F] pt-3">
                              <label className="block">
                                <span className="mb-1 block text-[10px] font-bold text-[#BBD2C4]">Evidência da conclusão ou justificativa do cancelamento</span>
                                <textarea rows={2} maxLength={2000} value={actionEvidenceDrafts[action.id] ?? ""} onChange={(event) => setActionEvidenceDrafts((current) => ({ ...current, [action.id]: event.target.value }))} placeholder="Registre o que foi realizado ou o motivo do cancelamento" className="w-full rounded-lg border border-[#47765B] bg-[#102F22] px-3 py-2 text-xs text-white placeholder:text-[#779887]" />
                              </label>
                              <div className="flex flex-wrap gap-2">
                                {action.status === "pendente" && (
                                  <button type="button" disabled={preventiveActionSubmitting} onClick={() => void handleUpdatePreventiveAction(action.id, "em_andamento")} className="rounded-lg border border-[#47765B] px-3 py-2 text-[10px] font-bold text-[#BDEAD0] disabled:opacity-50">Iniciar acompanhamento</button>
                                )}
                                <button type="button" disabled={preventiveActionSubmitting || !(actionEvidenceDrafts[action.id] ?? "").trim()} onClick={() => void handleUpdatePreventiveAction(action.id, "concluida")} className="rounded-lg bg-[#DFF3E5] px-3 py-2 text-[10px] font-black text-[#17613A] disabled:opacity-50">Concluir com evidência</button>
                                <button type="button" disabled={preventiveActionSubmitting || !(actionEvidenceDrafts[action.id] ?? "").trim()} onClick={() => void handleUpdatePreventiveAction(action.id, "cancelada")} className="rounded-lg border border-[#806B39] px-3 py-2 text-[10px] font-bold text-[#F0C978] disabled:opacity-50">Cancelar com justificativa</button>
                              </div>
                            </div>
                          )}
                          {action.conclusao_observacao && <p className="rounded-lg bg-[#153A2A] p-3 text-[10px] leading-relaxed text-[#BBD2C4]">Registro final: {action.conclusao_observacao}</p>}
                        </article>
                      )) : (
                        <EmptyTopic text="Ainda não há ações organizadas. Escolha um alerta acima para criar a primeira." />
                      )}
                    </section>
                  </>
                )}
                {preventiveActionFeedback && !creatingActionAlert && <p role="status" className={preventiveActionFeedback.type === "success" ? "text-[11px] text-[#8DE0BF]" : "text-[11px] text-[#F2B9A9]"}>{preventiveActionFeedback.message}</p>}
              </div>
            ) : activeTopic === "data" ? (
              <div className="p-4 md:p-5">
                {dataGaps.length > 0 ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {dataGaps.map((gap, index) => {
                      const destination = gapDestination(gap);
                      return (
                        <div key={gap} className="flex items-start gap-3 rounded-xl border border-[#355C46] bg-[#1B402F] p-3">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#FFF1D8] text-xs font-black text-[#A86A10]">{index + 1}</span>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs leading-relaxed text-[#C8DDD0]">{gap}</div>
                            <Link href={destination.href} className="mt-2 inline-flex text-[10px] font-bold text-[#5BD7B2] underline">{destination.label} →</Link>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <EmptyTopic text="Não há dados pendentes informados pelo motor." />
                )}
                {records?.animals?.some((animal) => !animal.data_nascimento) ? (
                  <div className="mt-4 space-y-3 rounded-xl border border-[#806B39] bg-[#3C3520] p-4">
                    <div>
                      <div className="text-[10px] font-black uppercase tracking-[0.14em] text-[#F0C978]">Completar nascimento individual</div>
                      <p className="mt-1 text-[11px] leading-relaxed text-[#E4D7B5]">A data de nascimento permite acompanhar janelas etárias. Sem esse dado, a NURA não classifica uma fêmea como atrasada.</p>
                    </div>
                    {records.animals.filter((animal) => !animal.data_nascimento).map((animal) => (
                      <div key={animal.animal_id} className="rounded-lg border border-[#79663A] bg-[#4A3E25] p-3">
                        <div className="text-xs font-bold text-[#FFF4D8]">
                          Brinco {animal.brinco || animal.animal_id.slice(0, 8)}{animal.lote ? " · Lote " + animal.lote : ""}
                        </div>
                        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                          <input
                            type="date"
                            max={currentDateOnlyInBrazil()}
                            value={birthDateDrafts[animal.animal_id] ?? ""}
                            onChange={(event) => setBirthDateDrafts((current) => ({ ...current, [animal.animal_id]: event.target.value }))}
                            className="min-w-0 flex-1 rounded-lg border border-[#8A7543] bg-[#312A1A] px-3 py-2 text-xs text-white"
                          />
                          <button
                            type="button"
                            disabled={birthDateSaving === animal.animal_id || !birthDateDrafts[animal.animal_id]}
                            onClick={() => handleUpdateBirthDate(animal.animal_id)}
                            className="rounded-lg bg-[#FFF0D5] px-3 py-2 text-[10px] font-black text-[#80520F] disabled:opacity-50"
                          >
                            {birthDateSaving === animal.animal_id ? "Salvando..." : "Salvar nascimento"}
                          </button>
                        </div>
                        {birthDateFeedback[animal.animal_id] && (
                          <p role="status" className={"mt-2 text-[10px] " + (birthDateFeedback[animal.animal_id].type === "success" ? "text-[#C5E8C9]" : "text-[#F2B9A9]")}>
                            {birthDateFeedback[animal.animal_id].message}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : selectedAlerts.length > 0 ? (
              <div className="divide-y divide-[#31523F]">
                {selectedAlerts.map((alert) => {
                  const expanded = expandedAlert === alert.id;
                  const attention = alert.level === "attention" || alert.level === "critical";
                  return (
                    <article key={alert.id} className="px-4 py-4 md:px-5">
                      <button
                        type="button"
                        aria-expanded={expanded}
                        onClick={() => setExpandedAlert(expanded ? null : alert.id)}
                        className="flex w-full items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#168D75]"
                      >
                        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-black ${attention ? "bg-[#FFF0D7] text-[#F0C477]" : "bg-[#E1F3EC] text-[#20815D]"}`}>
                          {attention ? "!" : "i"}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-bold leading-snug text-[#F0F7F2]">
                            {alert.title}
                          </span>
                          <span className="mt-1 block text-[10px] text-[#9DB9A9]">
                            {levelLabel(alert.level)} · {alert.confidence === "high" ? "Fonte oficial" : "Evidência parcial"}
                          </span>
                        </span>
                        <span className="shrink-0 rounded-lg bg-[#244735] px-2.5 py-1.5 text-[10px] font-bold text-[#57CDA8]">
                          {expanded ? "Recolher" : "Ver dados"}
                        </span>
                      </button>

                      {expanded && (
                        <div className="ml-12 mt-3 space-y-3">
                          <p className="text-xs leading-relaxed text-[#C4D8CB]">
                            {alert.message}
                          </p>
                          {alert.action && (
                            <div className="rounded-xl border border-[#3D7557] bg-[#1D4935] p-3">
                              <div className="text-[9px] font-black uppercase tracking-[0.14em] text-[#57CDA8]">
                                Próxima ação recomendada
                              </div>
                              <p className="mt-1 text-xs font-semibold leading-relaxed text-[#DDECE1]">
                                {alert.action}
                              </p>
                            </div>
                          )}
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-[#9AB7A7]">
                            {alert.source_name && <span>Fonte: {alert.source_name}</span>}
                            {alert.source_date && <span>Referência: {civilDate(alert.source_date) ?? alert.source_date}</span>}
                          </div>
                          {alert.source_url && (
                            <a
                              href={alert.source_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-[#5BD7B2] underline underline-offset-2 hover:text-[#86E6C5]"
                            >
                              Consultar fonte original ↗
                            </a>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="p-4 md:p-5">
                <EmptyTopic text="Nenhum alerta disponível neste assunto no momento." />
              </div>
            )}
          </section>
        )}

        {!selectedTopic && (
          <div className="mt-5 flex items-center gap-3 rounded-xl border border-dashed border-[#426C54] bg-[#163A2C] px-4 py-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#DFF3E8] text-[#21835E]">
              ↗
            </span>
            <p className="text-xs text-[#B4CCBE]">
              Selecione um assunto para ver os registros da fazenda, entender a situação e seguir para a próxima ação.
            </p>
          </div>
        )}

        {visibleAdvisory.length > 0 && (
          <details className="mt-4 rounded-xl border border-[#355C46] bg-[#153A2A]">
            <summary className="cursor-pointer px-4 py-3 text-[11px] font-bold text-[#B7CDBE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#168D75]">
              Observações adicionais do motor ({visibleAdvisory.length})
            </summary>
            <div className="space-y-2 border-t border-[#EAF0EC] p-4">
              {visibleAdvisory.map((item, index) => (
                <p key={`${index}-${item.slice(0, 20)}`} className="rounded-lg bg-[#17382A] p-3 text-xs leading-relaxed text-[#B7CDBE]">
                  {item}
                </p>
              ))}
            </div>
          </details>
        )}

        {nuraPreventiva?.disclaimer && (
          <p className="mt-4 text-[10px] leading-relaxed text-[#A7C1B2]">
            {nuraPreventiva.disclaimer}
          </p>
        )}
      </div>
    </section>
  );
}

function EmptyTopic({ text }: { text: string }) {
  return (
    <div className="rounded-xl bg-[#17382A] px-4 py-6 text-center">
      <div className="text-sm font-bold text-[#DDECE1]">{text}</div>
    </div>
  );
}
