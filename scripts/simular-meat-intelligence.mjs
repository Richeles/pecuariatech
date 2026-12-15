import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";

const endpoint = "/api/engorda/animais";
const totalAnimais = 15_000;
const animaisPorLote = 5_000;
const tamanhoPagina = 100;

// Fixtures isoladas com os campos de associação já retornados pela Engorda.
const dados = Array.from({ length: totalAnimais }, (_, i) => {
  const lote = Math.floor(i / animaisPorLote) + 1;
  const animalId = `animal-${i + 1}`;
  const engordaId = `lote-${lote}`;
  return {
    id: `vinculo-${i + 1}`,
    user_id: "produtor-simulacao",
    animal_id: animalId,
    engorda_id: engordaId,
    data_entrada: "2026-06-01",
    data_saida: null,
    animal: { id: animalId, brinco: `TESTE-${i + 1}` },
    engorda: { id: engordaId, lote: `Lote ${lote}` },
  };
});
dados.push({ ...dados[0], id: "vinculo-externo", user_id: "outro-produtor" });

// Este adaptador local propõe paginação opt-in na rota existente.
// Em produção, identidade, plano e Admin Master vêm da sessão validada no servidor.
function consultarPagina(sessao, pagina) {
  if (!sessao) return { status: 401 };
  if (sessao.rtv || !(sessao.adminMaster || (
    sessao.ativo && sessao.plano === "premium_dominus"
  ))) return { status: 403 };

  const visiveis = dados.filter(registro => registro.user_id === sessao.userId);
  const inicio = pagina * tamanhoPagina;
  return {
    status: 200,
    associations: visiveis.slice(inicio, inicio + tamanhoPagina),
    proximaPagina: inicio + tamanhoPagina < visiveis.length ? pagina + 1 : null,
  };
}

const dominus = { userId: "produtor-simulacao", ativo: true, plano: "premium_dominus" };
assert.equal(consultarPagina(null, 0).status, 401);
for (const plano of ["basico", "profissional", "ultra", "empresarial"]) {
  assert.equal(consultarPagina({ ...dominus, plano }, 0).status, 403);
}
assert.equal(consultarPagina({ ...dominus, ativo: false }, 0).status, 403);
assert.equal(consultarPagina({ ...dominus, rtv: true }, 0).status, 403);
const respostaAdmin = consultarPagina({
  userId: "admin-simulacao", adminMaster: true,
}, 0);
assert.equal(respostaAdmin.status, 200);
assert.equal(respostaAdmin.associations.length, 0);

const inicio = performance.now();
const animais = new Set();
const porLote = new Map();
let pagina = 0;
let paginas = 0;
let maiorRespostaBytes = 0;
while (pagina !== null) {
  const resposta = consultarPagina(dominus, pagina);
  paginas++;
  maiorRespostaBytes = Math.max(maiorRespostaBytes, Buffer.byteLength(JSON.stringify(resposta)));

  for (const registro of resposta.associations) {
    assert.equal(registro.user_id, dominus.userId);
    assert.equal(registro.animal?.id, registro.animal_id);
    assert.equal(registro.engorda?.id, registro.engorda_id);
    animais.add(registro.animal_id);
    porLote.set(registro.engorda.lote, (porLote.get(registro.engorda.lote) ?? 0) + 1);
  }

  pagina = resposta.proximaPagina;
}

assert.equal(animais.size, totalAnimais);
assert.equal(porLote.size, 3);
assert.deepEqual([...porLote.values()], Array(3).fill(animaisPorLote));
assert.equal(paginas, 150);
console.log(JSON.stringify({
  modo: "simulacao_local",
  endpointReutilizado: endpoint,
  animaisRastreados: animais.size,
  animaisPorLote: Object.fromEntries(porLote),
  paginas,
  maiorRespostaBytes,
  duracaoLocalMs: Number((performance.now() - inicio).toFixed(1)),
  rendimentoDeCarcaca: null,
  margemPorKg: null,
}, null, 2));
