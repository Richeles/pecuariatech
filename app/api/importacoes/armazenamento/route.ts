import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getStatusPlanoSSR } from "@/app/lib/getStatusPlanoSSR";
import { isCronRequestAuthorized } from "@/app/api/_lib/isCronRequestAuthorized";
import { ambientePilotoPermitido, autorizarPilotoArmazenamento } from "@/app/services/importacao/armazenamento/acesso";
import { carregarArmazenamentoB2 } from "@/app/services/importacao/armazenamento/b2";
import {
  DURACAO_CONCILIACAO_MS, DURACAO_ENVIO_MS, MAX_BYTES, partesParaConcluir, partesValidas, pedidoDePartes,
} from "@/app/services/importacao/armazenamento/partes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TABELA = "importacao_armazenamento_piloto";
const CAMPOS = "id,bytes,sha256,fase,criado_em,upload_id,versao";
const ID = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/;
const HASH = /^[a-f\d]{64}$/;
const TEMPO_PARA_CONCILIAR_RESERVA = 15 * 60 * 1000;

type Fase = "reservado" | "enviando" | "finalizando" | "armazenado" | "cancelando" | "excluindo" | "liberado";
type Sessao = {
  id: string;
  bytes: number;
  sha256: string;
  fase: Fase;
  criado_em: string;
  upload_id: string | null;
  versao: string | null;
};

class Falha extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

function json(body: object, status = 200) {
  return NextResponse.json(body, {
    status, headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
  });
}

function sessaoPublica({ id, bytes, sha256, fase, criado_em }: Sessao) {
  return { id, bytes, sha256, fase, criado_em };
}

async function contexto() {
  const auth = await autorizarPilotoArmazenamento();
  if (auth.allowed === false) {
    throw new Falha(auth.status === 404 ? "Piloto indisponível." : "Acesso operacional indisponível.", auth.status);
  }

  return { ...recursos(), ator: auth.actor, titular: auth.userId };
}

function recursos() {
  const b2 = carregarArmazenamentoB2();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!b2 || !url || !chave) throw new Falha("O armazenamento do piloto aguarda configuração.", 503);
  const db = createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });
  return { b2, db };
}

function operacoes(db: ReturnType<typeof recursos>["db"], titular: string) {

  async function ler(id: string) {
    const { data, error } = await db.from(TABELA).select(CAMPOS).eq("titular", titular).eq("id", id).maybeSingle();
    if (error) throw error;
    if (!data) throw new Falha("Envio não encontrado.", 404);
    return data as Sessao;
  }

  async function mudar(sessao: Sessao, fase: Fase, campos: Partial<Sessao> = {}) {
    const { data, error } = await db.from(TABELA).update({ ...campos, fase })
      .eq("titular", titular).eq("id", sessao.id).eq("fase", sessao.fase)
      .select(CAMPOS).maybeSingle();
    if (error) throw error;
    if (!data) throw new Falha("O envio mudou de etapa. Atualize a sessão antes de continuar.", 409);
    return data as Sessao;
  }

  return { ler, mudar };
}

function respostaDeErro(erro: unknown) {
  if (erro instanceof Falha) return json({ erro: erro.message }, erro.status);
  console.error("[PILOTO_B2]", erro instanceof Error ? erro.name : "falha_de_persistencia");
  return json({ erro: "A operação não foi confirmada. Consulte a sessão antes de tentar novamente." }, 503);
}

async function descartar(sessao: Sessao, idade: number, b2: ReturnType<typeof recursos>["b2"],
  key: string, mudar: ReturnType<typeof operacoes>["mudar"]) {
  if (sessao.fase === "reservado" && idade < TEMPO_PARA_CONCILIAR_RESERVA) {
    throw new Falha("A abertura do envio ainda pode estar em andamento. Volte em 15 minutos.", 409);
  }
  if (sessao.fase === "finalizando" && idade >= DURACAO_CONCILIACAO_MS) {
    const objeto = await b2.objeto(key);
    sessao = objeto
      ? await mudar(sessao, "excluindo", { versao: objeto.versao })
      : await mudar(sessao, "cancelando");
  }
  if (sessao.fase === "reservado" || sessao.fase === "enviando") sessao = await mudar(sessao, "cancelando");
  if (sessao.fase === "armazenado") sessao = await mudar(sessao, "excluindo");
  if (sessao.fase === "cancelando") {
    const pendentes = sessao.upload_id ? [sessao.upload_id] : await b2.pendentes(key);
    for (const envio of pendentes) await b2.abortar(key, envio);
    if ((await b2.pendentes(key)).length || await b2.objeto(key)) {
      throw new Error("O descarte não foi confirmado pelo armazenamento.");
    }
    sessao = await mudar(sessao, "liberado", { upload_id: null });
  }
  if (sessao.fase === "excluindo") {
    await b2.excluir(key, sessao.versao!);
    sessao = await mudar(sessao, "liberado", { upload_id: null, versao: null });
  }
  if (sessao.fase !== "liberado") throw new Falha("Aguarde a conclusão para descartar o arquivo.", 409);
  return sessao;
}

// Varredura diária somente de reservas expiradas dos titulares do piloto.
// Nunca usar o corpo da requisição para definir o titular ou a chave S3.
async function limpar() {
  if (process.env.VERCEL_ENV !== "production" || !ambientePilotoPermitido()
    || process.env.PILOTO_B2_LIBERAR_PROD !== "1") return json({}, 404);
  const ids = process.env.PILOTO_B2_TITULARES?.split(",").map(v => v.trim()).filter(v => ID.test(v));
  if (!ids?.length) return json({}, 404);
  const { db, b2 } = recursos();
  const corte = Date.now() - DURACAO_ENVIO_MS - 10 * 60_000;
  const { data, error } = await db.from(TABELA).select(CAMPOS + ",titular")
    .in("titular", ids).neq("fase", "liberado").lt("criado_em", new Date(corte).toISOString()).limit(12);
  if (error) throw error;
  let liberadas = 0;
  let falhas = 0;
  for (const item of (data ?? []) as unknown as (Sessao & { titular: string })[]) {
    if (!ids.includes(item.titular) || !ID.test(item.id) || !(Date.parse(item.criado_em) < corte)) continue;
    try {
      const { mudar } = operacoes(db, item.titular);
      await descartar(item, Date.now() - Date.parse(item.criado_em), b2,
        `validacao-producao/${item.titular}/${item.id}`, mudar);
      liberadas++;
    } catch { falhas++; }
  }
  return json({ liberadas, falhas }, falhas ? 503 : 200);
}

export async function GET(req: NextRequest) {
  try {
    if (req.nextUrl.searchParams.get("limpeza") === "1") {
      if (!isCronRequestAuthorized(req)) return json({}, 401);
      return await limpar();
    }
    const { db, titular } = await contexto();
    const { data, error } = await db.from(TABELA).select(CAMPOS).eq("titular", titular)
      .neq("fase", "liberado").order("criado_em", { ascending: false }).limit(12);
    if (error) throw error;
    return json({ sessoes: ((data ?? []) as Sessao[]).map(sessaoPublica) });
  } catch (erro) {
    return respostaDeErro(erro);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { b2, db, titular, ator } = await contexto();
    const { ler, mudar } = operacoes(db, titular);
    const body = await req.json().catch(() => null);
    if (!body || typeof body.id !== "string" || !ID.test(body.id)) {
      throw new Falha("Identificador de envio inválido.", 400);
    }
    const id: string = body.id;
    const key = process.env.VERCEL_ENV === "production"
      ? `validacao-producao/${titular}/${id}`
      : `piloto-importacao/${id}`;
    if (ator === "non_rtv" && ["iniciar", "assinar_partes", "concluir", "verificar"].includes(body.acao)) {
      const plano = await getStatusPlanoSSR(req);
      if (plano.degraded) throw new Falha("Não foi possível consultar os benefícios do plano.", 503);
      if (!plano.ativo) throw new Falha("Assinatura, concessão ou trial ativo necessário.", 403);
    }
    if (body.acao === "iniciar") {
      const { bytes, sha256 } = body;
      if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > MAX_BYTES
        || typeof sha256 !== "string" || !HASH.test(sha256)) {
        throw new Falha("Arquivo ou identificação de conteúdo inválidos para o piloto.", 400);
      }
      const { data, error } = await db.rpc("reservar_importacao_armazenamento_piloto", {
        p_id: id, p_titular: titular, p_bytes: bytes, p_sha256: sha256,
      });
      if (error) throw error;
      if (data?.status === "cheio") throw new Falha("O piloto atingiu o limite de armazenamento. Aguarde uma vaga.", 429);
      if (data?.status === "titular_ocupado") throw new Falha("Retome ou descarte a transferência em andamento.", 409);
      if (data?.status === "conflito") throw new Falha("Use uma nova sessão para esse arquivo.", 409);
      let sessao = data?.sessao as Sessao | undefined;
      if (!sessao) throw new Error("Reserva sem confirmação.");
      if (data.status === "criado") {
        const upload_id = await b2.iniciar(key);
        sessao = await mudar(sessao, "enviando", { upload_id });
      }
      return json({ sessao: sessaoPublica(sessao) });
    }

    let sessao = await ler(id);
    const idade = Date.now() - Date.parse(sessao.criado_em);
    switch (body.acao) {
      case "status": {
        const partes = sessao.fase === "enviando"
          ? [...partesValidas(sessao.bytes, await b2.partes(key, sessao.upload_id!)).keys()]
          : [];
        return json({ sessao: sessaoPublica(sessao), partes });
      }
      case "assinar_partes": {
        if (sessao.fase !== "enviando" || idade >= DURACAO_ENVIO_MS) {
          throw new Falha("A sessão deixou de aceitar partes. Consulte o andamento ou descarte o envio.", 409);
        }
        const partes = pedidoDePartes(sessao.bytes, body.numeros);
        if (!partes) throw new Falha("Partes inválidas para este envio.", 400);
        return json({ links: await Promise.all(partes.map(async ({ numero, bytes }) => ({
          numero, url: await b2.assinarParte(key, sessao.upload_id!, numero, bytes),
        }))) });
      }
      case "concluir": {
        if (sessao.fase === "enviando") {
          if (idade >= DURACAO_ENVIO_MS) throw new Falha("O envio expirou. Descarte a cópia temporária.", 409);
          const partes = partesParaConcluir(sessao.bytes, await b2.partes(key, sessao.upload_id!));
          if (!partes) throw new Falha("Algumas partes ainda precisam ser enviadas.", 409);
          sessao = await mudar(sessao, "finalizando");
        }
        if (sessao.fase === "finalizando") {
          let objeto = await b2.objeto(key);
          if (!objeto) {
            if (idade >= DURACAO_ENVIO_MS) throw new Falha("A finalização expirou. Após um minuto, descarte a cópia.", 409);
            const partes = partesParaConcluir(sessao.bytes, await b2.partes(key, sessao.upload_id!));
            if (!partes) throw new Falha("O armazenamento ainda não confirmou todas as partes.", 409);
            await b2.concluir(key, sessao.upload_id!, partes);
            objeto = await b2.objeto(key);
          }
          if (!objeto || objeto.bytes !== sessao.bytes) throw new Error("Tamanho final não confirmado.");
          sessao = await mudar(sessao, "armazenado", { versao: objeto.versao });
        }
        if (sessao.fase !== "armazenado") throw new Falha("A sessão não pode ser concluída.", 409);
        return json({ sessao: sessaoPublica(sessao) });
      }
      case "verificar": {
        if (ator === "non_rtv" && idade >= DURACAO_ENVIO_MS) throw new Falha("Cópia expirada. Descarte e reenvie.", 410);
        if (sessao.fase !== "armazenado") throw new Falha("Aguarde a confirmação do arquivo.", 409);
        return json({ url: await b2.leitura(key, sessao.versao!) });
      }
      case "descartar": {
        sessao = await descartar(sessao, idade, b2, key, mudar);
        return json({ sessao: sessaoPublica(sessao) });
      }
      default:
        throw new Falha("Operação inválida.", 400);
    }
  } catch (erro) {
    return respostaDeErro(erro);
  }
}
