// Testes rápidos de OFX, deduplicação e sugestão sem browser nem rede (Node 24).
import assert from "node:assert/strict";
import { lerOfx, lerNfe, unir, sugerir, lerArquivo } from "../app/lib/financeiro/conciliacao-local.ts";
const ofx = '<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL\n<BANKACCTFROM><BANKID>999\n<ACCTID>123456\n<ACCTTYPE>CHECKING\n</BANKACCTFROM><BANKTRANLIST><STMTTRN><DTPOSTED>20261203\n<TRNAMT>-159.90\n<FITID>teste-1\n<NAME>Fornecedor teste\n</STMTTRN></BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>';
const [e] = lerOfx(ofx);
const n = { id:"nota", data:"2026-12-01", centavos:15990, natureza:"despesa", descricao:"Nota exemplo" };
const tests = [
  ["ofx", () => assert.equal(e.centavos,15990)],
  ["despesa", () => assert.equal(e.natureza,"despesa")],
  ["receita", () => assert.equal(lerOfx(ofx.replace("-159.90","159.90"))[0].natureza,"receita")],
  ["conta", () => assert.ok(e.conta.endsWith("3456"))],
  ["moeda", () => assert.throws(() => lerOfx(ofx.replace("BRL","USD")))],
  ["ofx incompleto", () => assert.throws(() => lerOfx(ofx.replace("</STMTTRN>","")))],
  ["fitid", () => assert.throws(() => lerOfx(ofx.replace("<FITID>teste-1","")))],
  ["data inválida", () => assert.throws(() => lerOfx(ofx.replace("20261203","20260230")))],
  ["cents", () => assert.throws(() => lerOfx(ofx.replace("-159.90","-159.999")))],
  ["dedupe", () => assert.equal(unir([e],[e]).length,1)],
  ["contas distintas", () => assert.notEqual(lerOfx(ofx.replace("123456","223456"))[0].id,e.id)],
  ["conflito", () => assert.throws(()=>unir([e],[{...e,centavos:1}]))],
  ["sugestão", () => assert.equal(sugerir([n],[e]).nota,e.id)],
  ["ambiguidade", () => assert.equal(Object.keys(sugerir([n],[e,{...e,id:"outro"}])).length,0)],
  ["ambiguidade NF", () => assert.equal(Object.keys(sugerir([n,{...n,id:"outra"}],[e])).length,0)],
  ["data distante", () => assert.equal(Object.keys(sugerir([n],[{...e,data:"2026-12-10"}])).length,0)],
  ["valor diferente", () => assert.equal(Object.keys(sugerir([n],[{...e,centavos:15991}])).length,0)],
  ["natureza diferente", () => assert.equal(Object.keys(sugerir([n],[{...e,natureza:"receita"}])).length,0)],
  ["XML DTD bloqueado antes do parser", () => assert.throws(()=>lerNfe('<!DOCTYPE NFe SYSTEM "https://example.invalid"><NFe/>',"12345678901"),/não permitida/)],
  ["arquivo grande", async () => assert.rejects(lerArquivo(new File([new Uint8Array(2*1024*1024+1)],"grande.ofx")))],
];
for (const [nome, test] of tests) { await test(); console.log("OK",nome); }
console.log(tests.length+" testes aprovados. Sem rede ou dados reais.");
