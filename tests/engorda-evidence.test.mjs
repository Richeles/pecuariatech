import test from "node:test";
import assert from "node:assert/strict";
import { recordedFeedCost } from "../app/api/_lib/engordaEvidence.ts";

const link = { animal_id:"a", data_entrada:"2026-01-01",data_saida:"2026-02-01",
  peso_entrada_kg:300,peso_saida_kg:325 };
const feed = {id:"x",animal_id:"a",origem:"nutricao",tipo:"despesa",valor:125,data_evento:"2026-01-05"};
test("recorded expenses exclude unrelated events",()=>{
  assert.equal(recordedFeedCost([link],[feed,{...feed,origem:"venda",tipo:"receita"}],true).recorded_rs_per_kg,5);
});
for (const [name,links,events,complete] of [
  ["truncated",[link],[feed],false],
  ["duplicate",[link],[feed,feed],true],
  ["foreign animal",[link],[{...feed,animal_id:"b"}],true],
  ["open period",[{...link,data_saida:null}],[feed],true],
  ["loss",[{...link,peso_saida_kg:299}],[feed],true],
  ["mixed",[link],[feed,{...feed,id:"z",animal_id:null}],true],
  ["outside period",[link],[{...feed,data_evento:"2025-01-01"}],true],
  ["unknown origin",[link],[{...feed,origem:"outro"}],true],
  ["no links",[],[feed],true]
]) test(name,()=>assert.equal(recordedFeedCost(links,events,complete).recorded_rs_per_kg,null));
