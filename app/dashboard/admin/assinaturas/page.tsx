// app/dashboard/admin/assinaturas/page.tsx

import { cookies, headers } from "next/headers";

export const dynamic = "force-dynamic";

type Assinatura = {
  id: string;
  user_id: string;
  status: string;
  plano: string;
  nivel: number | null;
  valor_pago: number;
  data_inicio: string | null;
  data_fim: string | null;
  created_at: string | null;
  ultimo_pagamento_confirmado: {
    plano: string;
    periodo: string;
    valor: number | string;
    criado_em: string;
  } | null;
};

function moeda(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);
}

function formatDate(value: string | null, withTime = false) {
  if (!value) return "—";
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) return "—";

  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Cuiaba",
    ...(withTime
      ? { dateStyle: "short" as const, timeStyle: "short" as const }
      : { dateStyle: "short" as const }),
  }).format(parsed);
}

export default async function AdminAssinaturasPage() {
  const cookieStore = await cookies();
  const headerStore = await headers();
  const host =
    headerStore.get("x-forwarded-host") ??
    headerStore.get("host");
  const protocol =
    headerStore.get("x-forwarded-proto") ??
    (host?.includes("localhost") || host?.includes("127.0.0.1")
      ? "http"
      : "https");

  let res: Response;

  try {
    if (!host) {
      throw new Error("request_host_missing");
    }

    res = await fetch(`${protocol}://${host}/api/admin/assinaturas`, {
      headers: {
        cookie: cookieStore
          .getAll()
          .map((cookie) => `${cookie.name}=${cookie.value}`)
          .join("; "),
      },
      cache: "no-store",
    });
  } catch {
    return (
      <main className="p-8">
        <h1 className="text-xl font-bold">Erro ao carregar assinaturas</h1>
        <p className="mt-2 text-sm text-slate-600">
          Não foi possível consultar a API administrativa.
        </p>
      </main>
    );
  }

  if (!res.ok) {
    return (
      <main className="p-8">
        <h1 className="text-xl font-bold">Erro ao carregar assinaturas</h1>
        <p className="mt-2 text-sm text-slate-600">
          A API respondeu com status {res.status}. A leitura não foi apresentada como uma lista vazia.
        </p>
      </main>
    );
  }

  const data: Assinatura[] = await res.json();

  return (
    <main className="space-y-5 p-8">
      <div>
        <h1 className="text-2xl font-bold">Assinaturas (Admin)</h1>
        <p className="mt-1 text-sm text-slate-600">
          Registros atuais da fonte public.assinaturas.
        </p>
      </div>

      {data.length === 0 ? (
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          Nenhuma assinatura está registrada nesta fonte no momento. Isso não comprova ausência de pagamentos fora dela.
        </section>
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="min-w-[1280px] w-full text-sm">
            <thead>
              <tr className="border-b bg-slate-100">
                <th className="p-3 text-left">User ID</th>
                <th className="p-3 text-left">Plano</th>
                <th className="p-3 text-left">Nível</th>
                <th className="p-3 text-left">Valor</th>
                <th className="p-3 text-left">Status</th>
                <th className="p-3 text-left">Início</th>
                <th className="p-3 text-left">Fim</th>
                <th className="p-3 text-left">Criado em</th>
                <th className="p-3 text-left">Último pagamento confirmado</th>
              </tr>
            </thead>
            <tbody>
              {data.map((assinatura) => (
                <tr key={assinatura.id} className="border-b last:border-0">
                  <td className="p-3 font-mono text-xs">{assinatura.user_id}</td>
                  <td className="p-3">{assinatura.plano}</td>
                  <td className="p-3">{assinatura.nivel ?? "Não definido"}</td>
                  <td className="p-3">{moeda(assinatura.valor_pago)}</td>
                  <td className="p-3">{assinatura.status}</td>
                  <td className="p-3">{formatDate(assinatura.data_inicio)}</td>
                  <td className="p-3">{formatDate(assinatura.data_fim)}</td>
                  <td className="p-3">{formatDate(assinatura.created_at, true)}</td>
                  <td className="p-3">
                    {assinatura.ultimo_pagamento_confirmado ? (
                      <>
                        <p className="capitalize">
                          {assinatura.ultimo_pagamento_confirmado.plano.replaceAll("_", " ")}
                          {" · "}
                          {assinatura.ultimo_pagamento_confirmado.periodo}
                        </p>
                        <p>{moeda(Number(assinatura.ultimo_pagamento_confirmado.valor))}</p>
                        <p>{formatDate(assinatura.ultimo_pagamento_confirmado.criado_em, true)}</p>
                      </>
                    ) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
