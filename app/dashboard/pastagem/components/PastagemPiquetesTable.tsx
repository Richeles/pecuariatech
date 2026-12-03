"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Piquete = {
  id: string;
  numero: number | null;
  nome: string;
  pastagem_id: string;
  area_ha: number | string;
  tipo_pasto: string | null;
  capacidade_ua: number | string | null;
  status: string;
};

type Pastagem = {
  id: string;
  nome: string;
};

type Props = {
  piquetes: Piquete[];
  pastagens: Pastagem[];
  loading: boolean;
  onRefresh?: () => void;
  targetUserId?: string;
};

function formatNumber(value: unknown, digits = 1) {
  const number = Number(value);

  if (!Number.isFinite(number)) return "—";

  return number.toLocaleString("pt-BR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function statusLabel(value: string) {
  const status = String(value ?? "").toLowerCase();

  if (status.includes("ocup")) return "Ocupado";
  if (status.includes("manut")) return "Em manutenção";
  if (status.includes("dispon")) return "Disponível";
  if (status.includes("ativo")) return "Ativo";

  return value || "Não informado";
}

function statusClass(value: string) {
  const status = String(value ?? "").toLowerCase();

  if (status.includes("ocup")) {
    return "border-yellow-400/30 bg-yellow-400/10 text-yellow-300";
  }

  if (status.includes("manut")) {
    return "border-orange-400/30 bg-orange-400/10 text-orange-300";
  }

  return "border-emerald-400/30 bg-emerald-400/10 text-emerald-300";
}

export default function PastagemPiquetesTable({
  piquetes,
  pastagens,
  loading,
  onRefresh,
  targetUserId = "",
}: Props) {
  const tenantQuery = targetUserId
    ? `?user_id=${encodeURIComponent(targetUserId)}`
    : "";
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pastureNames = useMemo(
    () => new Map(pastagens.map((item) => [item.id, item.nome])),
    [pastagens]
  );

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();

    if (!term) return piquetes;

    return piquetes.filter((item) => {
      const text = [
        item.numero,
        item.nome,
        item.tipo_pasto,
        item.status,
        pastureNames.get(item.pastagem_id),
      ]
        .join(" ")
        .toLowerCase();

      return text.includes(term);
    });
  }, [piquetes, pastureNames, query]);

  async function excluirPiquete(id: string) {
    if (!window.confirm("Confirma a exclusão deste piquete?")) return;

    setDeleting(id);
    setError(null);

    try {
      const res = await fetch(`/api/pastagem/piquetes/${encodeURIComponent(id)}${tenantQuery}`, {
        method: "DELETE",
        credentials: "include",
      });

      const json = await res.json().catch(() => null);

      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || "Não foi possível excluir o piquete.");
      }

      onRefresh?.();
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Falha ao excluir o piquete."
      );
    } finally {
      setDeleting(null);
    }
  }

  return (
    <section className="overflow-hidden rounded-3xl border border-[#34D399]/10 bg-[#1A3F2A]/60 shadow-xl backdrop-blur-sm">
      <div className="flex flex-col gap-4 border-b border-[#34D399]/10 p-6 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="text-xs font-black tracking-[0.25em] text-[#A7F3D0]/50">
            GESTÃO OPERACIONAL
          </div>
          <h2 className="mt-2 text-xl font-bold text-white">
            Piquetes Inteligentes
          </h2>
          <p className="mt-1 text-sm text-[#A7F3D0]/40">
            Registros vinculados às pastagens da propriedade.
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar piquete, pastagem, status..."
            className="min-w-0 rounded-xl border border-[#34D399]/20 bg-[#0F2A1A]/70 px-4 py-3 text-sm text-white placeholder-[#A7F3D0]/40 focus:outline-none focus:ring-2 focus:ring-[#34D399]/60 sm:w-72"
          />

          <Link
            href={`/dashboard/pastagem/piquetes/novo${tenantQuery}`}
            className="rounded-xl border border-[#34D399]/30 bg-[#34D399]/10 px-4 py-3 text-center text-sm font-black text-[#34D399] transition hover:bg-[#34D399]/20"
          >
            + Cadastrar
          </Link>
        </div>
      </div>

      {error && (
        <div className="border-b border-red-500/20 bg-red-500/10 px-6 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="p-10 text-center text-sm text-[#A7F3D0]/60">
          Carregando registros operacionais...
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-10 text-center">
          <div className="text-lg font-bold text-white">
            {piquetes.length === 0
              ? "Nenhum piquete vinculado a esta conta."
              : "Nenhum resultado para a pesquisa."}
          </div>
          <p className="mt-2 text-sm text-[#A7F3D0]/50">
            Cadastre quantos piquetes forem necessários, vinculando cada
            registro à sua respectiva pastagem.
          </p>
          {piquetes.length === 0 && (
            <Link
              href={`/dashboard/pastagem/piquetes/novo${tenantQuery}`}
              className="mt-5 inline-flex rounded-xl bg-[#34D399] px-5 py-3 font-bold text-[#0F2A1A]"
            >
              Cadastrar primeiro piquete
            </Link>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-sm">
            <thead className="bg-[#0F2A1A]/50">
              <tr>
                {[
                  "Nº",
                  "Piquete",
                  "Pastagem",
                  "Área (ha)",
                  "Forragem",
                  "Capacidade (UA)",
                  "Status",
                  "Ações",
                ].map((heading) => (
                  <th
                    key={heading}
                    className="p-4 text-left text-xs font-black uppercase tracking-wider text-[#A7F3D0]/50"
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {filtered.map((item) => (
                <tr
                  key={item.id}
                  className="border-t border-[#34D399]/5 transition-colors hover:bg-[#34D399]/5"
                >
                  <td className="p-4 font-bold text-[#34D399]">
                    {item.numero ?? "—"}
                  </td>
                  <td className="p-4 font-bold text-white">{item.nome}</td>
                  <td className="p-4 text-[#A7F3D0]/70">
                    {pastureNames.get(item.pastagem_id) || "—"}
                  </td>
                  <td className="p-4 text-[#A7F3D0]/80">
                    {formatNumber(item.area_ha)}
                  </td>
                  <td className="p-4 text-[#A7F3D0]/70">
                    {item.tipo_pasto || "—"}
                  </td>
                  <td className="p-4 text-[#A7F3D0]/80">
                    {formatNumber(item.capacidade_ua)} UA
                  </td>
                  <td className="p-4">
                    <span
                      className={`inline-flex rounded-full border px-3 py-1 text-xs font-black ${statusClass(item.status)}`}
                    >
                      {statusLabel(item.status)}
                    </span>
                  </td>
                  <td className="p-4">
                    <div className="flex items-center gap-3">
                      <Link
                        href={`/dashboard/pastagem/${item.id}/editar${tenantQuery}`}
                        className="font-bold text-[#34D399] hover:text-emerald-200"
                      >
                        Editar
                      </Link>
                      <button
                        onClick={() => excluirPiquete(item.id)}
                        disabled={deleting === item.id}
                        className="font-bold text-red-300 hover:text-red-200 disabled:opacity-40"
                      >
                        {deleting === item.id ? "Excluindo..." : "Excluir"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="border-t border-[#34D399]/10 px-6 py-3 text-xs text-[#A7F3D0]/40">
        {loading ? "Consultando base de dados..." : `${filtered.length} registro(s) exibido(s)`}
      </div>
    </section>
  );
}