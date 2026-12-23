// Operação administrativa LOCAL, sem endpoint público. Não executar com documentos de teste.
// node -r esbuild-register scripts/autorizar-titularidade-financeira.mjs [--apply | --revoke-all]
// Defina as credenciais do servidor por meio seguro; nunca por parâmetros ou histórico do shell.
import { createRequire } from "node:module";
import { createInterface } from "node:readline/promises";
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
const require = createRequire(import.meta.url);
const { CAMPO_TITULARIDADE, segredoTitularidade, identidadeTitularidade, autorizacoesTitularidade } =
  require("../app/services/financeiro/titularidade.ts");
const { lerNfeServidor, identificarContaOfx } = require("../app/services/financeiro/documentos.ts");
const { lerArquivo } = require("../app/lib/financeiro/conciliacao-local.ts");
const args = process.argv.slice(2);
if (!process.stdin.isTTY || args.length > 1 || args.some(a => !["--apply","--revoke-all"].includes(a))) {
  throw new Error("Use um terminal administrativo seguro, local e interativo.");
}
const chave = segredoTitularidade();
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!chave || !url || !key) throw new Error("Configuração administrativa ausente.");
const db = createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const rl = createInterface({input:process.stdin,output:process.stdout});
try {
  console.log("A aprovação exige revisão humana de identidade, autorização fiscal e titularidade bancária em documentos autênticos. O XML/OFX não prova isso sozinho.");
  const titular = (await rl.question("UUID da conta autenticada: ")).trim();
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(titular)) throw Error("UUID inválido.");
  const usuario = async () => {
    const {data,error}=await db.auth.admin.getUserById(titular);
    if(error || data.user?.id !== titular) throw Error("Conta não confirmada.");
    return data.user;
  };
  const user = await usuario();
  const atuais = autorizacoesTitularidade(user.app_metadata);
  let novos = [];
  if (!args.includes("--revoke-all")) {
    const documento = (await rl.question("CPF/CNPJ da atividade comprovada: ")).trim();
    const ler = async (nome,ext) => {
      const path = (await rl.question(nome)).trim();
      if (!ext.test(path)) throw Error("Formato de arquivo inválido.");
      const dados = await readFile(path);
      return lerArquivo(new File([dados],path),"auto");
    };
    lerNfeServidor(await ler("Arquivo NF-e XML processado: ",/\.xml$/i),documento);
    const conta=identificarContaOfx(await ler("Extrato OFX/QFX/QBO: ",/\.(ofx|qfx|qbo)$/i));
    const {data,error}=await db.from("financeiro_contas_bancarias").select("conta_hash")
      .eq("titular",titular).eq("conta_hash",conta.hash).maybeSingle();
    if(error || !data) throw Error("Cadastre a conta pelo fluxo autenticado antes de aprovar.");
    novos=[...new Set([...atuais,identidadeTitularidade(chave,titular,documento,conta.hash)])];
    if(novos.length>50) throw Error("Limite de aprovações atingido.");
    if(!args.includes("--apply")) {console.log("Pré-requisitos estruturais conferidos. Nenhuma alteração realizada. Revisão humana ainda necessária."); process.exitCode=0;}
  }
  if(args.length) {
    const frase=args.includes("--revoke-all")?"REVOGAR TODAS":"IDENTIDADE E CONTA COMPROVADAS";
    if((await rl.question("Confirme digitando "+frase+": ")).trim()!==frase) throw Error("Operação cancelada.");
    const fresco=await usuario();
    if(JSON.stringify(autorizacoesTitularidade(fresco.app_metadata))!==JSON.stringify(atuais)) throw Error("Aprovações alteradas durante a revisão; interrompido.");
    const {data,error}=await db.auth.admin.updateUserById(titular,{app_metadata:{[CAMPO_TITULARIDADE]:novos}});
    if(error || JSON.stringify(autorizacoesTitularidade(data.user?.app_metadata))!==JSON.stringify(novos)) throw Error("Alteração não confirmada; confira antes de tentar novamente.");
    console.log("Aprovações atualizadas, sem armazenar CPF/CNPJ ou número da conta na metadata.");
  }
} catch { console.error("Operação não confirmada. Confira os pré-requisitos e a conta antes de repetir."); process.exitCode=1; }
finally { rl.close(); }
