import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import { catalogoUF, perfilUF, montarPlanejamentoRegional, PlanejamentoRegionalInvalido, referencias } from "../app/services/pastagem/planejamentoRegional.ts";
let count=0;
const test=(cond,msg)=>{assert.ok(cond,msg);count++};
const eq=(a,b)=>{assert.deepEqual(a,b);count++};
const invalid=(d)=>{assert.throws(()=>montarPlanejamentoRegional(d),PlanejamentoRegionalInvalido);count++};
const ufs="AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ").sort();
eq(Object.keys(catalogoUF).sort(),ufs);
eq(new Set(Object.values(catalogoUF).map(p=>p.regiao)).size,5);
const base={uf:"TO",ambiente:"tropical_sazonal",situacao:"seca",drenagem:"boa",fertilidade:"media",area:"formada",categoria:"recria",sistema:"pasto"};
for(const [uf,p] of Object.entries(catalogoUF)){
  test(p.foco.length>25,uf);test(p.ambientes.length>0,uf);test(p.refs.every(r=>Object.hasOwn(referencias,r)),uf);
  for(const ambiente of p.ambientes){
    const r=montarPlanejamentoRegional({...base,uf,ambiente});
    eq(r.perfil.uf,uf);eq(r.horizontes.length,4);eq(r.aptidao_confirmada,false);
    test(r.fontes.some(f=>f.id==="uf-"+uf),uf);
    test(r.fontes.every(f=>/^https:\/\//.test(f.url)),uf);
    if(["inundavel","campo_nativo"].includes(ambiente))eq(r.candidatos.length,0);
  }
}
const r=montarPlanejamentoRegional(base);
test(r.candidatos.some(x=>x.includes("Urochloa")));test(r.suplementacao.some(x=>x.includes("estiagem")||x.includes("volumoso")));
test(!montarPlanejamentoRegional({...base,fertilidade:"baixa"}).candidatos.some(x=>x.includes("Mombaça")));
const semi=montarPlanejamentoRegional({...base,uf:"CE",ambiente:"semiarido"});
test(semi.candidatos.some(v=>v.includes("Palma")&&v.includes("não como gramínea")));
const sul=montarPlanejamentoRegional({...base,uf:"SC",ambiente:"subtropical",situacao:"frio"});
test(sul.candidatos.some(v=>v.includes("azevém")));
for(const mudanca of [{area:"nativa"},{area:"desconhecida"},{drenagem:"ruim"},{fertilidade:"desconhecida"},{drenagem:"desconhecida"},{ambiente:"desconhecido"},{situacao:"inundacao"},{situacao:"desconhecida"}]){
  const bloqueado=montarPlanejamentoRegional({...base,...mudanca});
  eq(bloqueado.candidatos.length,0);test(bloqueado.alertas.length>0);
}
for(const mod of [{uf:"ZZ"},{uf:"__proto__"},{uf:"to"},{ambiente:"subtropical"},{situacao:"inexistente"},{area:"__proto__"},{drenagem:60},{categoria:null},{sistema:"inventado"},{sistema:undefined}])invalid({...base,...mod});
invalid(null);invalid({});invalid([]);
eq(perfilUF("constructor"),null);
const route=readFileSync(new URL("../app/api/pastagem/planejamento-regional/route.ts",import.meta.url),"utf8");
test(route.includes('requireBenefitSSR("pastagem",req)'));test(route.includes("requireNonRtvOperationalAccess()"));test(route.includes("private, no-store"));test(!/\.(insert|update|upsert|rpc)\(|fetch\(/.test(route));
console.log("Planejamento regional: "+count+" verificações aprovadas, 27 UFs, 5 regiões.");
