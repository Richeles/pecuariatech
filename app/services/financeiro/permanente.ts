import { S3Client, PutObjectCommand, HeadObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hashDocumento } from "./documentos";

const PREFIXO = "financeiro-permanente/";
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const SHA = /^[a-f0-9]{64}$/;
type Tipo = "nfe" | "ofx";
export class ArquivoPendente extends Error {}
export class LimiteArquivo extends Error {}

export function configuracaoPermanente() {
  const { FINANCEIRO_B2_ENABLED: enabled, FINANCEIRO_B2_BUCKET: bucket, FINANCEIRO_B2_REGION: region,
    FINANCEIRO_B2_KEY_ID: id, FINANCEIRO_B2_APP_KEY: key, FINANCEIRO_B2_PREFIXO: prefixo } = process.env;
  if (enabled !== "1" || process.env.VERCEL_ENV !== "production" ||
    !bucket || !region || !/^[a-z]{2}-[a-z]{3,10}-\d{3}$/.test(region) || !id || !key || prefixo !== PREFIXO) return null;
  return { bucket, region, id, key };
}
type Config = NonNullable<ReturnType<typeof configuracaoPermanente>>;
export function chavePermanente(titular: string, sha: string) {
  if (!UUID.test(titular) || !SHA.test(sha)) throw new Error("Identificador inválido.");
  return PREFIXO + titular + "/" + sha;
}
export function politicaCompativel(bucket: any) {
  return bucket?.bucketType === "allPrivate" &&
    bucket.defaultServerSideEncryption?.isClientAuthorizedToRead === true &&
    bucket.defaultServerSideEncryption?.value?.mode === "SSE-B2" &&
    Array.isArray(bucket.lifecycleRules) &&
    bucket.lifecycleRules.every((r: any) => typeof r?.fileNamePrefix === "string" &&
      (!(PREFIXO.startsWith(r.fileNamePrefix) || r.fileNamePrefix.startsWith(PREFIXO)) ||
       (r.daysFromUploadingToHiding == null && r.daysFromHidingToDeleting == null)));
}
async function jsonB2(url: string, headers: Record<string,string>, body?: object) {
  const r = await fetch(url, { method: body ? "POST" : "GET", headers: { ...headers, ...(body ? {"Content-Type":"application/json"} : {}) },
    body: body ? JSON.stringify(body) : undefined, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error("Política B2 não confirmada.");
  return r.json();
}
export async function verificarPoliticaB2(config: Config) {
  const auth = await jsonB2("https://api.backblazeb2.com/b2api/v4/b2_authorize_account",
    { Authorization: "Basic " + Buffer.from(config.id+":"+config.key).toString("base64") });
  const s = auth?.apiInfo?.storageApi, a = s?.allowed;
  const endpoint = new URL(s?.apiUrl);
  if (endpoint.protocol !== "https:" || !/^api\d+\.backblazeb2\.com$/.test(endpoint.hostname) || endpoint.port ||
      s.s3ApiUrl !== "https://s3."+config.region+".backblazeb2.com" || a?.buckets?.length !== 1 ||
      a.buckets[0].name !== config.bucket || a.namePrefix !== PREFIXO ||
      !["listFiles","readFiles","writeFiles","listBuckets","readBucketEncryption"].every(c => a.capabilities?.includes(c))) {
    throw new Error("Chave B2 fora do escopo permanente.");
  }
  const result = await jsonB2(endpoint.origin+"/b2api/v4/b2_list_buckets",
    { Authorization: auth.authorizationToken }, { accountId: auth.accountId, bucketId: a.buckets[0].id });
  if (result.buckets?.length !== 1 || result.buckets[0].bucketName !== config.bucket || !politicaCompativel(result.buckets[0])) {
    throw new Error("Política de retenção permanente não confirmada.");
  }
}
export function criarArquivoPermanente(config: Config) {
  const s3 = new S3Client({ region: config.region, endpoint: "https://s3."+config.region+".backblazeb2.com",
    forcePathStyle: true, credentials: { accessKeyId: config.id, secretAccessKey: config.key },
    requestChecksumCalculation: "WHEN_REQUIRED", responseChecksumValidation: "WHEN_REQUIRED", maxAttempts: 1 });
  const Bucket = config.bucket;
  const opt = () => ({ abortSignal: AbortSignal.timeout(12000) });
  return {
    async gravar(Key: string, bytes: Uint8Array) {
      const r = await s3.send(new PutObjectCommand({ Bucket, Key, Body: bytes, ContentLength: bytes.byteLength,
        ContentType: "application/octet-stream", ServerSideEncryption: "AES256" }), opt());
      if (!r.VersionId) throw new ArquivoPendente("Versão não confirmada.");
      return r.VersionId;
    },
    async versao(Key: string) {
      try { const r = await s3.send(new HeadObjectCommand({ Bucket, Key }), opt()); return r.VersionId ?? null; }
      catch (e) { if (e instanceof Error && ["NotFound","NoSuchKey"].includes(e.name)) return null; throw e; }
    },
    async verificar(Key: string, versao: string, bytes: Uint8Array, sha: string) {
      const r = await s3.send(new GetObjectCommand({ Bucket, Key, VersionId: versao }), opt());
      if (r.VersionId !== versao || r.ContentLength !== bytes.byteLength || !r.Body) throw new ArquivoPendente("Versão ou tamanho divergente.");
      const recebido = await r.Body.transformToByteArray();
      if (recebido.byteLength !== bytes.byteLength || hashDocumento(recebido) !== sha) throw new ArquivoPendente("Integridade não confirmada.");
    },
  };
}
type Storage = ReturnType<typeof criarArquivoPermanente>;

// Uma única tentativa de upload por reserva. Falhas incertas nunca geram outra versão
// nem liberam a quota; a chamada seguinte pode recuperar a versão pela chave e validar hash.
export async function arquivarPermanente(db: SupabaseClient, b2: Storage, titular: string, tipo: Tipo, bytes: Uint8Array) {
  if (bytes.byteLength < 1 || bytes.byteLength > 2097152) throw new LimiteArquivo("Arquivo fora do limite.");
  const sha = hashDocumento(bytes), chave = chavePermanente(titular, sha);
  const { data: reserva, error } = await db.rpc("reservar_financeiro_permanente", {
    p_titular: titular, p_sha256: sha, p_tipo: tipo, p_bytes: bytes.byteLength });
  if (error) throw new Error("Reserva indisponível.");
  if (reserva?.status === "cheio") throw new LimiteArquivo("Cota de armazenamento atingida.");
  if (!["criado","existente"].includes(reserva?.status)) throw new ArquivoPendente("Reserva não confirmada.");
  const versao = reserva.status === "criado" ? await b2.gravar(chave,bytes) :
    reserva.fase === "armazenado" ? reserva.versao : await b2.versao(chave);
  if (typeof versao !== "string" || !versao) throw new ArquivoPendente("Reserva pendente de confirmação; não foi criado outro envio.");
  await b2.verificar(chave,versao,bytes,sha);
  const { data: ok, error: falha } = await db.rpc("confirmar_financeiro_permanente", {p_titular:titular,p_sha256:sha,p_versao:versao});
  if (falha || ok !== true) throw new ArquivoPendente("Registro do arquivo não confirmado.");
  return sha;
}
