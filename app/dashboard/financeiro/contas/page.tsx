"use client";

import ContasBancarias from "../components/ContasBancarias";
import { useState, useEffect } from "react";
type Conta = { id: string; descricao: string; valor: number | string; tipo: string; vencimento: string; status: string | null };

export default function ContasPage() {
  const [contas, setContas] = useState<Conta[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [form, setForm] = useState({
    descricao: "",
    valor: "",
    tipo: "pagar",
    vencimento: "",
    fornecedor: "",
    cliente: "",
    status: "pendente",
  });

  useEffect(() => {
    carregarContas();
  }, []);

  async function carregarContas(offset = 0) {
    setLoading(true);
    setError("");
    try {
      const resp = await fetch("/api/financeiro/contas?offset=" + offset, { cache: "no-store" });
      const dados = await resp.json();
      if (!resp.ok || dados.ok !== true || !Array.isArray(dados.contas)) throw new Error();
      setContas(prev => offset === 0 ? dados.contas : [...prev, ...dados.contas]);
      setNextOffset(dados.next_offset ?? null);
    } catch {
      setError("Não foi possível carregar as contas. Confira a conexão e seu plano.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const resp = await fetch("/api/financeiro/contas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const dados = await resp.json();
      if (!resp.ok || dados.ok !== true) {
        setError(resp.status === 400 ? "Revise os campos informados." : "Gravação não confirmada. Atualize a lista antes de tentar novamente.");
        return;
      }
      setForm({ descricao: "", valor: "", tipo: "pagar", vencimento: "", fornecedor: "", cliente: "", status: "pendente" });
      await carregarContas();
    } catch {
      setError("Gravação não confirmada. Atualize a lista antes de tentar novamente.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0F2A1A] via-[#1A3F2A] to-[#0F2A1A] p-4 md:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        <h1 className="text-3xl font-bold text-white">📋 Contas a Pagar / Receber</h1>
        <p className="text-[#A7F3D0]/60">Gerencie seus compromissos financeiros e programe pagamentos.</p>

        <ContasBancarias />
        {error && <p role="alert" className="text-amber-200">{error}</p>}
        <button type="button" onClick={() => carregarContas()} disabled={loading || saving} className="text-[#34D399] disabled:opacity-50">Atualizar lista</button>
        <form onSubmit={handleSubmit} className="bg-[#1A3F2A]/60 p-6 rounded-2xl border border-[#34D399]/20 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <input
              placeholder="Descrição *"
              className="bg-[#0F2A1A]/70 border border-[#34D399]/20 rounded-xl p-3 text-white"
              value={form.descricao}
              onChange={(e) => setForm({ ...form, descricao: e.target.value })}
              required
            />
            <input
              type="number"
              step="0.01"
              min="0.01"
              placeholder="Valor (R$) *"
              className="bg-[#0F2A1A]/70 border border-[#34D399]/20 rounded-xl p-3 text-white"
              value={form.valor}
              onChange={(e) => setForm({ ...form, valor: e.target.value })}
              required
            />
            <select
              className="bg-[#0F2A1A]/70 border border-[#34D399]/20 rounded-xl p-3 text-white"
              value={form.tipo}
              onChange={(e) => setForm({ ...form, tipo: e.target.value })}
            >
              <option value="pagar">💰 Conta a Pagar</option>
              <option value="receber">📈 Conta a Receber</option>
            </select>
            <input
              type="date"
              className="bg-[#0F2A1A]/70 border border-[#34D399]/20 rounded-xl p-3 text-white"
              value={form.vencimento}
              onChange={(e) => setForm({ ...form, vencimento: e.target.value })}
              required
            />
            <input
              placeholder="Fornecedor (se pagar)"
              className="bg-[#0F2A1A]/70 border border-[#34D399]/20 rounded-xl p-3 text-white"
              value={form.fornecedor}
              onChange={(e) => setForm({ ...form, fornecedor: e.target.value })}
            />
            <input
              placeholder="Cliente (se receber)"
              className="bg-[#0F2A1A]/70 border border-[#34D399]/20 rounded-xl p-3 text-white"
              value={form.cliente}
              onChange={(e) => setForm({ ...form, cliente: e.target.value })}
            />
          </div>
          <button type="submit" disabled={saving || loading} className="px-6 py-3 rounded-xl bg-[#34D399] text-[#0F2A1A] font-bold hover:bg-[#10B981] transition">
            {saving ? "Salvando..." : "➕ Adicionar Lançamento"}
          </button>
        </form>

        <div className="overflow-x-auto rounded-2xl border border-[#34D399]/20 bg-[#1A3F2A]/60 p-4">
          <table className="w-full text-sm">
            <thead className="bg-[#0F2A1A]/50">
              <tr>
                <th className="p-3 text-left text-[#A7F3D0]/50">Vencimento</th>
                <th className="p-3 text-left text-[#A7F3D0]/50">Descrição</th>
                <th className="p-3 text-left text-[#A7F3D0]/50">Tipo</th>
                <th className="p-3 text-right text-[#A7F3D0]/50">Valor</th>
                <th className="p-3 text-left text-[#A7F3D0]/50">Status</th>
              </tr>
            </thead>
            <tbody>
              {contas.map((c) => (
                <tr key={c.id} className="border-t border-[#34D399]/10">
                  <td className="p-3 text-[#A7F3D0]/80">{c.vencimento.split("-").reverse().join("/")}</td>
                  <td className="p-3 text-[#A7F3D0]/80">{c.descricao}</td>
                  <td className="p-3 text-[#A7F3D0]/80">{c.tipo === "pagar" ? "💰 Pagar" : "📈 Receber"}</td>
                  <td className="p-3 text-right text-white">{new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(c.valor))}</td>
                  <td className="p-3">
                    <span className={`px-2 py-1 rounded-full text-xs ${c.status === "pago" ? "bg-green-500/20 text-green-400" : "bg-yellow-500/20 text-yellow-400"}`}>
                      {c.status || "pendente"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {loading && <p role="status" className="p-3 text-[#A7F3D0]">Carregando...</p>}
          {!loading && !error && contas.length === 0 && <p className="p-3 text-[#A7F3D0]">Nenhuma conta registrada.</p>}
          {nextOffset !== null && <button type="button" disabled={loading || saving} onClick={() => carregarContas(nextOffset)} className="p-3 text-[#34D399]">Carregar mais</button>}
        </div>
      </div>
    </div>
  );
}