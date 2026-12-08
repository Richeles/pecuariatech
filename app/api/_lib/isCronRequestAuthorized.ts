import { Buffer } from "node:buffer";
import { timingSafeEqual } from "node:crypto";

/**
 * Autoriza somente chamadas agendadas que apresentem o segredo do Vercel Cron.
 * Falha fechada quando CRON_SECRET não está configurado.
 */
export function isCronRequestAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  const authorization = request.headers.get("authorization")?.trim();

  if (!secret || !authorization) return false;

  const expected = Buffer.from(`Bearer ${secret}`, "utf8");
  const received = Buffer.from(authorization, "utf8");

  return (
    expected.length === received.length &&
    timingSafeEqual(expected, received)
  );
}
