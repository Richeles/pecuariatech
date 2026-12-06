import { NextResponse } from "next/server";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";

export async function GET(request: Request) {
  try {
    const operationalAccess = await requireNonRtvOperationalAccess();

    if (operationalAccess.allowed === false) {
      return NextResponse.json(
        { ok: false, locked: true, reason: operationalAccess.reason },
        { status: operationalAccess.status }
      );
    }

    // CFO Autônomo e especialistas fazem parte do benefício Dominus.
    const gate = await requireBenefitSSR("cfo", request);

    if (!gate.allowed) {
      return NextResponse.json(
        {
          ok: false,
          locked: true,
          reason: "Plano não inclui especialistas da Engorda.",
        },
        { status: gate.httpStatus }
      );
    }

    // Resposta neutra (sem prescrição, sem risco legal)
    return NextResponse.json({
      ok: true,
      domain: "engorda",
      specialists: {
        zootecnista: {
          foco: "Desempenho e ganho",
          mensagem:
            "Avaliar ajuste de manejo e dieta para maximizar ganho sem elevar risco.",
        },
        cfo: {
          foco: "Margem e custo",
          mensagem:
            "Monitorar custo/dia e ponto de equilíbrio antes de estender ciclo.",
        },
        risco_esg: {
          foco: "Conformidade e risco",
          mensagem:
            "Manter rastreabilidade ambiental e sanitária para evitar penalizações.",
        },
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      {
        ok: false,
        error: "Falha ao avaliar especialistas da Engorda",
      },
      { status: 500 }
    );
  }
}
