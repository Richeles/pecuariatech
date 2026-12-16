import { createClient } from "@supabase/supabase-js";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { getStatusPlanoSSR } from "@/app/lib/getStatusPlanoSSR";
import { CAMPOS_APURACAO, UUID_LOTE, TIPOS_FOTO, validarApuracao, type ApuracaoCarcaca, type TipoFoto } from "@/app/lib/carcacas";

export const runtime = "nodejs";
const BUCKET = "engorda-carcacas-privado";

function json(data: object, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function contexto(request: Request) {
  const acesso = await requireNonRtvOperationalAccess();
  if (acesso.allowed === false) return json({ erro: "Entre com uma conta autorizada." }, acesso.status);
  if (acesso.actor !== "admin_master") {
    const status = await getStatusPlanoSSR(request);
    if (status.degraded) return json({ erro: "Não foi possível verificar o plano." }, 503);
    if (!status.ativo || status.plano !== "premium_dominus") {
      return json({ erro: "Disponível para Dominus 360° e Admin Master." }, 403);
    }
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return json({ erro: "Consulta temporariamente indisponível." }, 503);
  return { db: createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }), userId: acesso.userId };
}

export async function GET(request: Request) {
  try {
    const ctx = await contexto(request);
    if (ctx instanceof Response) return ctx;
    const { db, userId } = ctx;
    const ids = new URL(request.url).searchParams.getAll("lote");
    if (ids.length > 3 || ids.some(id => !UUID_LOTE.test(id))) return json({ erro: "Selecione até três lotes válidos." }, 400);
    const { data: lotes, error } = await db.from("engorda").select("id,lote").eq("user_id", userId)
      .order("data_inicio", { ascending: false }).order("id");
    if (error) throw error;
    if (ids.some(id => !lotes.some(lote => lote.id === id))) return json({ erro: "Lote indisponível." }, 404);
    if (!ids.length) return json({ lotes, registros: [], fotos: {} });

    const { data: registros, error: erroRegistros } = await db.from("engorda_apuracao_carcacas")
      .select(CAMPOS_APURACAO).eq("user_id", userId).in("engorda_id", ids);
    if (erroRegistros) throw erroRegistros;
    const storage = db.storage.from(BUCKET);
    const fotos = await Promise.all(ids.map(async id => {
      const pasta = userId + "/" + id;
      const lista = await storage.list(pasta, { limit: 2 });
      if (lista.error) return [id, { erro: true }];
      const caminhos = TIPOS_FOTO.filter(tipo => lista.data.some(f => f.name === tipo + ".jpg"))
        .map(tipo => pasta + "/" + tipo + ".jpg");
      if (!caminhos.length) return [id, {}];
      const urls = await storage.createSignedUrls(caminhos, 600);
      if (urls.error || urls.data.some(item => !item.signedUrl)) return [id, { erro: true }];
      return [id, Object.fromEntries(urls.data.map(item => [
        item.path?.split("/").pop()?.replace(".jpg", ""), item.signedUrl,
      ]))];
    }));
    return json({ lotes, registros, fotos: Object.fromEntries(fotos) });
  } catch {
    return json({ erro: "A consulta do Meat Intelligence está temporariamente indisponível." }, 503);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await contexto(request);
    if (ctx instanceof Response) return ctx;
    const { db, userId } = ctx;
    const contentType = request.headers.get("content-type") ?? "";
    const form = contentType.startsWith("multipart/form-data") ? await request.formData() : null;
    const apuracao: ApuracaoCarcaca | null = !form && contentType.startsWith("application/json")
      ? await request.json().catch(() => null) : null;
    const id = form?.get("lote") ?? apuracao?.engorda_id;
    if (typeof id !== "string" || !UUID_LOTE.test(id)) return json({ erro: "Informe um lote válido." }, 400);
    const lote = await db.from("engorda").select("id").eq("user_id", userId).eq("id", id).maybeSingle();
    if (lote.error) throw lote.error;
    if (!lote.data) return json({ erro: "Lote indisponível." }, 404);

    if (form) {
      const tipo = form.get("tipo") as TipoFoto;
      const imagem = form.get("foto");
      if (!TIPOS_FOTO.includes(tipo) || !(imagem instanceof File) || imagem.type !== "image/jpeg" ||
          imagem.size < 4 || imagem.size > 2 * 1024 * 1024) {
        return json({ erro: "Use uma foto JPEG de até 2 MB." }, 400);
      }
      const [primeiro, segundo, terceiro] = new Uint8Array(await imagem.slice(0, 3).arrayBuffer());
      if (primeiro !== 255 || segundo !== 216 || terceiro !== 255) {
        return json({ erro: "O conteúdo da foto não corresponde ao formato JPEG." }, 400);
      }
      const { error } = await db.storage.from(BUCKET).upload(userId + "/" + id + "/" + tipo + ".jpg", imagem,
        { upsert: true, contentType: "image/jpeg", cacheControl: "0" });
      if (error) throw error;
      return json({ ok: true });
    }

    if (!apuracao || !validarApuracao(apuracao)) {
      return json({ erro: "Confira as quantidades, a referência e os pesos. Use o mesmo grupo para peso vivo e de carcaça." }, 400);
    }
    const campos = CAMPOS_APURACAO.split(",") as (keyof ApuracaoCarcaca)[];
    const dados = Object.fromEntries(campos.map(chave => [chave, apuracao[chave]]));
    const { error } = await db.from("engorda_apuracao_carcacas").upsert({
      ...dados, user_id: userId, atualizado_em: new Date().toISOString(),
    }, { onConflict: "user_id,engorda_id" });
    if (error) throw error;
    return json({ ok: true });
  } catch {
    return json({ erro: "Não foi possível salvar o registro ou a foto." }, 503);
  }
}
