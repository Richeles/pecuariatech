import { cookies, headers } from "next/headers";
import type { OfertaComercial } from "@/app/lib/planos/ofertas-comerciais";
import { consultarOfertasComerciais } from "@/app/services/planos/consultarOfertasComerciais";

export const dynamic = "force-dynamic";

type Plano = {
  id: string;
  codigo: string;
  nome: string;
  nivel: number;
  ativo: boolean;
};

function moeda(valor: number | null) {
  if (typeof valor !== "number" || !Number.isFinite(valor)) return "—";

  return valor.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function CelulaPreco({ oferta }: { oferta?: OfertaComercial }) {
  return (
    <td className="border-b p-3 text-right">
      {oferta?.promocao && (
        <span className="block text-xs text-gray-500 line-through">
          {moeda(oferta.precoBaseCentavos / 100)}
        </span>
      )}
      {moeda(oferta ? oferta.precoFinalCentavos / 100 : null)}
    </td>
  );
}

export default async function AdminPlanosPage() {
  try {
    const cookieStore = await cookies();
    const headerStore = await headers();

    const host =
      headerStore.get("x-forwarded-host")?.split(",")[0].trim() ??
      headerStore.get("host");

    if (!host) throw new Error("request_host_missing");

    const forwardedProtocol =
      headerStore.get("x-forwarded-proto")?.split(",")[0].trim();

    const protocol =
      forwardedProtocol ||
      (host.includes("localhost") || host.includes("127.0.0.1")
        ? "http"
        : "https");

    const url = new URL("/api/admin/planos", `${protocol}://${host}`);

    const res = await fetch(url, {
      headers: {
        cookie: cookieStore
          .getAll()
          .map((item) => `${item.name}=${item.value}`)
          .join("; "),
        Accept: "application/json",
      },
      cache: "no-store",
    });

    if (!res.ok) {
      throw new Error(`plans_api_http_${res.status}`);
    }

    const planos: Plano[] = await res.json();
    const ofertas = await consultarOfertasComerciais();

    return (
      <main className="mx-auto max-w-7xl space-y-6 p-6 sm:p-8">
        <header>
          <h1 className="text-2xl font-bold text-[#173222]">
            Planos e preços
          </h1>
          <p className="mt-2 text-sm text-gray-600">
            Catálogo comercial oficial e valores por periodicidade.
          </p>
        </header>

        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="border-b p-3 text-left">Plano</th>
                <th className="border-b p-3 text-left">Código</th>
                <th className="border-b p-3 text-left">Nível</th>
                <th className="border-b p-3 text-right">Mensal</th>
                <th className="border-b p-3 text-right">Trimestral</th>
                <th className="border-b p-3 text-right">Anual</th>
                <th className="border-b p-3 text-center">Ativo</th>
              </tr>
            </thead>
            <tbody>
              {planos.map((plano) => (
                <tr key={plano.id} className="hover:bg-gray-50">
                  <td className="border-b p-3 font-semibold">{plano.nome}</td>
                  <td className="border-b p-3">{plano.codigo}</td>
                  <td className="border-b p-3">{plano.nivel}</td>
                  <CelulaPreco oferta={ofertas[plano.codigo]?.mensal} />
                  <CelulaPreco oferta={ofertas[plano.codigo]?.trimestral} />
                  <CelulaPreco oferta={ofertas[plano.codigo]?.anual} />
                  <td className="border-b p-3 text-center">
                    {plano.ativo ? "Sim" : "Não"}
                  </td>
                </tr>
              ))}
              {planos.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-gray-500">
                    Nenhum plano cadastrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </main>
    );
  } catch (error) {
    console.error("[ADMIN_PLANOS][PAGE]", error);

    return (
      <main className="p-8">
        <h1 className="text-xl font-bold text-red-700">
          Erro ao carregar planos
        </h1>
        <p className="mt-2 text-sm text-gray-600">
          A consulta administrativa do catálogo não foi concluída.
        </p>
      </main>
    );
  }
}
