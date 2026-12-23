import { createClient } from "@supabase/supabase-js";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";
import { lerArquivo } from "@/app/lib/financeiro/conciliacao-local";
import { identificarContaOfx } from "@/app/services/financeiro/documentos";
import { origemFinanceira } from "../_lib/origem";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const json = (dados: object, status=200) => Response.json(dados,{ status, headers:{"Cache-Control":"private, no-store"} });
async function acesso(req: Request) {
  const op = await requireNonRtvOperationalAccess();
  if (op.allowed === false) return { response:json({ok:false},op.status) } as const;
  const gate = await requireBenefitSSR("financeiro_profissional",req);
  if (!gate.allowed) return { response:json({ok:false},gate.httpStatus) } as const;
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL, key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return {response:json({ok:false},503)} as const;
  return { titular:op.userId, db:createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}) } as const;
}
export async function GET(req: Request) {
  try {
    const a=await acesso(req); if ("response" in a) return a.response;
    const {data,error}=await a.db.from("financeiro_contas_bancarias")
      .select("apelido,banco,final,criado_em").eq("titular",a.titular).order("criado_em").limit(50);
    return error ? json({ok:false},503) : json({ok:true,contas:data??[]});
  } catch { return json({ok:false},503); }
}
export async function POST(req: Request) {
  try {
    if (!origemFinanceira(req)) return json({ok:false},403);
    const a=await acesso(req); if ("response" in a) return a.response;
    const bytes=Number(req.headers.get("content-length"));
    if (!Number.isSafeInteger(bytes)||bytes<1||bytes>2150000) return json({ok:false,erro:"Arquivo acima de 2 MB ou inválido."},413);
    if (!req.headers.get("content-type")?.startsWith("multipart/form-data;")) return json({ok:false},400);
    const f=await req.formData(), arquivo=f.get("extrato"), nome=f.get("apelido"), confirmar=f.get("confirmar"), cod=f.get("codificacao");
    if (!(arquivo instanceof File)||!/\.(ofx|qfx|qbo)$/i.test(arquivo.name)||arquivo.size<1||arquivo.size>2097152||
        typeof nome!=="string"||nome.trim().length<1||nome.trim().length>80||confirmar!=="sim"||
        (cod!=="auto"&&cod!=="utf-8"&&cod!=="windows-1252")) return json({ok:false,erro:"Confira os campos e confirme a titularidade."},400);
    let conta:ReturnType<typeof identificarContaOfx>;
    try { conta=identificarContaOfx(await lerArquivo(arquivo,cod)); }
    catch { return json({ok:false,erro:"Extrato bancário incompatível."},422); }
    // Extrato utilizado exclusivamente para identificar a conta; não persistir transações ou número completo.
    const {data,error}=await a.db.rpc("cadastrar_financeiro_conta_bancaria",{
      p_titular:a.titular,p_conta_hash:conta.hash,p_apelido:nome.trim(),p_banco:conta.banco,p_final:conta.final,
    });
    if (error) return json({ok:false,erro:"Cadastro não confirmado."},503);
    if (data?.status==="cheio") return json({ok:false,erro:"Limite de 50 contas por titular."},409);
    if (data?.status!=="criado"&&data?.status!=="existente") return json({ok:false,erro:"Cadastro não confirmado."},409);
    return json({ok:true,status:data.status},data.status==="criado"?201:200);
  } catch { return json({ok:false,erro:"Cadastro não confirmado."},503); }
}
