import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
import { lerPartesCsv } from "../app/lib/csv-em-partes.ts";
import { processarFila } from "../app/lib/fila-importacao.ts";

import { dataPlanilha, dosePlanilha, cabecalhoPlanilha } from "../app/lib/importacao-operacional.ts";
import { serieGmd } from "../app/services/engorda/serieGmd.ts";

test("aceita datas brasileiras e ISO e rejeita data impossível", () => {
  assert.equal(dataPlanilha("29/02/2024"), "2024-02-29");
  assert.equal(dataPlanilha("2026-12-12"), "2026-12-12");
  assert.equal(dataPlanilha("29/02/2025"), null);
  assert.equal(dataPlanilha("2026-04-31"), null);
});

test("normaliza cabeçalhos e doses de planilha sem presumir unidade", () => {
  assert.equal(dosePlanilha("2,75"), 2.75);
  assert.equal(dosePlanilha("2.75"), 2.75);
  for (const invalida of ["", "-1", "0", "2 kg"]) assert.equal(dosePlanilha(invalida), null);
  assert.equal(cabecalhoPlanilha(" Data de Aplicação "), "data_de_aplicacao");
});

const associacao = {
  animal_id: "nelore",
  data_entrada: "2026-12-01",
  data_saida: "2026-12-04",
  peso_entrada_kg: 400,
  peso_saida_kg: 404,
};

test("GMD diário exige pesagem consecutiva e GMD de período usa os dias medidos", () => {
  const resultado = serieGmd([associacao], [
    { animal_id: "nelore", data: "2026-12-02", peso_kg: 402 },
    { animal_id: "fora-do-lote", data: "2026-12-02", peso_kg: 600 },
    { animal_id: "nelore", data: "2026-12-04", peso_kg: 500 },
  ], "2026-12-01", "2026-12-04");
  assert.deepEqual(resultado.dias.map(dia => dia.gmd_kg_dia), [null, 2, null, null]);
  assert.equal(resultado.animal_dias_medidos, 3);
  assert.equal(resultado.gmd_periodo_kg_dia, 4 / 3);
});

test("não cruza fases ou presume ganho sem duas pesagens dentro do período", () => {
  const primeiro = { ...associacao, data_saida: "2026-12-03", peso_saida_kg: null };
  const segundo = { ...associacao, data_entrada: "2026-12-03", peso_entrada_kg: null };
  const resultado = serieGmd([primeiro, segundo], [], "2026-12-01", "2026-12-04");
  assert.equal(resultado.gmd_periodo_kg_dia, null);
  assert.deepEqual(resultado.dias.map(dia => dia.gmd_kg_dia), [null, null, null, null]);
});

test("perda real de peso mantém o sinal no GMD", () => {
  const resultado = serieGmd([{ ...associacao, data_saida: "2026-12-02", peso_saida_kg: 398 }], [],
    "2026-12-01", "2026-12-02");
  assert.equal(resultado.gmd_periodo_kg_dia, -2);
  assert.equal(resultado.dias[1].gmd_kg_dia, -2);
});

test("GMD do primeiro dia usa a pesagem anterior sem somá-la ao GMD do período", () => {
  const resultado = serieGmd([associacao], [
    { animal_id: "nelore", data: "2026-12-02", peso_kg: 402 },
  ], "2026-12-02", "2026-12-04");
  assert.equal(resultado.dias[0].gmd_kg_dia, 2);
  assert.equal(resultado.gmd_periodo_kg_dia, 1);
  assert.equal(resultado.animal_dias_medidos, 2);
});

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("@/")) {
      return nextResolve(new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href, context);
    }
    return nextResolve(specifier, context);
  },
});

const { importarDieta } = await import("../app/services/nutricao/importarDieta.ts");
const { importarHistoricoSanitario } = await import("../app/services/rebanho/importarHistoricoSanitario.ts");

function bancoDeTeste() {
  const tabelas = {
    animais: [
      { id: "animal-01", user_id: "fazenda-a", brinco: "0001" },
      { id: "animal-02", user_id: "fazenda-b", brinco: "0002" },
    ],
    nutricao_itens: [{ id: "item-01", owner_id: "fazenda-a", nome: "Suplemento A", ativo: true }],
    nutricao_aplicacoes: [],
    animal_tratamentos: [],
    eventos_sanitarios: [],
  };
  return {
    tabelas,
    from(tabela) {
      return {
        select() {
          let linhas = tabelas[tabela];
          const consulta = {
            eq(coluna, valor) {
              linhas = linhas.filter(linha => linha[coluna] === valor);
              return consulta;
            },
            in(coluna, valores) {
              linhas = linhas.filter(linha => valores.includes(linha[coluna]));
              return consulta;
            },
            then(resolver) {
              return Promise.resolve({ data: linhas, error: null }).then(resolver);
            },
          };
          return consulta;
        },
        upsert(registros, opcoes) {
          assert.deepEqual(opcoes, { onConflict: "id", ignoreDuplicates: true });
          return {
            async select() {
              const novos = registros.filter(registro => !tabelas[tabela].some(row => row.id === registro.id));
              tabelas[tabela].push(...novos);
              return { data: novos, error: null };
            },
          };
        },
      };
    },
  };
}

test("importa dieta por vigência e reaproveita o registro quando o arquivo é reenviado", async () => {
  const db = bancoDeTeste();
  const linha = {
    item: "Suplemento A",
    brinco: "0001",
    dose_dia: "1,5",
    unidade_dose: "kg",
    data_inicio: "01/12/2026",
    data_fim: "10/12/2026",
  };
  assert.deepEqual(await importarDieta(db, "fazenda-a", [linha]), { inseridos: 1, reutilizados: 0 });
  assert.deepEqual(await importarDieta(db, "fazenda-a", [linha]), { inseridos: 0, reutilizados: 1 });
  const [registro] = db.tabelas.nutricao_aplicacoes;
  assert.equal(registro.data_inicio, "2026-12-01");
  assert.equal(registro.data_fim, "2026-12-10");
  assert.equal(registro.dose_dia, 1.5);
  assert.equal(registro.animal_id, "animal-01");
});

test("valida todo o lote antes de importar vacinação para os animais do titular", async () => {
  const db = bancoDeTeste();
  const vacina = { brinco: "0001", imunogeno: "Vacina registrada", data_aplicacao: "02/12/2026", proxima_dose: "30/12/2026" };
  await assert.rejects(
    importarHistoricoSanitario(db, "fazenda-a", "2026-12-08", true, [vacina, { ...vacina, brinco: "0002" }]),
    /brinco não encontrado/,
  );
  assert.equal(db.tabelas.animal_tratamentos.length, 0);
  assert.equal((await importarHistoricoSanitario(db, "fazenda-a", "2026-12-08", true, [vacina])).inseridos, 1);
  assert.equal(db.tabelas.animal_tratamentos[0].proxima_dose, "2026-12-30");
  assert.equal((await importarHistoricoSanitario(db, "fazenda-a", "2026-12-08", true, [vacina])).reutilizados, 1);
});

test("ocorrência sanitária conserva a data e não cria uma dose de vacinação", async () => {
  const db = bancoDeTeste();
  const evento = { brinco: "0001", tipo: "Exame", data_evento: "04/12/2026", descricao: "Exame de rotina registrado" };
  assert.equal((await importarHistoricoSanitario(db, "fazenda-a", "2026-12-08", false, [evento])).inseridos, 1);
  assert.equal(db.tabelas.eventos_sanitarios[0].data_evento, "2026-12-04");
  assert.equal(db.tabelas.animal_tratamentos.length, 0);
});


const { previaImportacaoNura, tabelasMarkdown } = await import("../app/lib/previa-importacao-nura.ts");
const esquemaVacina = {
  colunas: ["brinco", "imunogeno", "data_aplicacao", "proxima_dose"],
  obrigatorias: ["brinco", "imunogeno", "data_aplicacao"],
};

test("prevê tabelas com títulos, aliases e cabeçalho repetido preservando o brinco", () => {
  const registros = previaImportacaoNura([
    [["Relatório de vacinação"], ["Número do brinco", "Vacina", "Data de aplicação"], ["0123", "Registro", "01/12/2026"]],
    [["Brinco", "Vacina", "Data"], ["Brinco", "Vacina", "Data"], ["0456", "Registro", "02/12/2026"]],
  ], [], esquemaVacina);
  assert.deepEqual(registros.map(registro => registro.brinco), ["0123", "0456"]);
  assert.equal(registros[0].data_aplicacao, "01/12/2026");
});

test("prevê rascunhos rotulados e deixa o campo que falta vazio para revisão", () => {
  const registros = previaImportacaoNura([], [
    "Brinco: 0110", "Vacina: Registro", "Data da aplicação: 01/12/2026", "",
    "Brinco: 0111", "Vacina: Registro",
  ], esquemaVacina);
  assert.equal(registros.length, 2);
  assert.equal(registros[1].data_aplicacao, undefined);
});

test("converte tabela Markdown em prévia e rejeita documento sem um esquema reconhecido", () => {
  const tabelas = tabelasMarkdown(["| Brinco | Vacina | Data |", "| --- | --- | --- |", "| 0012 | Registro | 01/12/2026 |"]);
  assert.equal(previaImportacaoNura(tabelas, [], esquemaVacina)[0].brinco, "0012");
  assert.throws(() => previaImportacaoNura([], ["Rascunho sem identificação dos campos"], esquemaVacina), /Não encontrei registros/);
});

test("CSV lê UTF-8 em blocos e preserva aspas, CRLF e quebras dentro de campos", async () => {
  const bytes = new TextEncoder().encode('\ufeffbrinco;descrição\r\n01;"feno; pasto"\r\n02;"ação ""lote""\ncontinua"\r\n03;capim');
  const arquivo = {
    stream() {
      return new ReadableStream({
        pull(controller) {
          const posicao = this.posicao ?? 0;
          if (posicao === bytes.length) return controller.close();
          controller.enqueue(bytes.subarray(posicao, posicao + 1));
          this.posicao = posicao + 1;
        },
      });
    },
  };
  const partes = [];
  for await (const parte of lerPartesCsv(arquivo, ";", 2)) partes.push(parte);
  assert.deepEqual(partes, [
    [["brinco", "descrição"], ["01", "feno; pasto"], ["02", 'ação "lote"\ncontinua']],
    [["brinco", "descrição"], ["03", "capim"]],
  ]);
});

test("CSV de vários megabytes mantém o limite de registros por parte", async () => {
  const nota = "x".repeat(8 * 1024);
  const total = 600;
  const linha = indice => indice + "," + nota + "\n";
  const arquivo = new Blob(["lote,nota\n", ...Array.from({ length: total }, (_, indice) => linha(indice))]);
  assert.ok(arquivo.size > 4 * 1024 * 1024);
  let lidos = 0;
  for await (const [cabecalho, ...parte] of lerPartesCsv(arquivo, ",", 200)) {
    assert.deepEqual(cabecalho, ["lote", "nota"]);
    assert.ok(parte.length <= 32);
    for (const [indice, texto] of parte) {
      assert.equal(Number(indice), lidos++);
      assert.equal(texto, nota);
    }
  }
  assert.equal(lidos, total);
});

test("CSV rejeita registros inválidos sem aplicar correções implícitas", async () => {
  async function ler(texto) {
    for await (const parte of lerPartesCsv(new Blob([texto]), ",", 200)) {
      assert.ok(parte.length > 0);
    }
  }
  await assert.rejects(ler('x,y\n1,"aberto'), /sem fechamento/);
  await assert.rejects(ler("x,y\n1,2,3"), /quantidade de colunas/);
  await assert.rejects(ler("x,y\n1," + "x".repeat(64 * 1024)), /tamanho máximo/);
});

test("fila pausa e retoma sem repetir os itens já confirmados", async () => {
  const itens = ["A", "B", "C"];
  const enviados = [];
  const confirmados = [];
  const enviar = async item => { enviados.push(item); };
  const confirmar = indice => { confirmados.push(indice); };

  const pausa = await processarFila(itens, 0, enviar, confirmar, () => confirmados.length === 1);
  assert.equal(pausa.proximo, 1);
  const erro = new Error("gravação incerta");
  const falha = await processarFila(itens, pausa.proximo, async item => { await enviar(item); throw erro; }, confirmar, () => false);
  assert.deepEqual(falha, { proximo: 1, erro });
  const fim = await processarFila(itens, falha.proximo, enviar, confirmar, () => false);
  assert.deepEqual(fim, { proximo: 3, erro: null });
  assert.deepEqual(enviados, ["A", "B", "B", "C"]);
  assert.deepEqual(confirmados, [1, 2, 3]);
});
