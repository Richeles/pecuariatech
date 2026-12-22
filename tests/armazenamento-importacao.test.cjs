const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const ts = require("typescript");
const { register } = require("esbuild-register/dist/node");
register({ target: "node22" });
const {
  CreateBucketCommand, DeleteBucketCommand, PutBucketVersioningCommand, S3Client,
} = require("@aws-sdk/client-s3");
const { criarArmazenamentoB2 } = require("../app/services/importacao/armazenamento/b2.ts");
const {
  BYTES_POR_PARTE, MAX_BYTES, bytesDaParte, partesValidas, partesParaConcluir, pedidoDePartes,
} = require("../app/services/importacao/armazenamento/partes.ts");

const raiz = "../app/";
const dono = "00000000-0000-4000-8000-000000000001";
const outro = "00000000-0000-4000-8000-000000000002";
const id = "11111111-1111-4111-8111-111111111111";

function carregar(caminho, deps, env) {
  const codigo = ts.transpileModule(readFileSync(require.resolve(raiz + caminho), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  const importar = nome => {
    assert.ok(Object.hasOwn(deps, nome), "dependência inesperada: " + nome);
    return deps[nome];
  };
  new Function("exports", "require", "process", codigo)(exports, importar, { env });
  return exports;
}

test("piloto de produtores exige autorização operacional e inclusão explícita", async () => {
  let acessos = 0;
  let perfil = { allowed: true, actor: "non_rtv", userId: dono };
  const env = {};
  const { autorizarPilotoArmazenamento } = carregar("services/importacao/armazenamento/acesso.ts", {
    "@/app/api/_lib/requireNonRtvOperationalAccess": { requireNonRtvOperationalAccess: async () => {
      acessos++;
      return perfil;
    } },
  }, env);
  assert.equal((await autorizarPilotoArmazenamento()).status, 404);
  assert.equal(acessos, 0);
  env.PILOTO_B2_ENABLED = "1";
  assert.equal((await autorizarPilotoArmazenamento()).status, 404);
  assert.equal(acessos, 0);
  env.PILOTO_B2_SUPABASE_TEST_REF = "a".repeat(20);
  env.NEXT_PUBLIC_SUPABASE_URL = "https://" + "b".repeat(20) + ".supabase.co";
  assert.equal((await autorizarPilotoArmazenamento()).status, 404);
  env.NEXT_PUBLIC_SUPABASE_URL = "https://" + env.PILOTO_B2_SUPABASE_TEST_REF + ".supabase.co";
  env.VERCEL_ENV = "production";
  assert.equal((await autorizarPilotoArmazenamento()).status, 404);
  assert.equal(acessos, 0);
  const prod = { ...env, PILOTO_B2_PROD_REF: "kpzzekflqpoeccnqfkng", PILOTO_B2_BUCKET: "pecuariatech-importacoes",
    PILOTO_B2_REGION: "us-east-005", NEXT_PUBLIC_SUPABASE_URL: "https://kpzzekflqpoeccnqfkng.supabase.co",
    SUPABASE_URL: "https://kpzzekflqpoeccnqfkng.supabase.co/", PILOTO_B2_PRODUTORES_ENABLED: "1", PILOTO_B2_TITULARES: dono };
  const apiProd = carregar("services/importacao/armazenamento/acesso.ts", {
    "@/app/api/_lib/requireNonRtvOperationalAccess": { requireNonRtvOperationalAccess: async () => perfil },
  }, prod);
  assert.equal((await apiProd.autorizarPilotoArmazenamento()).status, 404);
  prod.PILOTO_B2_LIBERAR_PROD = "1";
  assert.equal((await apiProd.autorizarPilotoArmazenamento()).userId, dono);
  prod.PILOTO_B2_TITULARES = outro;
  assert.equal((await apiProd.autorizarPilotoArmazenamento()).status, 404);
  perfil = { allowed: true, actor: "admin_master", userId: outro };
  assert.equal((await apiProd.autorizarPilotoArmazenamento()).userId, outro);
  prod.NEXT_PUBLIC_SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL;
  assert.equal((await apiProd.autorizarPilotoArmazenamento()).status, 404);
  perfil = { allowed: true, actor: "non_rtv", userId: dono };
  env.VERCEL_ENV = "preview";
  assert.equal((await autorizarPilotoArmazenamento()).status, 404);
  env.PILOTO_B2_PRODUTORES_ENABLED = "1";
  env.PILOTO_B2_TITULARES = outro + ", " + dono;
  assert.equal((await autorizarPilotoArmazenamento()).userId, dono);
  perfil = { allowed: false, status: 403, reason: "rtv_operational_access_denied" };
  assert.equal((await autorizarPilotoArmazenamento()).status, 403);
  perfil = { allowed: true, actor: "admin_master", userId: outro };
  delete env.PILOTO_B2_PRODUTORES_ENABLED;
  assert.equal((await autorizarPilotoArmazenamento()).userId, outro);
});

test("API preserva o titular da sessão e bloqueia leitura ou assinatura fora do plano ou da conta", async () => {
  const partes = require("../app/services/importacao/armazenamento/partes.ts");
  let titular = dono;
  let planoAtivo = true;
  let estado = "armazenado";
  const chamadas = [];
  const registro = () => ({
    id, titular: dono, bytes: BYTES_POR_PARTE + 10, sha256: "a".repeat(64), fase: estado,
    criado_em: new Date().toISOString(), upload_id: "interno", versao: "privada",
  });
  const armazem = {
    leitura: async (...args) => { chamadas.push(["leitura", ...args]); return "https://s3.test/leitura"; },
    assinarParte: async (...args) => { chamadas.push(["assinar", ...args]); return "https://s3.test/parte"; },
  };
  const db = {
    from: () => {
      const filtros = {};
      const aj = {
        select: () => aj,
        eq: (coluna, valor) => { filtros[coluna] = valor; return aj; },
        maybeSingle: () => ({ data: Object.entries(filtros).every(([k, v]) => registro()[k] === v) ? registro() : null }),
      };
      return aj;
    },
  };
  const rota = carregar("api/importacoes/armazenamento/route.ts", {
    "@/app/api/_lib/isCronRequestAuthorized": { isCronRequestAuthorized: () => false },
    "next/server": { NextResponse: { json: Response.json.bind(Response) } },
    "@supabase/supabase-js": { createClient: () => db },
    "@/app/lib/getStatusPlanoSSR": { getStatusPlanoSSR: async () => ({ ativo: planoAtivo }) },
    "@/app/services/importacao/armazenamento/acesso": {
      autorizarPilotoArmazenamento: async () => ({ allowed: true, actor: "non_rtv", userId: titular }),
    },
    "@/app/services/importacao/armazenamento/b2": { carregarArmazenamentoB2: () => armazem },
    "@/app/services/importacao/armazenamento/partes": partes,
  }, { NEXT_PUBLIC_SUPABASE_URL: "https://test.invalid", SUPABASE_SERVICE_ROLE_KEY: "teste" });
  const post = body => rota.POST(new Request("https://test.invalid/api/importacoes/armazenamento", {
    method: "POST", body: JSON.stringify({ id, titular: dono, ...body }),
  }));
  assert.equal((await rota.GET({ nextUrl: new URL("https://test.invalid/?limpeza=1") })).status, 401);
  titular = outro;
  assert.equal((await post({ acao: "verificar" })).status, 404);
  assert.equal((await post({ acao: "descartar" })).status, 404);
  assert.equal((await post({ acao: "assinar_partes", numeros: [1] })).status, 404);
  assert.equal(chamadas.length, 0);
  titular = dono;
  assert.equal((await post({ acao: "verificar" })).status, 200);
  planoAtivo = false;
  assert.equal((await post({ acao: "verificar" })).status, 403);
  estado = "enviando";
  planoAtivo = false;
  assert.equal((await post({ acao: "assinar_partes", numeros: [1, 2] })).status, 403);
  planoAtivo = true;
  assert.equal((await post({ acao: "assinar_partes", numeros: [1, 1] })).status, 400);
  const resposta = await post({ acao: "assinar_partes", numeros: [1, 2], key: "conta-de-terceiro" });
  assert.equal(resposta.status, 200);
  assert.deepEqual(chamadas.slice(1), [
    ["assinar", "piloto-importacao/" + id, "interno", 1, BYTES_POR_PARTE],
    ["assinar", "piloto-importacao/" + id, "interno", 2, 10],
  ]);
});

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
  assert.equal(pedidoDePartes(bytes, [1, 2, 3, 4, 5]), null);
  assert.equal(pedidoDePartes(bytes, ["1"]), null);
  assert.deepEqual(pedidoDePartes(bytes, [3]), [{ numero: 3, bytes: 17 }]);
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

test("leitura compartilhada verifica tamanho e SHA antes da revisão e reaproveita o CSV local", async () => {
  const { conferirEntrada } = require("../app/services/importacao/armazenamento/leitura.ts");
  const csv = "lote;kg\nA;100\n";
  const copia = { id, fase: "armazenado", bytes: csv.length, sha256: createHash("sha256").update(csv).digest("hex") };
  const local = new File([csv], "lote.csv");
  assert.equal(await conferirEntrada(copia, local, "csv"), local);
  const remoto = await conferirEntrada(copia, new Response(csv), "csv");
  assert.equal(await remoto.text(), csv);
  assert.ok(remoto.name.endsWith(".csv"));
  for (const invalido of [csv + "x", csv.slice(1), csv.replace("A", "B")]) {
    await assert.rejects(conferirEntrada(copia, new Response(invalido), "csv"));
  }
  await assert.rejects(conferirEntrada({ ...copia, fase: "enviando" }, local, "csv"));
  await assert.rejects(conferirEntrada({ ...copia, bytes: 5000000 }, new Response(csv), "csv"));
  await assert.rejects(conferirEntrada(copia, new File([csv], "lote.pdf"), "csv"));
});

test("limpeza diária exige cron e só libera a reserva após confirmar o descarte da versão vencida", async () => {
  let falhar = true;
  const removidas = [], liberadas = [];
  const vencida = { titular: dono, id, criado_em: new Date(Date.now()-26*3600000).toISOString(), fase: "armazenado", versao: "v1" };
  const db = { from() {
    const query = {
      select:()=>query, in:()=>query, neq:()=>query, lt:()=>query,
      limit:()=>({data:[vencida,{...vencida,titular:outro},{...vencida,criado_em:new Date().toISOString()}]}),
      update(v){query.patch=v;return query},eq:()=>query,
      maybeSingle(){if(query.patch.fase==="liberado") liberadas.push(id);return {data:{...vencida,...query.patch}}}
    }; return query;
  }};
  const rota = carregar("api/importacoes/armazenamento/route.ts", {
    "@/app/api/_lib/isCronRequestAuthorized": { isCronRequestAuthorized: () => true },
    "next/server": { NextResponse: { json: Response.json.bind(Response) } },
    "@supabase/supabase-js": { createClient: () => db },
    "@/app/lib/getStatusPlanoSSR": {},
    "@/app/services/importacao/armazenamento/acesso": { ambientePilotoPermitido: () => true },
    "@/app/services/importacao/armazenamento/b2": { carregarArmazenamentoB2: () => ({
      excluir:async (key,v)=>{if(falhar) throw Error(); removidas.push([key,v])}
    }) },
    "@/app/services/importacao/armazenamento/partes": require("../app/services/importacao/armazenamento/partes.ts"),
  }, { VERCEL_ENV:"production",PILOTO_B2_LIBERAR_PROD:"1", PILOTO_B2_TITULARES:dono,
    NEXT_PUBLIC_SUPABASE_URL:"https://test.invalid",SUPABASE_SERVICE_ROLE_KEY:"teste" });
  const req = {nextUrl:new URL("https://test.invalid/?limpeza=1")};
  assert.equal((await rota.GET(req)).status,503);
  assert.deepEqual(liberadas,[]);
  falhar=false;
  assert.equal((await rota.GET(req)).status,200);
  assert.deepEqual(removidas,[["validacao-producao/"+dono+"/"+id,"v1"]]);
  assert.deepEqual(liberadas,[id]);
});

test("a pré-conciliação reaproveita apenas a cópia B2 autorizada e optativa", () => {
  const fonte = readFileSync(require.resolve("../app/dashboard/financeiro/components/ConciliacaoLocal.tsx"), "utf8");
  assert.match(fonte, /NEXT_PUBLIC_PILOTO_B2_IMPORTADORES === "1"/);
  assert.match(fonte, /origemB2 && <CopiaTemporaria/);
  assert.match(fonte, /limiteMB=\{2\}/);
  assert.match(fonte, /revisar=\{arquivo => \{ void importar\(\[arquivo\], origemB2\); \}\}/);
  assert.match(fonte, /setOrigemB2\(""\); setConferencia\(\{\}\); setNotas\(\[\]\)/);
  assert.deepEqual([...fonte.matchAll(/fetch\("([^"]+)"/g)].map(m => m[1]), ["/api/financeiro?visao=conciliacao"]);
  assert.doesNotMatch(fonte, /\.insert\(|\.upsert\(/);
});
