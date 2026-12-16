const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { register } = require("esbuild-register/dist/node");
register({ target: "node22" });
const {
  CreateBucketCommand, DeleteBucketCommand, PutBucketVersioningCommand, S3Client,
} = require("@aws-sdk/client-s3");
const { criarArmazenamentoB2 } = require("../app/services/importacao/armazenamento/b2.ts");
const {
  BYTES_POR_PARTE, MAX_BYTES, bytesDaParte, partesValidas, partesParaConcluir,
} = require("../app/services/importacao/armazenamento/partes.ts");

test("valida limite do arquivo, ordem das partes e tamanho da última parte", () => {
  const bytes = BYTES_POR_PARTE * 2 + 17;
  assert.equal(bytesDaParte(MAX_BYTES + 1, 1), 0);
  assert.equal(bytesDaParte(bytes, 0), 0);
  assert.equal(bytesDaParte(bytes, 1.5), 0);
  assert.equal(bytesDaParte(bytes, 4), 0);
  assert.equal(bytesDaParte(bytes, 3), 17);
  const partes = [3, 1, 2].map(numero => ({
    numero, bytes: bytesDaParte(bytes, numero), etag: String(numero),
  }));
  assert.deepEqual(partesParaConcluir(bytes, partes).map(p => p.numero), [1, 2, 3]);
  assert.equal(partesParaConcluir(bytes, partes.slice(0, 2)), null);
  assert.throws(() => partesValidas(bytes, [partes[0], partes[0]]));
  assert.throws(() => partesValidas(bytes, [{ ...partes[0], bytes: 18 }]));
});

const endpoint = process.env.PILOTO_TESTE_S3_ENDPOINT;

test("S3 privado recebe o arquivo por partes, retoma e preserva SHA-256", { skip: !endpoint, timeout: 240_000 }, async () => {
  const config = {
    endpoint, bucket: "pecuariatech-piloto-teste", region: "us-east-1",
    accessKeyId: "teste-piloto", secretAccessKey: "teste-piloto-sem-producao",
  };
  const s3 = new S3Client({ endpoint, region: config.region, forcePathStyle: true, credentials: config });
  const b2 = criarArmazenamentoB2(config);
  const Bucket = config.bucket;
  const key = "piloto-importacao/arquivo-sintetico";
  const bytes = Number(process.env.PILOTO_TESTE_BYTES ?? 2_500_000_000);
  const total = Math.ceil(bytes / BYTES_POR_PARTE);
  const hashOriginal = createHash("sha256");
  let envio;
  let versao;
  await s3.send(new CreateBucketCommand({ Bucket }));
  try {
    await s3.send(new PutBucketVersioningCommand({ Bucket, VersioningConfiguration: { Status: "Enabled" } }));
    envio = await b2.iniciar(key);
    const parte1 = await b2.assinarParte(key, envio, 1, BYTES_POR_PARTE);
    assert.match(new URL(parte1).searchParams.get("X-Amz-SignedHeaders"), /content-length/);
    const tamanhoAlterado = await fetch(parte1, { method: "PUT", body: Buffer.alloc(16) });
    assert.equal(tamanhoAlterado.ok, false);
    await tamanhoAlterado.body?.cancel();
    assert.deepEqual(await b2.partes(key, envio), []);

    async function enviar(numero) {
      const tamanho = bytesDaParte(bytes, numero);
      const corpo = Buffer.alloc(tamanho, numero % 251);
      const url = await b2.assinarParte(key, envio, numero, tamanho);
      const resposta = await fetch(url, { method: "PUT", body: corpo });
      assert.equal(resposta.status, 200);
      await resposta.body?.cancel();
      hashOriginal.update(corpo);
    }

    await enviar(1);
    const novaConexao = criarArmazenamentoB2(config);
    const partesConfirmadas = await novaConexao.partes(key, envio);
    assert.deepEqual(partesConfirmadas.map(p => p.numero), [1]);
    assert.equal(partesParaConcluir(bytes, partesConfirmadas), null);
    for (let numero = 2; numero <= total; numero++) await enviar(numero);
    await novaConexao.concluir(key, envio, partesParaConcluir(bytes, await novaConexao.partes(key, envio)));

    const objeto = await novaConexao.objeto(key);
    assert.equal(objeto.bytes, bytes);
    versao = objeto.versao;
    const leitura = await novaConexao.leitura(key, versao);
    const anonima = new URL(leitura);
    anonima.search = "";
    const semAssinatura = await fetch(anonima);
    assert.equal(semAssinatura.status, 403);
    await semAssinatura.body?.cancel();

    const resposta = await fetch(leitura);
    assert.equal(resposta.status, 200);
    const hashCopia = createHash("sha256");
    let lidos = 0;
    for await (const bloco of resposta.body) {
      lidos += bloco.byteLength;
      hashCopia.update(bloco);
    }
    assert.equal(lidos, bytes);
    assert.equal(hashCopia.digest("hex"), hashOriginal.digest("hex"));
  } finally {
    if (versao) await b2.excluir(key, versao);
    if (envio) await b2.abortar(key, envio);
    assert.equal(await b2.objeto(key), null);
    assert.deepEqual(await b2.pendentes(key), []);
    await s3.send(new DeleteBucketCommand({ Bucket }));
    s3.destroy();
  }
});
