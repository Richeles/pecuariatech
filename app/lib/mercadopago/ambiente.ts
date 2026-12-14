type MercadoPagoEnv = Record<string, string | undefined>;

export function resolverAmbienteMercadoPago(env: MercadoPagoEnv = process.env) {
  const producao = env.VERCEL_ENV === "production";

  // Checkout e webhook devem usar credenciais da mesma aplicação.
  const token = (producao
    ? env.MERCADOPAGO_ACCESS_TOKEN
    : env.MERCADOPAGO_ACCESS_TOKEN_TESTE)?.trim();
  const urlSupabase = env.NEXT_PUBLIC_SUPABASE_URL;
  const urlSupabaseTeste = env.MERCADOPAGO_TEST_SUPABASE_URL;
  const bancoConfigurado = producao || Boolean(urlSupabaseTeste && urlSupabaseTeste === urlSupabase);

  const origemTesteConfigurada = env.MERCADOPAGO_TEST_SITE_URL ??
    (env.VERCEL_URL ? `https://${env.VERCEL_URL}` : null);
  let origemTeste: string | null = null;

  if (!producao && origemTesteConfigurada) {
    try {
      const url = new URL(origemTesteConfigurada);
      if (url.protocol === "https:" && !url.username && !url.password) {
        origemTeste = url.origin;
      }
    } catch {
      // A preferência de teste exige um endereço HTTPS válido.
    }
  }

  return { producao, token, bancoConfigurado, origemTeste };
}

export function resolverLinkCheckout(
  producao: boolean,
  preferencia: { init_point?: string; sandbox_init_point?: string },
): string | undefined {
  return producao ? preferencia.init_point : preferencia.sandbox_init_point;
}
