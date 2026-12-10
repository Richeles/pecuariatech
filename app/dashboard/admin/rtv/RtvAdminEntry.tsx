"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

type CommissionSummary = {
  quantidade: number;
  comissao_bruta_total: number;
  ajustes_estorno_total: number;
  saldo_liquido_total: number;
  repasse_pendente: number;
  repasse_liberado: number;
  repasse_pago: number;
  repasse_suspenso: number;
};

const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export default function RtvAdminEntry() {
  const pathname = usePathname();
  const lang = pathname.startsWith("/es/") ? "es" : "pt";
  const [summary, setSummary] = useState<CommissionSummary | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function loadSummary() {
      try {
        const response = await fetch("/api/admin/rtv/vendas", {
          cache: "no-store",
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error("commission_summary_unavailable");
        }

        const body = await response.json();
        if (!controller.signal.aborted) {
          setSummary(body.resumo_comissoes ?? null);
        }
      } catch {
        if (!controller.signal.aborted) {
          setFailed(true);
        }
      }
    }

    void loadSummary();
    return () => controller.abort();
  }, []);

  const metrics = summary
    ? [
        { label: "Comissões geradas", value: summary.comissao_bruta_total },
        { label: "Aguardando repasse", value: summary.repasse_pendente },
        { label: "Liberadas para repasse", value: summary.repasse_liberado },
        { label: "Pagas aos RTVs", value: summary.repasse_pago },
        { label: "Ajustes de estorno", value: summary.ajustes_estorno_total },
        { label: "Saldo líquido", value: summary.saldo_liquido_total },
        { label: "Repasse suspenso", value: summary.repasse_suspenso },
      ]
    : [];

  return (
    <section className="rounded-3xl border border-[#b9cdbb] bg-[#dce7dc] p-8 shadow-sm">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="text-xs font-black uppercase tracking-[0.18em] text-[#398052]">
            Expansão comercial
          </div>
          <h2 className="mt-2 text-2xl font-black text-[#173222]">
            Equipe Comercial RTV
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#557564]">
            Cadastro de colaboradores, atribuição de produtores, acompanhamento de atividades e vínculo de vendas às assinaturas oficiais.
          </p>
        </div>
        <Link
          href={`/${lang}/dashboard/admin/rtv`}
          className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-xl bg-[#173222] px-6 py-3 text-sm font-bold text-white transition hover:bg-[#28553b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4f9b68]"
        >
          Gerenciar equipe RTV
        </Link>
      </div>

      <div className="mt-8 border-t border-[#e8eee9] pt-6">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h3 className="text-lg font-black text-[#173222]">Resumo de comissões RTV</h3>
            <p className="mt-1 text-xs text-[#557564]">
              Valores derivados das comissões registradas após confirmação de pagamento pelo Mercado Pago.
            </p>
          </div>
          {summary && (
            <span className="text-xs font-semibold text-[#557564]">
              {summary.quantidade} pagamento(s) com comissão registrada
            </span>
          )}
        </div>

        {summary ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {metrics.map((item) => (
              <div key={item.label} className="rounded-2xl border border-[#b9cdbb] bg-[#e3ece2] p-4">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#557564]">{item.label}</p>
                <p className="mt-2 text-xl font-black tabular-nums text-[#173222]">
                  {currency.format(Number(item.value) || 0)}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-4 rounded-xl border border-[#e8eee9] bg-[#e3ece2] px-4 py-3 text-sm text-[#557564]">
            {failed ? "Resumo de comissões indisponível no momento." : "Carregando resumo de comissões..."}
          </p>
        )}

        <p className="mt-3 text-[11px] text-[#718578]">
          Os ajustes de estorno são exibidos separadamente do valor bruto. O resumo não altera pagamentos nem libera repasses.
        </p>
      </div>
    </section>
  );
}
