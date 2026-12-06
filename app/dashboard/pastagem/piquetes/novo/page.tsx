"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Loader2, Save, AlertCircle, Leaf } from "lucide-react";

type Pastagem = {
  id: string;
  nome: string;
};

type FormState = {
  pastagem_id: string;
  numero: string;
  nome: string;
  area_ha: string;
  tipo_pasto: string;
  capacidade_ua: string;
  status: string;
};

const initialForm: FormState = {
  pastagem_id: "",
  numero: "",
  nome: "",
  area_ha: "",
  tipo_pasto: "",
  capacidade_ua: "",
  status: "disponivel",
};

const inputClass =
  "w-full rounded-xl border border-[#34D399]/20 bg-[#0F2A1A]/70 px-4 py-3 text-white placeholder-[#A7F3D0]/30 focus:outline-none focus:ring-2 focus:ring-[#34D399]/50";

export default function NovoPiquete() {
  const router = useRouter();

  const [pastagens, setPastagens] = useState<Pastagem[]>([]);
  const [form, setForm] = useState<FormState>(initialForm);
  const [loadingPastagens, setLoadingPastagens] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadPastagens() {
      try {
        const res = await fetch("/api/pastagem/piquetes", {
          cache: "no-store",
          credentials: "include",
        });

        const json = await res.json().catch(() => null);

        if (!res.ok || !json?.ok) {
          throw new Error(json?.error || "Não foi possível carregar as pastagens.");
        }

        if (active) {
          const rows = Array.isArray(json.data?.pastagens)
            ? json.data.pastagens
            : [];

          setPastagens(rows);

          if (rows.length === 1) {
            setForm((prev) => ({
              ...prev,
              pastagem_id: rows[0].id,
            }));
          }
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Falha ao consultar as pastagens."
          );
        }
      } finally {
        if (active) setLoadingPastagens(false);
      }
    }

    loadPastagens();

    return () => {
      active = false;
    };
  }, []);

  function change(
    event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) {
    const { name, value } = event.target;

    setForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setSaving(true);
    setError(null);

    try {
      if (!form.pastagem_id) {
        throw new Error("Selecione a pastagem do piquete.");
      }

      const payload = {
        pastagem_id: form.pastagem_id,
        numero: Number(form.numero),
        nome: form.nome.trim(),
        area_ha: Number(form.area_ha),
        tipo_pasto: form.tipo_pasto.trim() || null,
        capacidade_ua: form.capacidade_ua
          ? Number(form.capacidade_ua)
          : null,
        status: form.status,
      };

      const res = await fetch("/api/pastagem/piquetes", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const json = await res.json().catch(() => null);

      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || "Não foi possível cadastrar o piquete.");
      }

      router.push("/dashboard/pastagem");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Falha ao cadastrar piquete."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0F2A1A] via-[#1A3F2A] to-[#0F2A1A] p-4 md:p-10">
      <div className="mx-auto max-w-5xl">
        <button
          type="button"
          onClick={() => router.back()}
          className="mb-6 inline-flex items-center gap-2 text-[#A7F3D0]/60 transition hover:text-[#A7F3D0]"
        >
          <ArrowLeft className="h-5 w-5" />
          Voltar
        </button>

        <header className="mb-8">
          <div className="inline-flex rounded-full border border-emerald-400/20 bg-emerald-500/10 px-4 py-1.5 text-xs font-black tracking-[0.25em] text-emerald-200">
            ULTRA BIOLOGICAL COGNITIVE RUNTIME
          </div>

          <h1 className="mt-4 flex items-center gap-3 text-3xl font-black text-white md:text-4xl">
            <span className="rounded-2xl bg-[#34D399]/20 p-3">
              <Leaf className="h-8 w-8 text-[#34D399]" />
            </span>
            Cadastro Operacional de Piquete
          </h1>

          <p className="mt-3 text-lg text-[#A7F3D0]/60">
            Identificação, área, forragem e capacidade operacional.
          </p>
        </header>

        <section className="rounded-3xl border border-[#34D399]/20 bg-[#1A3F2A]/80 p-6 shadow-2xl shadow-[#34D399]/5 backdrop-blur-sm md:p-10">
          {error && (
            <div className="mb-6 flex items-start gap-3 rounded-xl border border-red-400/20 bg-red-400/10 p-4 text-sm text-red-300">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
              {error}
            </div>
          )}

          {loadingPastagens ? (
            <div className="p-8 text-center text-[#A7F3D0]/60">
              Carregando pastagens cadastradas...
            </div>
          ) : pastagens.length === 0 ? (
            <div className="rounded-2xl border border-yellow-400/20 bg-yellow-400/5 p-6">
              <h2 className="font-bold text-yellow-200">
                Nenhuma pastagem cadastrada nesta conta
              </h2>
              <p className="mt-2 text-sm text-[#A7F3D0]/70">
                O cadastro de piquetes permanece disponível. Primeiro cadastre
                a pastagem de destino; depois volte para registrar seus piquetes
                com o vínculo correto.
              </p>
              <Link
                href="/dashboard/pastagem/novo"
                className="mt-5 inline-flex items-center justify-center rounded-xl bg-[#34D399] px-5 py-3 font-black text-[#0F2A1A] transition hover:brightness-110"
              >
                + Cadastrar primeira pastagem
              </Link>
              <Link
                href="/dashboard/pastagem"
                className="ml-3 mt-5 inline-flex items-center justify-center rounded-xl border border-[#34D399]/30 px-5 py-3 font-bold text-[#A7F3D0] transition hover:bg-[#34D399]/10"
              >
                Voltar para Pastagem
              </Link>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-6">
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className="md:col-span-2">
                  <label className="mb-2 block text-sm font-semibold text-[#A7F3D0]/80">
                    Pastagem vinculada *
                  </label>
                  <select
                    name="pastagem_id"
                    value={form.pastagem_id}
                    onChange={change}
                    className={inputClass}
                    required
                  >
                    <option value="">Selecione uma pastagem</option>
                    {pastagens.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.nome}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-[#A7F3D0]/80">
                    Número do piquete *
                  </label>
                  <input
                    type="number"
                    name="numero"
                    min="1"
                    step="1"
                    value={form.numero}
                    onChange={change}
                    className={inputClass}
                    placeholder="Ex.: 01"
                    required
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-[#A7F3D0]/80">
                    Nome / identificação *
                  </label>
                  <input
                    name="nome"
                    value={form.nome}
                    onChange={change}
                    className={inputClass}
                    placeholder="Ex.: Piquete Norte"
                    maxLength={120}
                    required
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-[#A7F3D0]/80">
                    Área (hectares) *
                  </label>
                  <input
                    type="number"
                    name="area_ha"
                    min="0.01"
                    step="0.01"
                    value={form.area_ha}
                    onChange={change}
                    className={inputClass}
                    placeholder="Ex.: 25,5"
                    required
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-[#A7F3D0]/80">
                    Tipo de forragem
                  </label>
                  <input
                    name="tipo_pasto"
                    value={form.tipo_pasto}
                    onChange={change}
                    className={inputClass}
                    placeholder="Ex.: Brachiaria"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-[#A7F3D0]/80">
                    Capacidade cadastrada (UA)
                  </label>
                  <input
                    type="number"
                    name="capacidade_ua"
                    min="0"
                    step="0.01"
                    value={form.capacidade_ua}
                    onChange={change}
                    className={inputClass}
                    placeholder="Opcional"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-[#A7F3D0]/80">
                    Status operacional
                  </label>
                  <select
                    name="status"
                    value={form.status}
                    onChange={change}
                    className={inputClass}
                  >
                    <option value="disponivel">Disponível</option>
                    <option value="ocupado">Ocupado</option>
                    <option value="em_manutencao">Em manutenção</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-col justify-between gap-4 border-t border-[#34D399]/10 pt-6 md:flex-row md:items-center">
                <p className="text-xs text-[#A7F3D0]/50">
                  Cadastro sem limite artificial de quantidade. O número deve
                  ser único dentro da pastagem selecionada.
                </p>

                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => router.back()}
                    className="rounded-xl border border-[#34D399]/20 px-5 py-3 font-bold text-[#A7F3D0]/70"
                  >
                    Cancelar
                  </button>

                  <button
                    type="submit"
                    disabled={saving || loadingPastagens || pastagens.length === 0}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#34D399] to-[#10B981] px-6 py-3 font-black text-[#0F2A1A] shadow-lg shadow-[#34D399]/20 transition hover:brightness-110 disabled:opacity-50"
                  >
                    {saving ? (
                      <>
                        <Loader2 className="h-5 w-5 animate-spin" />
                        Salvando...
                      </>
                    ) : (
                      <>
                        <Save className="h-5 w-5" />
                        Salvar Piquete
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}