import {
  AbortMultipartUploadCommand, CompleteMultipartUploadCommand, CreateMultipartUploadCommand,
  DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, ListMultipartUploadsCommand,
  ListPartsCommand, S3Client, UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { ParteGuardada } from "./partes";

type Configuracao = {
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  endpoint?: string;
};

function ausente(erro: unknown) {
  if (!(erro instanceof Error)) return false;
  return ["NoSuchUpload", "NoSuchKey", "NoSuchVersion", "NotFound"].includes(erro.name);
}

export function criarArmazenamentoB2(config: Configuracao) {
  const s3 = new S3Client({
    region: config.region,
    endpoint: config.endpoint ?? `https://s3.${config.region}.backblazeb2.com`,
    forcePathStyle: true,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    maxAttempts: 1,
  });
  const Bucket = config.bucket;
  const opcoes = () => ({ abortSignal: AbortSignal.timeout(12_000) });

  return {
    async iniciar(Key: string) {
      const resposta = await s3.send(new CreateMultipartUploadCommand({
        Bucket, Key, ContentType: "application/octet-stream",
      }), opcoes());
      if (!resposta.UploadId) throw new Error("Upload sem identificador.");
      return resposta.UploadId;
    },

    async partes(Key: string, UploadId: string): Promise<ParteGuardada[]> {
      const resposta = await s3.send(new ListPartsCommand({ Bucket, Key, UploadId }), opcoes());
      if (resposta.IsTruncated) throw new Error("O upload superou a quantidade máxima de partes do piloto.");
      return (resposta.Parts ?? []).map(parte => ({
        numero: parte.PartNumber ?? 0, bytes: parte.Size ?? 0, etag: parte.ETag ?? "",
      }));
    },

    async assinarParte(Key: string, UploadId: string, numero: number, bytes: number) {
      const url = await getSignedUrl(s3, new UploadPartCommand({
        Bucket, Key, UploadId, PartNumber: numero, ContentLength: bytes,
      }), { expiresIn: 300, signableHeaders: new Set(["content-length"]) });
      const assinados = new URL(url).searchParams.get("X-Amz-SignedHeaders")?.split(";");
      if (!assinados?.includes("content-length")) throw new Error("Tamanho da parte sem assinatura.");
      return url;
    },

    async concluir(Key: string, UploadId: string, partes: ParteGuardada[]) {
      await s3.send(new CompleteMultipartUploadCommand({
        Bucket, Key, UploadId,
        MultipartUpload: { Parts: partes.map(parte => ({ PartNumber: parte.numero, ETag: parte.etag })) },
      }), opcoes());
    },

    async objeto(Key: string, VersionId?: string) {
      try {
        const resposta = await s3.send(new HeadObjectCommand({ Bucket, Key, VersionId }), opcoes());
        if (!resposta.VersionId || resposta.ContentLength === undefined) {
          throw new Error("O armazenamento não confirmou a versão e o tamanho.");
        }
        return { versao: resposta.VersionId, bytes: resposta.ContentLength };
      } catch (erro) {
        if (ausente(erro)) return null;
        throw erro;
      }
    },

    async leitura(Key: string, VersionId: string) {
      return getSignedUrl(s3, new GetObjectCommand({ Bucket, Key, VersionId }), { expiresIn: 300 });
    },

    async abortar(Key: string, UploadId: string) {
      try {
        await s3.send(new AbortMultipartUploadCommand({ Bucket, Key, UploadId }), opcoes());
      } catch (erro) {
        if (!ausente(erro)) throw erro;
      }
    },

    async pendentes(Key: string) {
      const resposta = await s3.send(new ListMultipartUploadsCommand({ Bucket, Prefix: Key }), opcoes());
      if (resposta.IsTruncated) throw new Error("Não foi possível listar todos os envios pendentes.");
      return (resposta.Uploads ?? []).flatMap(e => e.Key === Key && e.UploadId ? [e.UploadId] : []);
    },

    async excluir(Key: string, VersionId: string) {
      try {
        await s3.send(new DeleteObjectCommand({ Bucket, Key, VersionId }), opcoes());
      } catch (erro) {
        if (!ausente(erro)) throw erro;
      }
      if (await this.objeto(Key, VersionId)) throw new Error("A exclusão ainda não foi confirmada.");
    },
  };
}

export function carregarArmazenamentoB2() {
  const { PILOTO_B2_ENABLED, PILOTO_B2_BUCKET, PILOTO_B2_REGION, PILOTO_B2_KEY_ID, PILOTO_B2_APP_KEY } = process.env;
  if (PILOTO_B2_ENABLED !== "1" || !PILOTO_B2_BUCKET || !PILOTO_B2_REGION
    || !/^[a-z]{2}-[a-z]{3,10}-\d{3}$/.test(PILOTO_B2_REGION) || !PILOTO_B2_KEY_ID || !PILOTO_B2_APP_KEY) {
    return null;
  }
  return criarArmazenamentoB2({
    bucket: PILOTO_B2_BUCKET, region: PILOTO_B2_REGION,
    accessKeyId: PILOTO_B2_KEY_ID, secretAccessKey: PILOTO_B2_APP_KEY,
  });
}
