"use client";

import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CloudSun,
  ExternalLink,
  MapPin,
  RefreshCw,
  Save,
  Sprout,
} from "lucide-react";

type Pasture = {
  id: string;
  nome: string;
  tipo_forragem?: string | null;
  area?: number | string | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
  estado?: string | null;
  municipio?: string | null;
  qualidade_solo?: string | null;
};

type Candidate = {
  nome: string;
  tipo: string;
  clima_preferencial: string;
  caracteristicas: string;
  contexto_enso: string | null;
  indicacao_racas: string | null;
  referencia: string;
};

type ClimatePayload = {
  ok: boolean;
  error?: string;
  clima?: "el_nino" | "la_nina" | "normal" | "indeterminado" | string;
  enso?: {
    status?: string;
    clima?: string;
    issued_at?: string | null;
    synopsis?: string | null;
    error?: string | null;
    source_name?: string;
    source_url?: string;
  };
  location?: {
    id: string;
    nome: string;
    municipio: string | null;
    estado: string | null;
    latitude: number | null;
    longitude: number | null;
    qualidade_solo: string | null;
    tipo_forragem: string | null;
  } | null;
  weather?: {
    status?: string;
    reason?: string | null;
    source_name?: string;
    source_url?: string;
    license_url?: string;
    source_date?: string | null;
    forecast_model?: string;
    current_weather?: {
      time: string;
      temperature_c: number;
      relative_humidity: number;
      dew_point_c: number | null;
      thi: number | null;
      apparent_temperature_c: number | null;
      precipitation_mm: number | null;
      wind_speed_kmh: number | null;
      reading_type: "forecast";
    } | null;
    daily_forecast?: Array<{
      date: string;
      temperature_max: number | null;
      temperature_min: number | null;
      precipitation_mm: number | null;
    }>;
  };
  regional?: {
    status?: string;
    regional_reference?: string | null;
    candidates?: Candidate[];
    note?: string;
  };
  generated_at?: string;
  disclaimer?: string;
};

type Props = {
  pastagens: Pasture[];
  onRefresh: () => void;
};

const UF_OPTIONS = [
  ["AC", "Acre"], ["AL", "Alagoas"], ["AP", "Amapá"], ["AM", "Amazonas"],
  ["BA", "Bahia"], ["CE", "Ceará"], ["DF", "Distrito Federal"], ["ES", "Espírito Santo"],
  ["GO", "Goiás"], ["MA", "Maranhão"], ["MT", "Mato Grosso"], ["MS", "Mato Grosso do Sul"],
  ["MG", "Minas Gerais"], ["PA", "Pará"], ["PB", "Paraíba"], ["PR", "Paraná"],
  ["PE", "Pernambuco"], ["PI", "Piauí"], ["RJ", "Rio de Janeiro"], ["RN", "Rio Grande do Norte"],
  ["RS", "Rio Grande do Sul"], ["RO", "Rondônia"], ["RR", "Roraima"], ["SC", "Santa Catarina"],
  ["SP", "São Paulo"], ["SE", "Sergipe"], ["TO", "Tocantins"],
] as const;

function formatNumber(value: number | null | undefined, digits = 1) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

function formatDate(value: string | null | undefined) {
  if (!value) return "Data não informada";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Cuiaba",
  }).format(date);
}

function ensoLabel(value: string | undefined) {
  if (value === "el_nino") return "El Niño";
  if (value === "la_nina") return "La Niña";
  if (value === "normal") return "ENSO neutro";
  return "ENSO indeterminado";
}

export default function PastagemClima360({ pastagens, onRefresh }: Props) {
  const [selectedId, setSelectedId] = useState("");
  const [payload, setPayload] = useState<ClimatePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [form, setForm] = useState({
    municipio: "",
    estado: "",
    latitude: "",
    longitude: "",
  });

  const pasture = useMemo(
    () => pastagens.find((item) => item.id === selectedId) ?? pastagens[0] ?? null,
    [pastagens, selectedId]
  );

  useEffect(() => {
    if (!selectedId && pastagens.length > 0) {
      setSelectedId(pastagens[0].id);
    } else if (selectedId && pastagens.length > 0 && !pastagens.some((item) => item.id === selectedId)) {
      setSelectedId(pastagens[0].id);
    }
  }, [pastagens, selectedId]);

  useEffect(() => {
    setForm({
      municipio: pasture?.municipio ?? "",
      estado: pasture?.estado ?? "",
      latitude: pasture?.latitude === null || pasture?.latitude === undefined ? "" : String(pasture.latitude),
      longitude: pasture?.longitude === null || pasture?.longitude === undefined ? "" : String(pasture.longitude),
    });
    setSaved(false);
  }, [pasture?.id, pasture?.municipio, pasture?.estado, pasture?.latitude, pasture?.longitude]);

  const loadClimate = useCallback(async (pastageId: string, signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(
        "/api/clima?pastagem_id=" + encodeURIComponent(pastageId),
        {
          method: "GET",
          cache: "no-store",
          credentials: "include",
          signal,
          headers: { Accept: "application/json" },
        }
      );
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) {
        throw new Error(data?.error || "Não foi possível consultar a integração climática.");
      }
      setPayload(data as ClimatePayload);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      setPayload(null);
      setError(err instanceof Error ? err.message : "Falha na consulta climática.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!pasture?.id) {
      setPayload(null);
      return;
    }
    const controller = new AbortController();
    void loadClimate(pasture.id, controller.signal);
    return () => controller.abort();
  }, [pasture?.id, pasture?.latitude, pasture?.longitude, pasture?.estado, loadClimate]);

  function changeField(
    event: ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    setSaved(false);
  }

  async function saveLocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pasture?.id) return;

    const latitude = form.latitude.trim() ? Number(form.latitude) : null;
    const longitude = form.longitude.trim() ? Number(form.longitude) : null;

    if ((latitude === null) !== (longitude === null)) {
      setError("Informe latitude e longitude juntas.");
      return;
    }
    if (
      latitude !== null &&
      (longitude === null ||
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180)
    ) {
      setError("Confira as coordenadas. Latitude vai de -90 a 90 e longitude de -180 a 180.");
      return;
    }

    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const response = await fetch("/api/pastagem", {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          id: pasture.id,
          municipio: form.municipio.trim() || null,
          estado: form.estado || null,
          latitude,
          longitude,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.ok) {
        throw new Error(data?.message || data?.error || "Não foi possível salvar a localização.");
      }
      setSaved(true);
      onRefresh();
      await loadClimate(pasture.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao salvar a localização.");
    } finally {
      setSaving(false);
    }
  }

  const coordinatesReady =
    pasture?.latitude !== null &&
    pasture?.latitude !== undefined &&
    pasture?.longitude !== null &&
    pasture?.longitude !== undefined;

  const searchText = [form.municipio, form.estado].filter(Boolean).join(", ");
  const mapUrl = searchText
    ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(searchText)
    : null;
  const weather = payload?.weather;
  const current = weather?.current_weather;
  const candidates = payload?.regional?.candidates ?? [];

  if (pastagens.length === 0) {
    return (
      <section className="rounded-3xl border border-[#34D399]/15 bg-[#1A3F2A]/50 p-6 text-white">
        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.2em] text-[#A7F3D0]/60">
          <CloudSun className="h-4 w-4 text-[#34D399]" /> UltraClima 360°
        </div>
        <h2 className="mt-3 text-xl font-bold">Clima e adaptação forrageira</h2>
        <p className="mt-2 text-sm text-[#A7F3D0]/65">
          Cadastre primeiro a pastagem da propriedade para vincular município, UF e coordenadas reais.
        </p>
        <Link href="/dashboard/pastagem/novo" className="mt-4 inline-flex rounded-xl bg-[#34D399] px-4 py-3 text-sm font-bold text-[#0F2A1A]">
          Cadastrar pastagem
        </Link>
      </section>
    );
  }

  return (
    <section className="space-y-5 rounded-3xl border border-[#34D399]/15 bg-[#1A3F2A]/55 p-5 text-white md:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.2em] text-[#A7F3D0]/60">
            <CloudSun className="h-4 w-4 text-[#34D399]" /> Inteligência climática e forrageira
          </div>
          <h2 className="mt-2 text-2xl font-black">UltraClima 360°</h2>
          <p className="mt-1 max-w-3xl text-sm text-[#A7F3D0]/65">
            ENSO, previsão local e referências regionais de forrageiras conectados à sua pastagem.
          </p>
        </div>
        <button
          type="button"
          onClick={() => pasture?.id && void loadClimate(pasture.id)}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#34D399]/25 px-4 py-2.5 text-sm font-bold text-[#A7F3D0] hover:bg-[#34D399]/10 disabled:opacity-50"
        >
          <RefreshCw className={"h-4 w-4 " + (loading ? "animate-spin" : "")} />
          Atualizar clima
        </button>
      </div>

      {pastagens.length > 1 && (
        <div className="max-w-md">
          <label className="mb-1 block text-xs font-bold text-[#A7F3D0]/65">Pastagem consultada</label>
          <select
            value={selectedId}
            onChange={(event) => setSelectedId(event.target.value)}
            className="w-full rounded-xl border border-[#34D399]/20 bg-[#0F2A1A]/70 px-4 py-3 text-white"
          >
            {pastagens.map((item) => (
              <option key={item.id} value={item.id}>{item.nome}</option>
            ))}
          </select>
        </div>
      )}

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-amber-400/25 bg-amber-400/10 p-3 text-sm text-amber-100">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#34D399]/15 bg-[#0F2A1A]/45 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-[#A7F3D0]/65">
              <Sprout className="h-4 w-4 text-[#34D399]" /> Contexto climático global
            </div>
            <span className="rounded-full border border-[#34D399]/20 px-2 py-1 text-[10px] font-bold text-[#A7F3D0]">
              {loading ? "Consultando" : ensoLabel(payload?.clima)}
            </span>
          </div>
          <p className="mt-3 text-sm font-bold text-white">{payload?.enso?.status || "Boletim ENSO não disponível"}</p>
          <p className="mt-2 text-xs leading-relaxed text-[#A7F3D0]/65">
            {payload?.enso?.synopsis || "O boletim do NOAA será apresentado quando a fonte oficial estiver acessível."}
          </p>
          {payload?.enso?.issued_at && (
            <p className="mt-2 text-[10px] text-[#A7F3D0]/45">Boletim NOAA: {payload.enso.issued_at}</p>
          )}
          {payload?.enso?.source_url && (
            <a href={payload.enso.source_url} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#5BD7B2] underline">
              Fonte NOAA <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>

        <div className="rounded-2xl border border-[#34D399]/15 bg-[#0F2A1A]/45 p-4">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-[#A7F3D0]/65">
            <MapPin className="h-4 w-4 text-[#34D399]" /> Localização e previsão
          </div>
          <p className="mt-3 text-sm font-bold text-white">
            {[pasture?.nome, pasture?.municipio, pasture?.estado].filter(Boolean).join(" · ")}
          </p>
          {!coordinatesReady ? (
            <p className="mt-2 text-sm text-amber-200">
              Clima local pendente: informe as coordenadas reais da propriedade no cadastro abaixo.
            </p>
          ) : weather?.status === "available" && current ? (
            <>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Metric label="Temperatura" value={formatNumber(current.temperature_c) + " °C"} />
                <Metric label="Umidade" value={formatNumber(current.relative_humidity, 0) + "%"} />
                <Metric label="Ponto de orvalho" value={formatNumber(current.dew_point_c) + " °C"} />
                <Metric label="THI" value={formatNumber(current.thi)} />
                <Metric label="Chuva próxima" value={formatNumber(current.precipitation_mm) + " mm"} />
                <Metric label="Vento" value={formatNumber(current.wind_speed_kmh) + " km/h"} />
              </div>
              <p className="mt-3 text-[10px] text-[#A7F3D0]/50">
                Previsão do modelo para {formatDate(current.time)} · {weather.source_name} · {weather.forecast_model}
              </p>
              {weather.source_date && <p className="text-[10px] text-[#A7F3D0]/45">Atualização da fonte: {formatDate(weather.source_date)}</p>}
              <a href={weather.source_url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#5BD7B2] underline">
                Documentação meteorológica <ExternalLink className="h-3 w-3" />
              </a>
              {weather.license_url && <p className="mt-1 text-[10px] text-[#A7F3D0]/45">Dados sob licença CC BY 4.0.</p>}
            </>
          ) : (
            <p className="mt-2 text-sm text-[#A7F3D0]/65">
              {loading ? "Consultando a previsão local…" : "Previsão local indisponível nesta consulta. Nenhum clima genérico será usado como substituto."}
            </p>
          )}
        </div>
      </div>

      {weather?.status === "available" && weather.daily_forecast?.length ? (
        <div className="rounded-2xl border border-[#34D399]/15 bg-[#0F2A1A]/45 p-4">
          <h3 className="text-sm font-bold text-white">Previsão dos próximos dias</h3>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {weather.daily_forecast.map((day) => (
              <div key={day.date} className="rounded-xl border border-[#34D399]/10 bg-[#183D2C] p-3">
                <p className="text-xs font-bold text-[#A7F3D0]">{new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeZone: "America/Cuiaba" }).format(new Date(day.date + "T12:00:00"))}</p>
                <p className="mt-2 text-sm text-white">Máx. {formatNumber(day.temperature_max)} °C · Mín. {formatNumber(day.temperature_min)} °C</p>
                <p className="mt-1 text-xs text-[#8FC8E5]">Precipitação: {formatNumber(day.precipitation_mm)} mm</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="rounded-2xl border border-[#34D399]/15 bg-[#0F2A1A]/45 p-4">
        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-[#A7F3D0]/65">
          <Sprout className="h-4 w-4 text-[#34D399]" /> Referências regionais de forrageiras
        </div>
        {payload?.regional?.regional_reference ? (
          <p className="mt-2 text-sm text-[#A7F3D0]">Base regional cadastrada para {pasture?.estado}: {payload.regional.regional_reference}</p>
        ) : (
          <p className="mt-2 text-sm text-amber-200">Informe a UF para consultar a base regional existente.</p>
        )}
        {candidates.length > 0 ? (
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {candidates.map((candidate) => (
              <article key={candidate.nome} className="rounded-xl border border-[#34D399]/10 bg-[#183D2C] p-3">
                <p className="font-bold text-white">{candidate.nome}</p>
                <p className="mt-1 text-[11px] text-[#A7F3D0]/55">{candidate.tipo} · {candidate.clima_preferencial}</p>
                <p className="mt-2 text-xs leading-relaxed text-[#D5EBDD]">{candidate.caracteristicas}</p>
                {candidate.contexto_enso && <p className="mt-2 text-xs text-amber-100">Contexto ENSO cadastrado: {candidate.contexto_enso}</p>}
              </article>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-xs text-[#A7F3D0]/60">Não há candidatos correspondentes na base interna para esta UF ou condição.</p>
        )}
        {payload?.regional?.note && <p className="mt-3 text-xs leading-relaxed text-[#A7F3D0]/60">{payload.regional.note}</p>}
      </div>

      <form onSubmit={saveLocation} className="rounded-2xl border border-[#34D399]/15 bg-[#0F2A1A]/45 p-4">
        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-[#A7F3D0]/65">
          <MapPin className="h-4 w-4 text-[#34D399]" /> Configurar localização da pastagem
        </div>
        <p className="mt-2 text-xs leading-relaxed text-[#A7F3D0]/55">
          Use o ponto real da fazenda, não o centro do município. A localização é necessária para previsão meteorológica local.
        </p>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <Field label="Município">
            <input name="municipio" value={form.municipio} onChange={changeField} maxLength={120} className={inputClass} placeholder="Município da fazenda" />
          </Field>
          <Field label="UF">
            <select name="estado" value={form.estado} onChange={changeField} className={inputClass}>
              <option value="">Selecione</option>
              {UF_OPTIONS.map(([uf, name]) => <option key={uf} value={uf}>{uf} — {name}</option>)}
            </select>
          </Field>
          <Field label="Latitude (decimal)">
            <input type="number" step="any" min="-90" max="90" name="latitude" value={form.latitude} onChange={changeField} className={inputClass} placeholder="-18.5432" />
          </Field>
          <Field label="Longitude (decimal)">
            <input type="number" step="any" min="-180" max="180" name="longitude" value={form.longitude} onChange={changeField} className={inputClass} placeholder="-53.1274" />
          </Field>
        </div>
        {mapUrl && (
          <a href={mapUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#5BD7B2] underline">
            Conferir município no Google Maps <ExternalLink className="h-3 w-3" />
          </a>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[10px] text-[#A7F3D0]/45">Coordenadas devem ser conferidas no ponto da propriedade antes de salvar.</p>
          <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-[#34D399] px-4 py-2.5 text-sm font-black text-[#0F2A1A] disabled:opacity-50">
            <Save className="h-4 w-4" /> {saving ? "Salvando…" : "Salvar localização"}
          </button>
        </div>
        {saved && <p className="mt-3 text-xs font-bold text-emerald-300">Localização atualizada.</p>}
      </form>

      <div className="rounded-xl border border-amber-300/20 bg-amber-300/5 p-3 text-xs leading-relaxed text-amber-100/80">
        <strong>Como interpretar:</strong> ENSO é um indicador climático global e não determina a chuva de uma fazenda. A previsão MET Norway é de curto prazo. A lista de forrageiras é uma referência interna preliminar; a escolha depende de análise de solo, drenagem, fertilidade, cultivar, manejo e avaliação do responsável técnico. Não é uma recomendação automática de plantio, adubação ou lotação.
      </div>
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[#34D399]/10 bg-[#183D2C] p-3">
      <p className="text-[10px] font-bold uppercase tracking-wider text-[#A7F3D0]/55">{label}</p>
      <p className="mt-1 text-lg font-black text-white">{value}</p>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-xs font-bold text-[#A7F3D0]/70">
      {label}
      <div className="mt-1">{children}</div>
    </label>
  );
}

const inputClass =
  "w-full rounded-xl border border-[#34D399]/20 bg-[#0F2A1A]/70 px-4 py-3 text-sm text-white placeholder:text-[#A7F3D0]/30 focus:outline-none focus:ring-2 focus:ring-[#34D399]/50";
