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
    if (new URL(request.url).searchParams.get("contexto") === "1") {
      const r = registros?.[0];
      if (ids.length !== 1 || !r || r.engorda_id !== ids[0]) return json({erro:"Apuração indisponível."},404);
      const vinculos = await db.from("engorda_animais").select("animal_id,piquete_origem_id,data_entrada,data_saida")
        .eq("user_id",userId).eq("engorda_id",ids[0]).lte("data_entrada",r.data_abate).limit(101);
      if (vinculos.error || !vinculos.data?.length || vinculos.data.length>100)
        return json({erro:"Sem histórico completo nesta consulta. Confira o Dossiê."},422);
      const rows=vinculos.data;
      const animais=[...new Set(rows.map(x=>x.animal_id))];
      const piquetes=[...new Set(rows.map(x=>x.piquete_origem_id).filter(Boolean))];
      const [rebanho,pasto,dietas,fin]=await Promise.all([
        db.from("animais").select("raca").eq("user_id",userId).in("id",animais),
        piquetes.length ? db.from("piquetes").select("nome").eq("user_id",userId).in("id",piquetes) : {data:[]},
        db.from("nutricao_aplicacoes").select("animal_id,data_inicio,data_fim").eq("owner_id",userId)
          .in("animal_id",animais).lte("data_inicio",r.data_abate).limit(501),
        db.from("eventos_financeiros").select("id",{head:true,count:"exact"}).eq("user_id",userId)
          .eq("lote_id",ids[0]).lte("data_evento",r.data_abate)
      ]);
      const aplicacoes=dietas.data;
      return json({referencia:r.referencia,data:r.data_abate,animais:animais.length,
        racas:[...new Set(rebanho.data?.map(x=>x.raca).filter(Boolean))],
        piquetes:pasto.data?.map(x=>x.nome).filter(Boolean)??[],
        nutricao:!aplicacoes||aplicacoes.length>500?null:aplicacoes.filter(d=>rows.some(x=>
          x.animal_id===d.animal_id && d.data_inicio<=(x.data_saida||r.data_abate) &&
          (d.data_fim||r.data_abate)>=x.data_entrada)).length,
        eventos:fin.error?null:fin.count});
    }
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
