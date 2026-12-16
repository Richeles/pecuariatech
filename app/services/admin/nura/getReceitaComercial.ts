import type { SupabaseClient } from "@supabase/supabase-js";

type Total = { quantidade: number; centavos: number };

export type ReceitaComercial = {
  assinaturas: Total | null;
  migracoes: Total | null;
  direto: Total | null;
  gratuidades: number | null;
  emRevisao: number | null;
};

type Pagamento = { payment_id: string; valor: number | string };

const horario = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  timeZoneName: "longOffset",
});

function inicioLocal(data: string) {
  const offset = horario.formatToParts(new Date(data + "T12:00:00Z"))
    .find(parte => parte.type === "timeZoneName")?.value.replace("GMT", "");
  return new Date(data + "T00:00:00" + (offset || "+00:00")).toISOString();
}

function totalizar(valores: number[]): Total | null {
  if (valores.some(valor => !Number.isSafeInteger(valor) || valor <= 0)) return null;
  const centavos = valores.reduce((soma, valor) => soma + valor, 0);
  return Number.isSafeInteger(centavos) ? { quantidade: valores.length, centavos } : null;
}

export function classificarPagamentos(pagamentos: Pagamento[], migracoes: Set<string>) {
  const unicos = new Map<string, number>();
  for (const pagamento of pagamentos) {
    const centavos = Math.round(Number(pagamento.valor) * 100);
    if (!pagamento.payment_id || (unicos.has(pagamento.payment_id) &&
        unicos.get(pagamento.payment_id) !== centavos)) {
      return { assinaturas: null, migracoes: null };
    }
    unicos.set(pagamento.payment_id, centavos);
  }
  const assinaturas: number[] = [];
  const diferencas: number[] = [];
  for (const [id, valor] of unicos) {
    (migracoes.has(id) ? diferencas : assinaturas).push(valor);
  }
  return { assinaturas: totalizar(assinaturas), migracoes: totalizar(diferencas) };
}

async function localizarMigracoes(db: SupabaseClient, ids: string[]) {
  const encontrados = new Set<string>();
  for (let inicio = 0; inicio < ids.length; inicio += 80) {
    const { data, error } = await db.from("cotacoes_migracao_assinatura")
      .select("payment_id").in("payment_id", ids.slice(inicio, inicio + 80))
      .not("liquidada_em", "is", null);
    if (error) return null;
    for (const linha of data ?? []) encontrados.add(linha.payment_id);
  }
  return encontrados;
}

export async function getReceitaComercial(
  db: SupabaseClient,
  primeiroDia: string,
  fimExclusivo: string,
): Promise<ReceitaComercial> {
  const parcial = { assinaturas: null, migracoes: null, direto: null, gratuidades: null, emRevisao: null };
  try {
    const inicio = inicioLocal(primeiroDia);
    const fim = inicioLocal(fimExclusivo);
    const [pagamentos, revisao, direto, gratuito] = await Promise.all([
      db.from("financeiro_logs").select("payment_id,valor", { count: "exact" })
        .eq("origem", "mercadopago").eq("evento", "approved").eq("moeda", "BRL")
        .eq("validado", true).not("payment_id", "is", null)
        .like("external_reference", "%|%|%")
        .gte("criado_em", inicio).lt("criado_em", fim).limit(1000),
      db.from("financeiro_logs").select("id", { count: "exact", head: true })
        .eq("origem", "mercadopago").eq("evento", "approved").eq("moeda", "BRL")
        .eq("validado", false).gte("criado_em", inicio).lt("criado_em", fim),
      db.from("cooperativa_pacotes").select("centavos:total_centavos::text", { count: "exact" })
        .eq("meio_pagamento", "banco").not("pagamento_direto_confirmado_por", "is", null)
        .is("suspenso_em", null).gte("pago_em", inicio).lt("pago_em", fim).limit(1000),
      db.from("cooperativa_pacotes").select("id", { count: "exact", head: true })
        .eq("meio_pagamento", "gratuidade")
        .gte("gratuidade_liberada_em", inicio).lt("gratuidade_liberada_em", fim),
    ]);
    const linhas = pagamentos.data as Pagamento[] | null;
    const migracoes = !pagamentos.error && linhas && pagamentos.count === linhas.length
      ? await localizarMigracoes(db, linhas.map(linha => linha.payment_id))
      : null;
    return {
      ...(linhas && migracoes ? classificarPagamentos(linhas, migracoes) : parcial),
      direto: !direto.error && direto.data && direto.count === direto.data.length
        ? totalizar(direto.data.map(linha => Number(linha.centavos))) : null,
      gratuidades: gratuito.error ? null : gratuito.count,
      emRevisao: revisao.error ? null : revisao.count,
    };
  } catch {
    return parcial;
  }
}
