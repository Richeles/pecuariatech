"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Loader2, Save, AlertCircle } from "lucide-react";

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

const inputClass =
  "w-full rounded-xl border border-[#34D399]/20 bg-[#0F2A1A]/70 px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-[#34D399]/50";

export default function EditarPiquete() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id = String(params.id ?? "");

  const [pastagens, setPastagens] = useState<Pastagem[]>([]);
  const [form, setForm] = useState<FormState>({
    pastagem_id: "",
    numero: "",
    nome: "",
    area_ha: "",
    tipo_pasto: "",
    capacidade_ua: "",
    status: "disponivel",
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [targetUserId, setTargetUserId] = useState("");

  useEffect(() => {
    let active = true;
    const selectedUserId =
      new URLSearchParams(window.location.search).get("user_id") ?? "";
    setTargetUserId(selectedUserId);
    const tenantQuery = selectedUserId
      ? `?user_id=${encodeURIComponent(selectedUserId)}`
      : "";

    async function load() {
      setLoading(true);
      setError(null);

      try {
        const [piqueteRes, listRes] = await Promise.all([
          fetch(`/api/pastagem/piquetes/${encodeURIComponent(id)}${tenantQuery}`, {
            cache: "no-store",
            credentials: "include",
          }),
          fetch(`/api/pastagem/piquetes${tenantQuery}`, {
            cache: "no-store",
            credentials: "include",
          }),
        ]);

        const [piqueteJson, listJson] = await Promise.all([
          piqueteRes.json().catch(() => null),
          listRes.json().catch(() => null),
        ]);

        if (!piqueteRes.ok || !piqueteJson?.ok) {
          throw new Error(piqueteJson?.error || "Não foi possível carregar o piquete.");
        }

        if (!listRes.ok || !listJson?.ok) {
          throw new Error(listJson?.error || "Não foi possível carregar as pastagens.");
        }

        if (!active) return;

        const row = piqueteJson.data;

        setPastagens(
          Array.isArray(listJson.data?.pastagens)
            ? listJson.data.pastagens
            : []
        );

        setForm({
          pastagem_id: row.pastagem_id ?? "",
          numero: String(row.numero ?? ""),
          nome: row.nome ?? "",
          area_ha: String(row.area_ha ?? ""),
          tipo_pasto: row.tipo_pasto ?? "",
          capacidade_ua:
            row.capacidade_ua == null ? "" : String(row.capacidade_ua),
          status: row.status ?? "disponivel",
        });
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Falha ao carregar o piquete."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    if (id) load();

    return () => {
      active = false;
    };
  }, [id]);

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
      const res = await fetch(`/api/pastagem/piquetes/${encodeURIComponent(id)}`, {
        method: "PUT",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...(targetUserId ? { user_id: targetUserId } : {}),
          pastagem_id: form.pastagem_id,
          numero: Number(form.numero),
          nome: form.nome.trim(),
          area_ha: Number(form.area_ha),
          tipo_pasto: form.tipo_pasto.trim() || null,
          capacidade_ua: form.capacidade_ua
            ? Number(form.capacidade_ua)
            : null,
          status: form.status,
        }),
      });

      const json = await res.json().catch(() => null);

      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || "Não foi possível atualizar o piquete.");
      }

      router.push(
        targetUserId
          ? `/dashboard/pastagem?user_id=${encodeURIComponent(targetUserId)}`
          : "/dashboard/pastagem"
      );
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Falha ao salvar as alterações."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0F2A1A] via-[#1A3F2A] to-[#0F2A1A] p-4 md:p-10">
      <div className="mx-auto max-w-3xl">
        <button
          type="button"
          onClick={() => router.back()}
          className="mb-6 inline-flex items-center gap-2 text-[#A7F3D0]/60 hover:text-[#A7F3D0]"
        >
          <ArrowLeft className="h-5 w-5" />
          Voltar
        </button>

        <section className="rounded-3xl border border-[#34D399]/20 bg-[#1A3F2A]/80 p-6 shadow-2xl md:p-10">
          <div className="mb-7">
            <div className="text-xs font-black tracking-[0.25em] text-emerald-200">
              GOVERNANÇA OPERACIONAL 360°
            </div>
            <h1 className="mt-3 text-3xl font-black text-white">
              Editar Piquete
            </h1>
            <p className="mt-2 text-sm text-[#A7F3D0]/60">
              Atualize os dados e o vínculo operacional.
            </p>
          </div>

          {error && (
            <div className="mb-5 flex gap-2 rounded-xl border border-red-400/20 bg-red-400/10 p-4 text-sm text-red-300">
              <AlertCircle className="h-5 w-5 shrink-0" />
              {error}
            </div>
          )}

          {loading ? (
            <div className="p-8 text-center text-[#A7F3D0]/60">
              Carregando dados...
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-5">
              <div>
                <label className="mb-2 block text-sm text-[#A7F3D0]/80">
                  Pastagem vinculada *
                </label>
                <select
                  name="pastagem_id"
                  value={form.pastagem_id}
                  onChange={change}
                  className={inputClass}
                  required
                >
                  <option value="">Selecione</option>
                  {pastagens.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.nome}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <div>
                  <label className="mb-2 block text-sm text-[#A7F3D0]/80">
                    Número *
                  </label>
                  <input
                    type="number"
                    name="numero"
                    min="1"
                    step="1"
                    value={form.numero}
                    onChange={change}
                    className={inputClass}
                    required
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm text-[#A7F3D0]/80">
                    Nome *
                  </label>
                  <input
                    name="nome"
                    value={form.nome}
                    onChange={change}
                    className={inputClass}
                    required
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm text-[#A7F3D0]/80">
                    Área (ha) *
                  </label>
                  <input
                    type="number"
                    name="area_ha"
                    min="0.01"
                    step="0.01"
                    value={form.area_ha}
                    onChange={change}
                    className={inputClass}
                    required
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm text-[#A7F3D0]/80">
                    Tipo de forragem
                  </label>
                  <input
                    name="tipo_pasto"
                    value={form.tipo_pasto}
                    onChange={change}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm text-[#A7F3D0]/80">
                    Capacidade (UA)
                  </label>
                  <input
                    type="number"
                    name="capacidade_ua"
                    min="0"
                    step="0.01"
                    value={form.capacidade_ua}
                    onChange={change}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm text-[#A7F3D0]/80">
                    Status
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

              <div className="flex flex-col gap-3 border-t border-[#34D399]/10 pt-5 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => router.back()}
                  className="rounded-xl border border-[#34D399]/20 px-5 py-3 font-bold text-[#A7F3D0]/70"
                >
                  Cancelar
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#34D399] to-[#10B981] px-6 py-3 font-black text-[#0F2A1A] disabled:opacity-50"
                >
                  {saving ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" />
                      Salvando...
                    </>
                  ) : (
                    <>
                      <Save className="h-5 w-5" />
                      Salvar alterações
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}