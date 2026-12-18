import type { SupabaseClient } from "@supabase/supabase-js";
import type { RtvContext } from "./context";

type Venda = { assinatura_id: string; produtor_user_id: string };
export type Extrato = {
  plano: string;
  status: string;
  vencimento: string | null;
  registros: {
    data: string;
    limite: string;
    percentual: number;
    bruta: number;
    ajustes: number;
    liquida: number;
    situacao: string;
    pagoEm: string | null;
  }[];
};

function centavos(valor: string | number) {
  const n = Math.round(Number(valor) * 100);
  if (valor == null || !Number.isSafeInteger(n)) throw Error("valor_invalido");
  return n;
}

// Somente IDs vindos das vendas atribuídas e das indicações conferidas no servidor.
// O cliente privilegiado só lê a vigência. Comissões e ajustes mantêm a sessão e RLS do RTV.
export async function lerExtratos(ctx: RtvContext, service: SupabaseClient, vendas: Venda[]) {
  const extratos = new Map<string, Extrato>();
  if (!vendas.length) return extratos;
  const titular = new Map(vendas.map(v => [v.assinatura_id, v.produtor_user_id]));
  const assinaturas = await service.from("assinaturas")
    .select("id,user_id,plano,status,data_fim").in("id", [...titular.keys()]);
  if (assinaturas.error) throw Error("vigencias_indisponiveis");
  for (const a of assinaturas.data ?? []) {
    if (a.user_id && titular.get(a.id) === a.user_id) {
      extratos.set(a.id, { plano:a.plano, status:a.status, vencimento:a.data_fim, registros:[] });
    }
  }
  if (!extratos.size) return extratos;
  // Cada página pode ter vários pagamentos da mesma assinatura. Não truncar estornos.
  const rtvId = ctx.rtv.id;
  const tamanho = 100;
  for (let pos = 0; ; pos += tamanho) {
    const res = await ctx.supabase.from("rtv_comissoes")
      .select("id,rtv_id,produtor_user_id,assinatura_id,percentual,valor_comissao,status,situacao_repasse,ocorrido_em,limite_comissao_em,pago_em")
      .eq("rtv_id", rtvId).in("assinatura_id", [...extratos.keys()])
      .order("ocorrido_em", {ascending:false}).order("id").range(pos,pos+tamanho-1);
    if (res.error || !res.data) throw Error("comissoes_indisponiveis");
    const registros = res.data.filter(c => c.rtv_id === rtvId && extratos.has(c.assinatura_id)
      && titular.get(c.assinatura_id) === c.produtor_user_id);
    const ajustes = new Map<string, number>();
    if (registros.length) {
      const ids = registros.map(c => c.id);
      for (let inicio = 0; ; inicio += tamanho) {
        const estornos = await ctx.supabase.from("rtv_comissoes_ajustes")
          .select("comissao_id,rtv_id,valor_ajuste").eq("rtv_id", rtvId).in("comissao_id", ids)
          .order("id").range(inicio,inicio+tamanho-1);
        if (estornos.error || !estornos.data) throw Error("ajustes_indisponiveis");
        for (const a of estornos.data) {
          if (a.rtv_id !== rtvId || !ids.includes(a.comissao_id)) continue;
          ajustes.set(a.comissao_id, (ajustes.get(a.comissao_id) ?? 0) + centavos(a.valor_ajuste));
        }
        if (estornos.data.length < tamanho) break;
      }
    }
    for (const c of registros) {
      const bruta = centavos(c.valor_comissao);
      const ajuste = ajustes.get(c.id) ?? 0;
      extratos.get(c.assinatura_id)!.registros.push({
        data:c.ocorrido_em, limite:c.limite_comissao_em, percentual:Number(c.percentual),
        bruta, ajustes:ajuste, liquida:bruta + ajuste,
        situacao:c.status === "estornada" ? "estornada" : c.situacao_repasse, pagoEm:c.pago_em,
      });
    }
    if (res.data.length < tamanho) break;
  }
  return extratos;
}
