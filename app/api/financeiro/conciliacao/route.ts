import { origemFinanceira } from "../_lib/origem";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";
import { lerArquivo } from "@/app/lib/financeiro/conciliacao-local";
import { formas, hashDocumento, validarPar } from "@/app/services/financeiro/documentos";
import { autorizacoesTitularidade, segredoTitularidade, titularidadeAutorizada } from "@/app/services/financeiro/titularidade";
import { ArquivoPendente, LimiteArquivo, arquivarPermanente, configuracaoPermanente, criarArquivoPermanente, verificarPoliticaB2 } from "@/app/services/financeiro/permanente";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const json = (body: object, status = 200) => NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
async function acesso(req: NextRequest) {
  const op = await requireNonRtvOperationalAccess();
  if (op.allowed === false) return { response: json({ok:false},op.status) } as const;
  const plano = await requireBenefitSSR("financeiro_profissional",req);
  if (!plano.allowed) return { response: json({ok:false},plano.httpStatus) } as const;
  const config = configuracaoPermanente();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const segredo = segredoTitularidade();
  if (!config || !url || !key || !segredo) return {response:json({ok:false,erro:"Confirmação definitiva indisponível."},503)} as const;
  const db = createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  // Consultar o registro administrativo atual, não claims do JWT em cache.
  const {data,error} = await db.auth.admin.getUserById(op.userId);
  if (error || data.user?.id !== op.userId) return {response:json({ok:false,erro:"Titularidade indisponível."},503)} as const;
  const autorizacoes = autorizacoesTitularidade(data.user.app_metadata);
  if (!autorizacoes.length) return {response:json({ok:false,erro:"A confirmação definitiva exige titularidade fiscal e bancária previamente aprovada."},403)} as const;
  return { titular:op.userId, config, db, autorizacoes, segredo } as const;
}
export async function GET(req: NextRequest) {
  try {
    const a = await acesso(req); if ("response" in a) return a.response;
    const { error } = await a.db.from("financeiro_arquivos_permanentes").select("sha256").eq("titular",a.titular).limit(0);
    return error ? json({ok:false},503) : json({ok:true});
  } catch { return json({ok:false},503); }
}
export async function POST(req: NextRequest) {
  try {
    // Same-origin explícito: formulário não pode iniciar gravação a partir de outro site.
    if (!origemFinanceira(req)) return json({ok:false,erro:"Origem não permitida."},403);
    const a = await acesso(req); if ("response" in a) return a.response;
    const tamanho = Number(req.headers.get("content-length"));
    if (!Number.isSafeInteger(tamanho)||tamanho<1||tamanho>4400000) return json({ok:false,erro:"Envie até 2 MB por documento."},413);
    if (!req.headers.get("content-type")?.startsWith("multipart/form-data;")) return json({ok:false},400);
    const form = await req.formData();
    const nfe=form.get("nfe"),ofx=form.get("ofx");
    const str=(k:string,max:number)=>{const v=form.get(k);return typeof v==="string"&&v.length<=max?v.trim():"";};
    const titularDoc=str("titularDoc",18),notaId=str("notaId",44),extratoId=str("extratoId",2000);
    const categoria=str("categoria",150),descricao=str("descricao",500),pagamento=str("pagamento",40),codNfe=str("codNfe",20),codOfx=str("codOfx",20);
    const cod=(v:string):v is "auto"|"utf-8"|"windows-1252"=>["auto","utf-8","windows-1252"].includes(v);
    if (!(nfe instanceof File)||!(ofx instanceof File)||nfe.size<1||ofx.size<1||nfe.size>2097152||ofx.size>2097152||
        !/\.xml$/i.test(nfe.name)||!/\.(ofx|qfx|qbo)$/i.test(ofx.name)||!/^\d{44}$/.test(notaId)||!extratoId||
        !categoria||!descricao||!formas.some(p=>p===pagamento)||!cod(codNfe)||!cod(codOfx)||str("confirmar",5)!=="sim") {
      return json({ok:false,erro:"Vínculo ou documentos inválidos."},400);
    }
    let par:ReturnType<typeof validarPar>;
    try { par=validarPar(await lerArquivo(nfe,codNfe),await lerArquivo(ofx,codOfx),titularDoc,notaId,extratoId); }
    catch { return json({ok:false,erro:"Documentos incompatíveis ou vínculo não integral. Confira os arquivos."},422); }
    if (!titularidadeAutorizada(a.autorizacoes,a.segredo,a.titular,titularDoc,par.contaHash)) {
      return json({ok:false,erro:"O CPF/CNPJ e a conta bancária não correspondem a uma titularidade aprovada."},403);
    }
    const conta = await a.db.from("financeiro_contas_bancarias").select("conta_hash")
      .eq("titular",a.titular).eq("conta_hash",par.contaHash).maybeSingle();
    if (conta.error) return json({ok:false,erro:"Cadastro bancário indisponível."},503);
    if (!conta.data) return json({ok:false,erro:"Cadastre primeiro a conta deste extrato no Financeiro."},409);
    // Validar retenção e escopo antes de reservar; nenhum dado de cliente é enviado nessa consulta.
    await verificarPoliticaB2(a.config);
    const b2=criarArquivoPermanente(a.config);
    const notaSha=await arquivarPermanente(a.db,b2,a.titular,"nfe",new Uint8Array(await nfe.arrayBuffer()));
    const bancoSha=await arquivarPermanente(a.db,b2,a.titular,"ofx",new Uint8Array(await ofx.arrayBuffer()));
    const identidade=(s:string)=>hashDocumento(new TextEncoder().encode(s));
    const {data,error}=await a.db.rpc("confirmar_conciliacao_conta",{
      p_conta_hash:par.contaHash,
      p_titular:a.titular,p_nota_hash:identidade(par.nota.id),p_banco_hash:identidade(par.extrato.id),
      p_data_nota:par.nota.data,p_data_extrato:par.extrato.data,p_centavos:par.nota.centavos,p_natureza:par.nota.natureza,
      p_categoria:categoria,p_descricao:descricao,p_pagamento:pagamento,p_nota_sha256:notaSha,p_extrato_sha256:bancoSha});
    if(error) return json({ok:false,arquivado:true,erro:"Documentos preservados; contabilização não confirmada. Consulte os lançamentos antes de repetir."},503);
    if (["criado","existente"].includes(data?.status)) return json({ok:true,arquivado:true,contabilizado:true,status:data.status},data.status==="criado"?201:200);
    return json({ok:false,arquivado:true,contabilizado:false,erro:data?.status==="revisar_legado"?"Possível lançamento existente: revise no Financeiro, sem lançar novamente.":"Vínculo não contabilizado. Revise possíveis conflitos ou tente mais tarde."},409);
  } catch(e) {
    const status=e instanceof LimiteArquivo?429:e instanceof ArquivoPendente?409:503;
    return json({ok:false,erro:status===429?"Limite de armazenamento atingido.":status===409?"Envio pendente de verificação. Nenhuma nova versão foi solicitada.":"Operação não confirmada. Consulte o Financeiro antes de repetir."},status);
  }
}
