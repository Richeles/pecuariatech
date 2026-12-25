import { NextResponse } from "next/server";
import { requireNonRtvOperationalAccess } from "./requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";

export async function denyEngorda(req: Request, id: string, benefit: "engorda_base" | "engorda_ultra") {
  const actor = await requireNonRtvOperationalAccess();
  if ("reason" in actor) return NextResponse.json({ok:false, ativo:false, reason:actor.reason}, {status:actor.status});
  if (id !== actor.userId) return NextResponse.json({ok:false, ativo:false, reason:"identity_mismatch"}, {status:403});
  const gate = await requireBenefitSSR(benefit, req);
  if (!gate.allowed) return NextResponse.json({ok:false, ativo:false, reason:gate.reason}, {status:gate.httpStatus});
  return null;
}
