import type { Extrato } from "@/app/api/rtv/_lib/extrato";

const nomes: Record<string,string> = {
  basico:"Básico", profissional:"Profissional", ultra:"Ultra", empresarial:"Empresarial",
  premium_dominus:"Dominus 360°", dominus:"Dominus 360°",
};
const repasses: Record<string,[string,string]> = {
  pendente:["Pendente","Pendiente"], liberada:["Liberada","Liberada"],
  paga:["Paga","Pagada"], suspensa:["Suspensa","Suspendida"], estornada:["Estornada","Reembolsada"],
};

export default function ExtratoVenda({es,email,atribuicao,extrato}:{
  es:boolean; email:string; atribuicao:string; extrato:Extrato | null;
}) {
  const local = es ? "es" : "pt-BR";
  const moeda = new Intl.NumberFormat(local,{style:"currency",currency:"BRL"});
  const valor = (n:number) => moeda.format(n/100);
  function data(s:string | null) {
    if (!s) return "—";
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s.split("-").reverse().join("/");
    return new Date(s).toLocaleDateString(local,{timeZone:"America/Campo_Grande"});
  }
  return <article className="rounded-xl border border-[#dbe7de] p-4 text-sm text-[#173222]">
    <h3 className="break-all font-semibold">{email || "Cliente vinculado"}</h3>
    <p className="text-[#557564]">{es ? "Asignada el" : "Atribuída em"} {data(atribuicao)}</p>
    {!extrato ? <p role="status">{es ? "Detalle no disponible." : "Extrato indisponível. Tente novamente."}</p> :
      <>
        <p className="mt-2">{nomes[extrato.plano] ?? extrato.plano} · {extrato.status} · {es ? "Vencimiento" : "Vencimento"} <strong>{data(extrato.vencimento)}</strong></p>
        {!extrato.registros.length && <p className="mt-2 text-[#557564]">{es ? "Sin comisión registrada." : "Nenhuma comissão registrada."}</p>}
        {extrato.registros.map((linha,i) => <div className="mt-3 border-t border-[#dbe7de] pt-3" key={i}>
          <p>{data(linha.data)} · {linha.percentual}% · <strong>{repasses[linha.situacao]?.[es?1:0] ?? "—"}</strong>
            {linha.pagoEm && " · " + data(linha.pagoEm)}</p>
          <dl className="mt-2 grid gap-2 sm:grid-cols-3">
            <div><dt>{es ? "Comisión bruta" : "Comissão bruta"}</dt><dd>{valor(linha.bruta)}</dd></div>
            <div><dt>Ajustes</dt><dd>{valor(linha.ajustes)}</dd></div>
            <div><dt>{es ? "Comisión neta" : "Comissão líquida"}</dt><dd className="font-bold">{valor(linha.liquida)}</dd></div>
          </dl>
          <p className="mt-2 text-xs text-[#557564]">{es ? "Fin del período de comisión" : "Fim do período de comissão"} · {data(linha.limite)}</p>
        </div>)}
      </>}
  </article>;
}
