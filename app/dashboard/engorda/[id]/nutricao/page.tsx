"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";

type NullableNumber = number | string | null;

type EngordaLot = {
  id: string;
  lote: string | null;
  peso_inicial: NullableNumber;
  peso_final: NullableNumber;
  gmd: NullableNumber;
  data_inicio: string | null;
  data_fim: string | null;
  tipo_racao: string | null;
  suplemento: string | null;
  silagem: string | null;
  nutriente_principal: string | null;
  consumo_diario: NullableNumber;
  eficiencia_conversao: NullableNumber;
  custo_alimentar_dia: NullableNumber;
  observacoes_nutricao: string | null;
};

type EditorState = Pick<
  EngordaLot,
  | "tipo_racao"
  | "suplemento"
  | "silagem"
  | "nutriente_principal"
  | "consumo_diario"
  | "observacoes_nutricao"
>;

function displayNumber(value: NullableNumber, digits = 2, suffix = "") {
  if (value === null || value === undefined || value === "") return "—";
  const parsed = Number(value);
  return Number.isFinite(parsed) ? `${parsed.toFixed(digits)}${suffix}` : "—";
}

function toEditorState(lot: EngordaLot): EditorState {
  return {
    tipo_racao: lot.tipo_racao ?? "",
    suplemento: lot.suplemento ?? "",
    silagem: lot.silagem ?? "",
    nutriente_principal: lot.nutriente_principal ?? "",
    consumo_diario: lot.consumo_diario ?? "",
    observacoes_nutricao: lot.observacoes_nutricao ?? "",
  };
}

export default function EditarNutricao() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id = params?.id;
  const [lot, setLot] = useState<EngordaLot | null>(null);
  const [form, setForm] = useState<EditorState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [success, setSuccess] = useState("");

  const loadLot = useCallback(async () => {
    if (!id) {
      setLoadError("Identificador do lote não informado.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadError("");

    try {
      const response = await fetch(`/api/engorda/${encodeURIComponent(id)}`, {
        cache: "no-store",
        credentials: "include",
        headers: { Accept: "application/json" },
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok || !payload?.ok || !payload?.data) {
        throw new Error(payload?.error ?? payload?.reason ?? "Não foi possível carregar o lote.");
      }

      const loadedLot = payload.data as EngordaLot;
      setLot(loadedLot);
      setForm(toEditorState(loadedLot));
    } catch (error) {
      setLot(null);
      setForm(null);
      setLoadError(error instanceof Error ? error.message : "Falha ao consultar o lote.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadLot();
  }, [loadLot]);

  function updateField<K extends keyof EditorState>(field: K, value: EditorState[K]) {
    setForm((current) => current ? { ...current, [field]: value } : current);
    setSuccess("");
    setSaveError("");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!id || !form || saving) return;

    const dailyIntake =
      form.consumo_diario === null || form.consumo_diario === ""
        ? null
        : Number(form.consumo_diario);

    if (dailyIntake !== null && (!Number.isFinite(dailyIntake) || dailyIntake < 0)) {
      setSaveError("O consumo informado precisa ser um número válido e não negativo.");
      return;
    }

    setSaving(true);
    setSuccess("");
    setSaveError("");

    try {
      const response = await fetch(`/api/engorda/${encodeURIComponent(id)}`, {
        method: "PUT",
        credentials: "include",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          tipo_racao: form.tipo_racao || null,
          suplemento: form.suplemento || null,
          silagem: form.silagem || null,
          nutriente_principal: form.nutriente_principal || null,
          consumo_diario: dailyIntake,
          observacoes_nutricao: form.observacoes_nutricao || null,
        }),
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok || !payload?.ok || !payload?.data) {
        throw new Error(payload?.error ?? payload?.reason ?? "Não foi possível salvar os dados nutricionais.");
      }

      const updatedLot = payload.data as EngordaLot;
      setLot(updatedLot);
      setForm(toEditorState(updatedLot));
      setSuccess("Dados nutricionais registrados.");
      router.refresh();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Falha ao salvar os dados nutricionais.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-[60vh] items-center justify-center bg-[#0F2A1A]">
        <p role="status" className="animate-pulse text-[#A7F3D0]/70">
          Consultando os dados reais do lote...
        </p>
      </main>
    );
  }

  if (!lot || !form) {
    return (
      <main className="flex min-h-[60vh] items-center justify-center bg-[#0F2A1A] p-6">
        <section className="max-w-xl rounded-2xl border border-red-400/30 bg-red-400/5 p-8 text-center">
          <h1 className="text-xl font-bold text-white">Dados do lote indisponíveis</h1>
          <p role="alert" className="mt-3 text-sm text-red-200">
            {loadError || "O lote não foi encontrado para o usuário autenticado."}
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => void loadLot()}
              className="rounded-xl border border-emerald-300/30 px-4 py-2 text-sm font-semibold text-emerald-100"
            >
              Tentar novamente
            </button>
            <button
              type="button"
              onClick={() => router.back()}
              className="rounded-xl bg-emerald-400 px-4 py-2 text-sm font-bold text-[#0F2A1A]"
            >
              Voltar
            </button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-[#0F2A1A] via-[#1A3F2A] to-[#0F2A1A] p-4 md:p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="rounded-2xl border border-[#34D399]/20 bg-gradient-to-br from-[#1A3F2A]/90 to-[#0F2A1A] p-6 shadow-xl">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-[#34D399]">
            Engorda · Registro nutricional
          </p>
          <h1 className="mt-2 text-2xl font-bold text-white">
            Dados nutricionais do lote: {lot.lote ?? lot.id.slice(0, 8)}
          </h1>
          <p className="mt-2 text-sm text-[#A7F3D0]/65">
            Esta tela registra os dados informados na propriedade. Não estima exigências, não prescreve doses e não substitui uma análise nutricional.
          </p>
        </header>

        <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="rounded-xl border border-[#34D399]/10 bg-[#1A3F2A]/60 p-4">
            <p className="text-xs text-[#A7F3D0]/50">Peso inicial cadastrado</p>
            <p className="mt-1 text-xl font-bold text-white">{displayNumber(lot.peso_inicial, 1, " kg")}</p>
          </div>
          <div className="rounded-xl border border-[#34D399]/10 bg-[#1A3F2A]/60 p-4">
            <p className="text-xs text-[#A7F3D0]/50">Peso final cadastrado</p>
            <p className="mt-1 text-xl font-bold text-white">{displayNumber(lot.peso_final, 1, " kg")}</p>
          </div>
          <div className="rounded-xl border border-[#34D399]/10 bg-[#1A3F2A]/60 p-4">
            <p className="text-xs text-[#A7F3D0]/50">GMD informado</p>
            <p className="mt-1 text-xl font-bold text-white">{displayNumber(lot.gmd, 3, " kg/dia")}</p>
          </div>
          <div className="rounded-xl border border-[#34D399]/10 bg-[#1A3F2A]/60 p-4">
            <p className="text-xs text-[#A7F3D0]/50">Custo alimentar informado</p>
            <p className="mt-1 text-xl font-bold text-white">
              {lot.custo_alimentar_dia == null ? "—" : `R$ ${displayNumber(lot.custo_alimentar_dia, 2)}`}
            </p>
          </div>
        </section>

        <form onSubmit={handleSubmit} className="space-y-6">
          <section className="rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 p-6">
            <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-white">
              <span className="text-[#34D399]">🌱</span>
              Registro de dieta e suplementação
            </h2>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="tipo-racao" className="text-sm text-[#A7F3D0]/70">Alimento/concentrado principal</label>
                <input
                  id="tipo-racao"
                  value={form.tipo_racao ?? ""}
                  onChange={(event) => updateField("tipo_racao", event.target.value)}
                  maxLength={160}
                  className="mt-1 w-full rounded-xl border border-[#34D399]/20 bg-[#0F2A1A]/70 p-3 text-white"
                  placeholder="Informe o alimento ou concentrado"
                />
              </div>
              <div>
                <label htmlFor="suplemento" className="text-sm text-[#A7F3D0]/70">Suplemento utilizado</label>
                <input
                  id="suplemento"
                  value={form.suplemento ?? ""}
                  onChange={(event) => updateField("suplemento", event.target.value)}
                  maxLength={160}
                  className="mt-1 w-full rounded-xl border border-[#34D399]/20 bg-[#0F2A1A]/70 p-3 text-white"
                  placeholder="Nome comercial ou formulação"
                />
              </div>
              <div>
                <label htmlFor="silagem" className="text-sm text-[#A7F3D0]/70">Volumoso/silagem</label>
                <input
                  id="silagem"
                  value={form.silagem ?? ""}
                  onChange={(event) => updateField("silagem", event.target.value)}
                  maxLength={160}
                  className="mt-1 w-full rounded-xl border border-[#34D399]/20 bg-[#0F2A1A]/70 p-3 text-white"
                  placeholder="Tipo de volumoso informado"
                />
              </div>
              <div>
                <label htmlFor="nutriente" className="text-sm text-[#A7F3D0]/70">Objetivo nutricional informado</label>
                <input
                  id="nutriente"
                  value={form.nutriente_principal ?? ""}
                  onChange={(event) => updateField("nutriente_principal", event.target.value)}
                  maxLength={160}
                  className="mt-1 w-full rounded-xl border border-[#34D399]/20 bg-[#0F2A1A]/70 p-3 text-white"
                  placeholder="Ex.: proteína, energia, fibra"
                />
              </div>
              <div className="md:col-span-2">
                <label htmlFor="consumo-diario" className="text-sm text-[#A7F3D0]/70">
                  Consumo diário informado (valor numérico)
                </label>
                <input
                  id="consumo-diario"
                  type="number"
                  min="0"
                  step="0.001"
                  value={form.consumo_diario ?? ""}
                  onChange={(event) => updateField("consumo_diario", event.target.value === "" ? null : event.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#34D399]/20 bg-[#0F2A1A]/70 p-3 text-white"
                  placeholder="Informe o valor observado"
                />
                <p className="mt-1 text-xs text-[#A7F3D0]/45">
                  A unidade deste campo legado não está normalizada no banco. Registre a unidade e a base (matéria natural ou matéria seca) nas observações.
                </p>
              </div>
              <div className="md:col-span-2">
                <label htmlFor="observacoes" className="text-sm text-[#A7F3D0]/70">Observações e evidências</label>
                <textarea
                  id="observacoes"
                  rows={4}
                  maxLength={4000}
                  value={form.observacoes_nutricao ?? ""}
                  onChange={(event) => updateField("observacoes_nutricao", event.target.value)}
                  className="mt-1 w-full resize-y rounded-xl border border-[#34D399]/20 bg-[#0F2A1A]/70 p-3 text-white"
                  placeholder="Informe análise bromatológica, lote do produto, garantia do rótulo, consumo observado, data e responsável pela medição."
                />
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-amber-300/20 bg-amber-300/5 p-5">
            <h2 className="font-bold text-amber-100">Análise zootécnica ainda não calculada</h2>
            <p className="mt-2 text-sm leading-relaxed text-amber-50/75">
              Não há prescrição automática nesta tela. A NURA Nutrição organiza o contexto e pode apontar dados faltantes; cálculos de exigências e suplementação dependem de peso, categoria, grupo genético, objetivo de ganho, oferta e análise do volumoso, rótulo do suplemento e consumo efetivamente medido.
            </p>
            <Link
              href="/dashboard/engorda/nutricao"
              className="mt-4 inline-flex rounded-xl border border-emerald-300/30 bg-emerald-300/10 px-4 py-2 text-sm font-bold text-emerald-100 transition hover:bg-emerald-300/20"
            >
              Abrir NURA Nutrição
            </Link>
          </section>

          {loadError ? <p role="alert" className="text-sm text-red-200">{loadError}</p> : null}
          {saveError ? <p role="alert" className="text-sm text-red-200">{saveError}</p> : null}
          {success ? <p role="status" className="rounded-xl border border-emerald-300/20 bg-emerald-300/10 p-3 text-sm text-emerald-100">{success}</p> : null}

          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-gradient-to-r from-[#34D399] to-[#10B981] px-6 py-3 font-bold text-[#0F2A1A] shadow-lg shadow-[#34D399]/20 transition disabled:cursor-wait disabled:opacity-50"
            >
              {saving ? "Salvando..." : "Salvar dados informados"}
            </button>
            <button
              type="button"
              onClick={() => router.back()}
              className="rounded-xl border border-[#34D399]/20 px-6 py-3 text-[#A7F3D0]/80 transition hover:bg-[#34D399]/10"
            >
              Cancelar
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
