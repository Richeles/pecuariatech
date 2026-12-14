import { createHmac, timingSafeEqual } from "node:crypto";

type OfertaCheckout = {
  referencia: string;
  campanhaId: string;
  aplicadaEm: string;
  desconto: number;
  baseCentavos: number;
  finalCentavos: number;
};

export function assinarOfertaCheckout(oferta: OfertaCheckout, segredo: string): string {
  const campos = [
    "pecuariatech:oferta-checkout:v1:BRL",
    oferta.referencia,
    oferta.campanhaId,
    oferta.aplicadaEm,
    oferta.desconto,
    oferta.baseCentavos,
    oferta.finalCentavos,
  ];

  return createHmac("sha256", segredo).update(JSON.stringify(campos)).digest("hex");
}

export function validarOfertaPaga(
  metadata: Record<string, unknown>,
  referencia: string,
  valorPagoCentavos: number,
  segredo: string,
): boolean {
  const assinatura = metadata.promocao_assinatura;
  const campanhaId = metadata.promocao_id;
  const aplicadaEm = metadata.promocao_aplicada_em;
  const desconto = Number(metadata.desconto_percentual);
  const baseCentavos = Number(metadata.preco_base_centavos);
  const finalCentavos = Number(metadata.preco_final_centavos);

  if (
    typeof assinatura !== "string" || !/^[0-9a-f]{64}$/.test(assinatura) ||
    typeof campanhaId !== "string" || !campanhaId ||
    typeof aplicadaEm !== "string" || !Number.isFinite(Date.parse(aplicadaEm)) ||
    !Number.isInteger(desconto) || desconto < 0 || desconto > 75 ||
    !Number.isSafeInteger(baseCentavos) || !Number.isSafeInteger(finalCentavos) ||
    finalCentavos <= 0 || finalCentavos !== Math.round(baseCentavos * (100 - desconto) / 100) ||
    finalCentavos !== valorPagoCentavos
  ) {
    return false;
  }

  const esperada = assinarOfertaCheckout(
    { referencia, campanhaId, aplicadaEm, desconto, baseCentavos, finalCentavos },
    segredo,
  );

  return timingSafeEqual(Buffer.from(assinatura, "hex"), Buffer.from(esperada, "hex"));
}
