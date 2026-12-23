import { NextRequest, NextResponse } from "next/server";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";
import { montarPlanejamentoRegional, PlanejamentoRegionalInvalido } from "@/app/services/pastagem/planejamentoRegional";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const json = (body: unknown, status=200) => NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
export async function GET(req: NextRequest) {
  try {
    const access=await requireNonRtvOperationalAccess();
    if (access.allowed === false) return json({ok:false,error:access.reason},access.status);
    const gate=await requireBenefitSSR("pastagem",req);
    if (!gate.allowed) return json({ok:false,error:gate.reason},gate.httpStatus);
    const params=req.nextUrl.searchParams;
    if (params.toString().length>700) return json({ok:false,error:"Consulta muito extensa."},413);
    const fields=["uf","ambiente","situacao","drenagem","fertilidade","area","categoria","sistema"];
    if ([...params.keys()].some(k=>!fields.includes(k)) || fields.some(k=>params.getAll(k).length!==1)) {
      return json({ok:false,error:"Informe uma única vez todos os parâmetros de contexto."},400);
    }
    return json({ok:true,data:montarPlanejamentoRegional(Object.fromEntries(params))});
  } catch(error) {
    if (error instanceof PlanejamentoRegionalInvalido) return json({ok:false,error:error.message},422);
    return json({ok:false,error:"Planejamento regional indisponível."},503);
  }
}
