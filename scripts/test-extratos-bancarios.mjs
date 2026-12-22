// Node 24; fixtures sintéticos. Sem tráfego externo ou credenciais.
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
registerHooks({resolve(specifier, context, next) {
  return next(specifier === "./conciliacao-local" ? "./conciliacao-local.ts" : specifier, context);
}});
const {lerCsvBancario, lerCnab240, lerExtratoBancario} = await import("../app/lib/financeiro/extratos-bancarios.ts");
const {unir} = await import("../app/lib/financeiro/conciliacao-local.ts");
const conta = "Banco teste / conta agrícola";
const pt = {conta, decimal:"virgula"}, en = {conta,decimal:"ponto"};
const csv = "Data;Descrição;Valor;Identificador\n01/12/2026;\"Compra; exemplo\";-1.234,56;a1\n2026-12-02;Venda;250,40;a2";
const csvSemId = "Data,Descrição,Valor\n2026-12-01,Compra teste,-12.30\n2026-12-01,Compra teste,-12.30";
function linha(campos) {
  const chars = Array(240).fill(" ");
  for (const [inicio,v] of campos) for(let i=0;i<v.length;i++) chars[inicio-1+i]=v[i];
  return chars.join("");
}
const prefix = [[1,"9990001"],[53,"12345000000012345600"]];
const header=linha([...prefix,[8,"1E04"],[14,"033"],[143,"01122026"],[171,"BRL00001"]]);
const detalhe=(id,dia,valor,sinal,doc)=>linha([...prefix,[8,"3"],[9,String(id).padStart(5,"0")],[14,"E"],[143,dia],[151,String(valor).padStart(18,"0")],[169,sinal],[177,"EXEMPLO"],[202,doc]]);
const trailer=linha([...prefix,[8,"5"],[171,"000004"],[177,"000000000000012345"],[195,"000000000000005000"]]);
const cnab=[header,detalhe(1,"01122026",12345,"D","A1"),detalhe(2,"02122026",5000,"C","A2"),trailer].join("\r\n");
const cnabCompleto=[linha([[1,"99900000"]]),cnab,linha([[1,"99999999"],[18,"000001"],[24,"000006"]])].join("\r\n");
const ofx='<OFX><STMTRS><CURDEF>BRL\n<BANKID>999\n<ACCTID>123\n<STMTTRN><DTPOSTED>20261201\n<TRNAMT>-12.3\n<FITID>teste\n</STMTTRN></STMTRS></OFX>';
const tests = [
 ["CSV pt-BR",()=>assert.deepEqual(lerCsvBancario(csv,pt).map(x=>[x.centavos,x.natureza]),[[123456,"despesa"],[25040,"receita"]])],
 ["CSV aspas",()=>assert.equal(lerCsvBancario(csv,pt)[0].descricao,"Compra; exemplo")],
 ["CSV inglês",()=>assert.equal(lerCsvBancario("Date,Description,Amount,ID\n2026-12-01,Cattle,12.34,x",en)[0].centavos,1234)],
 ["CSV colunas débito/crédito",()=>assert.equal(lerCsvBancario("Data;Histórico;Crédito;Débito;ID\n01/12/2026;Teste;0;5,15;a",pt)[0].natureza,"despesa")],
 ["CSV sinais conflitantes",()=>assert.throws(()=>lerCsvBancario("Data;Histórico;Crédito;Débito;ID\n01/12/2026;Teste;1;5;a",pt))],
 ["CSV sem conta",()=>assert.throws(()=>lerCsvBancario(csv,{...pt,conta:""}))],
 ["CSV valor ambíguo",()=>assert.throws(()=>lerCsvBancario(csv,en))],
 ["CSV ID duplicado",()=>assert.throws(()=>lerCsvBancario(csv.replace("a2","a1"),pt))],
 ["CSV data inválida",()=>assert.throws(()=>lerCsvBancario(csv.replace("01/12/2026","31/02/2026"),pt))],
 ["CSV inválido",()=>assert.throws(()=>lerCsvBancario(csv+"\nlinha",pt))],
 ["CSV sem ID: preserva duas transações iguais e deduplica reimportação exata",async()=>{const a=await lerExtratoBancario(csvSemId,"teste.csv",en); assert.equal(a.length,2);assert.equal(unir(a,await lerExtratoBancario(csvSemId,"outro.csv",en)).length,2)}],
 ["TSV",async()=>assert.equal((await lerExtratoBancario("Data\tDescrição\tValor\tID\n01/12/2026\tTeste\t1,00\tx","teste.tsv",pt))[0].centavos,100)],
 ["CNAB240 segmento E",()=>assert.deepEqual(lerCnab240(cnab).map(x=>[x.centavos,x.natureza]),[[12345,"despesa"],[5000,"receita"]])],
 ["CNAB envelope completo",()=>assert.equal(lerCnab240(cnabCompleto).length,2)],
 ["CNAB envelope total divergente",()=>assert.throws(()=>lerCnab240(cnabCompleto.replace("000001000006","000001000007")))],
 ["CNAB reimportação idempotente na sessão",()=>assert.equal(unir(lerCnab240(cnab),lerCnab240(cnab)).length,2)],
 ["CNAB formato cobrança bloqueado",()=>assert.throws(()=>lerCnab240(cnab.replace("1E04","1C01")))],
 ["CNAB outro segmento bloqueado",()=>assert.throws(()=>lerCnab240(cnab.replace("00001E","00001T")))],
 ["CNAB versão incompatível",()=>assert.throws(()=>lerCnab240(cnab.replace("033","035")))],
 ["CNAB trailer incorreto",()=>assert.throws(()=>lerCnab240(cnab.replace("000000000000012345","000000000000012346")))],
 ["CNAB truncado",()=>assert.throws(()=>lerCnab240(cnab.slice(0,-1)))],
 ["CNAB400 rejeitado",()=>assert.throws(()=>lerCnab240("0".repeat(400)))],
 ["QFX",async()=>assert.equal((await lerExtratoBancario(ofx,"teste.qfx",pt))[0].centavos,1230)],
 ["QBO",async()=>assert.equal((await lerExtratoBancario(ofx,"teste.qbo",pt))[0].centavos,1230)],
 ["OFC proprietário não interpretado como OFX",async()=>assert.rejects(lerExtratoBancario(ofx,"teste.ofc",pt))],
 ["XML DTD rejeitado antes do browser",async()=>assert.rejects(lerExtratoBancario('<!DOCTYPE Document><Document/>',"teste.xml",pt))],
];
for(const [nome, teste] of tests){await teste();console.log("OK",nome);}
console.log(tests.length+" testes de extratos aprovados.");
