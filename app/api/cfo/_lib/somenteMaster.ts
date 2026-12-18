import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";

// A DRE consolidada e a fila antiga de alertas não têm escopo por produtor.
// O monitor agendado e as rotas individuais têm autorizações próprias.
export function somenteMaster(executar: () => Promise<Response>) {
  return async (request: Request): Promise<Response> => {
    const negar = (status: number) => Response.json(
      { erro: "Acesso administrativo indisponível." },
      { status, headers: { "Cache-Control": "private, no-store" } },
    );
    try {
      const acesso = await requireAdminMaster();
      if (!acesso.authorized) return negar(acesso.status);
      if (request.method === "POST") {
        const origem = request.headers.get("origin");
        const site = request.headers.get("sec-fetch-site");
        if (origem !== new URL(request.url).origin || (site && site !== "same-origin")) {
          return negar(403);
        }
      }
      const resposta = await executar();
      resposta.headers.set("Cache-Control", "private, no-store");
      return resposta;
    } catch {
      return negar(500);
    }
  };
}
