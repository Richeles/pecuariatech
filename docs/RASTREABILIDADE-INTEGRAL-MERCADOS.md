# Auditoria de rastreabilidade integral, Engorda, NURA e mercados

Data da auditoria: 09/12/2026  
Base técnica: branch `feat/rebanho-agnostic-integrations` e estrutura Supabase de Produção consultada somente para leitura.  
Escopo: análise e proposta. Este documento não cria nem aplica migrations de ciclo de vida.

## 1. Conclusão executiva

A PecuariaTech já possui componentes importantes de rastreabilidade individual:
- cadastro do animal em `animais`, com brinco, lote, sexo, raça, pesos básicos e data de nascimento;
- telemetria individual em `animal_dados`, associada a `animal_id`;
- histórico de tratamentos/vacinações em `animal_tratamentos`;
- eventos sanitários em `eventos_sanitarios`;
- movimentações em `animal_movimentacoes`;
- rastreabilidade agregada em `rastreabilidade` e `vw_rastreabilidade`;
- leitura preventiva da NURA a partir dos animais, sanidade, tratamentos, eventos, telemetria, pastagens e piquetes.

Entretanto, isso ainda não forma uma cadeia individual comprovável do nascimento até abate, carcaça, produto e venda.

### Lacunas verificadas

1. `animal_movimentacoes` contém `animal_id`, tipo, local, datas de entrada/saída e observação, mas seu tipo está limitado a `piquete`, `confinamento`, `transporte` e `outro`. Não há origem/destino como estabelecimentos identificados, documento oficial, emissor, transportador, comprovante ou integração externa no contrato atual.
2. A tabela `animal_movimentacoes` tem RLS habilitado, mas a consulta de políticas não encontrou política própria para ela. A API `GET /api/rebanho` não lê essa tabela: apresenta localização a partir de `animais.piquete_atual` ou `animais.lote`.
3. `rastreabilidade` e `vw_rastreabilidade` são agregados por titular (scores, animais rastreados, quantidade de registros de brinco). Não são um livro de eventos por animal.
4. A rota `GET/POST /api/engorda` trabalha com a tabela `engorda`, cujos registros são identificados por titular/lote, pesos, datas, GMD e nutrição. O esquema consultado não contém `animal_id`.
5. Também existe `lotes_engorda`, igualmente orientada a lote e sem `animal_id`. A rota principal `/api/engorda` consultada usa `engorda`, não `lotes_engorda`. Antes de criar qualquer relacionamento, é necessário declarar qual dessas fontes é a entidade canônica de lote/etapa na Engorda; não duplicar lotes nem abrir uma API paralela.
6. Não foi encontrada uma estrutura própria para abate, identificação de carcaça, classificação de carcaça, marmoreio, lote de produto final, frigorífico/SIF ou venda individualizada.
7. A NURA recebe contexto útil do animal e lê a Engorda em separado, mas não recebe hoje um passaporte de ciclo de vida com transferências, estabelecimentos de origem/destino, abate, carcaça e venda.
8. A classificação ICBC possui os eixos governança (25%), ESG (20%), rastreabilidade (20%), maturidade digital (15%), compliance (10%) e capital intelectual (10%). A função de cálculo recebe essas notas como entradas; ela não comprova, por si, documentos, origem ou certificação.

## 1.1. Fotografia da conta QA consultada em 09/12/2026

A conta QA possui exatamente três animais:
- `QA-20261209-AN-001`: 0 movimentações, 0 tratamentos, 0 eventos sanitários, 1 leitura sintética RFID;
- `QA-20261209-AN-002`: 0 movimentações, 0 tratamentos, 0 eventos sanitários, 0 leituras;
- `QA-20261209-AN-003`: 0 movimentações, 0 tratamentos, 0 eventos sanitários, 0 leituras.

Na Engorda, a rota atual consulta a tabela `engorda`, que possui dois registros de lote QA:
- `QA-20261209-ENG-001`: 325 kg → 402 kg, GMD cadastrado 1,10, início 30/09/2026, 70 dias;
- `QA-20261209-ENG-002`: 340 kg → 418 kg, GMD cadastrado 1,11, início 30/09/2026, 70 dias.

Esses dois registros não possuem `animal_id`; por isso, não é possível afirmar qual animal dos três QA originou cada pesagem ou GMD. A tabela separada `lotes_engorda` possui zero registros nessa conta. Os pesos do lote não devem ser distribuídos automaticamente entre os três animais.

## 2. Papel correto de cada componente

**Rebanho — identidade e histórico mestre.**  
O `animal_id` interno é a chave estável. O brinco visual, EPC/RFID e identificadores de fornecedores devem ser aliases ligados a esse mesmo animal, com histórico de substituições sem perder a identidade.

**Engorda — fase produtiva vinculada ao animal e ao lote.**  
O animal deve entrar/sair de um lote com data e peso de entrada. Pesagens sucessivas devem permanecer ligadas ao mesmo `animal_id`; a Engorda mantém dieta, consumo, conversão, custo, protocolo e lote. A relação deve permitir que um animal participe de lotes/etapas diferentes ao longo da vida, mantendo datas de vigência.

**NURA — análise e recomendação, nunca livro paralelo.**  
A NURA deve consumir uma visão/contrato de leitura consolidado por `animal_id`, produzido a partir do Supabase. Deve correlacionar idade, peso, GMD validado, sanidade, movimentações, lote de Engorda, ambiente e, quando disponíveis, dados de abate/carcaça. A NURA não deve inventar eventos nem ser a fonte primária de registros legais.

**ICBC — indicador executivo derivado de evidências.**  
A rastreabilidade e o ESG devem ser calculados a partir de cobertura, consistência, atualidade e verificabilidade das evidências. A ausência de um registro deve reduzir a completude ou deixar o eixo pendente; nunca deve virar conformidade automática.

## 3. Modelo aditivo recomendado — sem aplicar nesta etapa

### A. Cadastro de estabelecimentos

Um cadastro multiestabelecimento por titular deve guardar:
- identificador interno e titular;
- nome, tipo e endereço;
- município, UF, país e coordenadas;
- códigos oficiais pertinentes (por exemplo, registro do estabelecimento, ERAS/SISBOV quando aplicável, SIF do frigorífico como entidade de destino);
- referência CAR e situação documental, com origem e data da consulta;
- geometria/polígono da propriedade quando exigido pela finalidade;
- vigência, documentos e responsável.

CAR ou um ponto GPS isolado não comprovam, sozinhos, ausência de desmatamento ou regularidade integral. O sistema deve registrar fonte, data de referência, documentos, cruzamentos e resultado de validação.

### B. Livro imutável/aditivo de eventos individuais

Criar futuramente uma tabela de eventos de ciclo de vida associada a `user_id` + `animal_id`, com:
- `event_type`: nascimento, identificação/reatribuição de brinco, entrada/saída de estabelecimento, transferência, mudança de lote, entrada/saída da Engorda, pesagem, tratamento/evento sanitário referenciado, morte/perda, abate, venda;
- data/hora de ocorrência e data/hora de registro;
- estabelecimento de origem e destino;
- lote operacional quando pertinente;
- documento e número externo (GTA/e-GTA, NF-e, guia, certificado, registro do frigorífico, documento do SIF);
- emissor, transportador, comprador ou frigorífico quando aplicável;
- origem do dado (usuário, leitor, gateway, API oficial, frigorífico);
- evidência armazenada de forma segura (referência a Storage, hash, MIME, emissor e data);
- id externo, integração e chave de idempotência;
- estado de validação (informado, documento anexado, validado por fonte oficial/terceira parte, rejeitado).

Eventos não devem ser apagados para corrigir a história: registrar correção/retificação com vínculo ao evento original, autor, motivo e data.

### C. Associação animal–Engorda

Depois de confirmar a fonte canônica de lote, criar uma tabela de associação muitos-para-muitos com `user_id`, `animal_id`, lote de Engorda, data de entrada, data de saída, peso de entrada, peso de saída e método/fonte da pesagem.

Regras:
- um animal pode participar de várias fases/lotes ao longo do tempo;
- impedir períodos ativos sobrepostos para o mesmo animal, salvo exceção explicitamente modelada;
- validar por chave composta que o animal e o lote pertencem ao mesmo titular;
- preservar os dados agregados e rotas atuais de Engorda;
- não atribuir retrospectivamente todos os animais de um lote a registros históricos sem evidência de composição.

### D. Pesagem, GMD e perda de massa

A fonte preferida é a série individual de medições em `animal_dados` com tipo `peso`, unidade validada (kg), horário, sensor/leitor, qualidade e identificador da medição.

O GMD individual só pode ser calculado quando:
- as duas pesagens pertencem ao mesmo `animal_id`;
- ambas são positivas, em kg, e têm datas/horas válidas;
- o intervalo é positivo e conhecido;
- a origem/método de pesagem e as condições comparáveis estão informados.

Fórmula: `(peso_final_kg - peso_inicial_kg) / dias`. Resultado negativo deve ser identificado como perda de massa, não ocultado. Peso vivo, peso de carcaça quente/fria e peso de cortes são medidas distintas e nunca devem ser misturadas no mesmo GMD.

### E. Abate, carcaça e produto

O frigorífico/estabelecimento de abate deve fornecer ou confirmar:
- estabelecimento, número SIF/registro aplicável, data/hora e documento;
- vínculo entre `animal_id`, identificador oficial, lote recebido e número da carcaça;
- inspeção ante-mortem/post-mortem e resultado/evidência oficial;
- peso vivo final, peso de carcaça quente/fria e rendimento, sempre com método e unidade;
- classificação de conformação e cobertura de gordura;
- marmoreio, método/escala e laudo quando medido;
- pH, maturação, temperatura e demais atributos apenas quando efetivamente medidos;
- desossa, lote de produto, embalagem, expedição, cliente e documento fiscal.

A identificação de carcaça/produto deve permitir o retorno à identidade animal e ao lote de origem sem supor que todos os animais de um lote são equivalentes.

## 4. Requisitos por mercado — perfis separados, não um selo universal

### Brasil

- PNIB: plano nacional para identificação individual e rastreabilidade de bovinos/bubalinos, com integração de bases estaduais e federais. Em 2026, o plano publicado prevê etapa de interoperabilidade dos sistemas estaduais; a identificação individual prevista nas etapas seguintes começa em 2027 para animais submetidos a manejo sanitário e/ou protocolos privados conforme o cronograma oficial.
- SISBOV: sistema oficial de identificação individual. O MAPA informa que a adesão é voluntária, salvo obrigatoriedade normativa/programa/controle oficial; a IN MAPA nº 51/2018 continua sendo base operacional de certificação brasileira para países que exigem rastreabilidade individual.
- A plataforma deve armazenar identificador, status SISBOV quando houver, ERAS/certificadora, documentos, movimentos e resposta de integração. Não declarar SISBOV/PNIB “aprovado” sem confirmação oficial.

### União Europeia

- O sistema europeu exige identificação individual, registros de estabelecimentos, documentos e bases de dados; nascimentos, mortes/abate e movimentações precisam ser registrados e comunicados às bases oficiais segundo as regras da UE.
- Para bovinos, o Regulamento Delegado (UE) 2019/2035 prevê registro da data de nascimento, morte/abate/perda, identificador, estabelecimento de origem/destino e datas de entrada/saída. As regras de movimento dependem também do Animal Health Law e do Regulamento (UE) 2020/688.
- EUDR: para produtos bovinos abrangidos, a geolocalização inclui todos os estabelecimentos onde os animais foram mantidos; o operador precisa de informação verificável de produto livre de desmatamento após 31/12/2020 e produção legal, além da declaração de diligência devida no sistema europeu. Para cattle, a localização do estabelecimento pode ser representada por ponto; a regra é distinta dos polígonos de parcelas aplicáveis a outras commodities.
- Datas de aplicação publicadas pela Comissão em 2026: 30/12/2026 para empresas médias/grandes e micro/pequenas já abrangidas pelo EUTR; 30/06/2027 para as demais micro/pequenas empresas. Revalidar o calendário antes de cada liberação comercial, pois a norma pode ser novamente alterada.
- O selo interno da PecuariaTech não substitui a declaração EUDR, a autoridade competente, o SIF, o certificado sanitário ou o sistema TRACES.

### Estados Unidos

- A regra USDA APHIS de identificação eletrônica (vigente desde 05/11/2024) exige identificadores oficiais visual e eletronicamente legíveis para categorias específicas de bovinos/bubalinos em movimentos interestaduais; não é uma regra universal para todo animal.
- Perfil de exportação deve distinguir identificação oficial, origem, movimentação interestadual, documentos de transporte e inspeção/certificação do estabelecimento de abate.
- USDA quality grades são voluntários e baseados em atributos de qualidade, inclusive marmoreio; não substituir inspeção sanitária oficial.

### Japão e mercados asiáticos

- O padrão japonês de carcaça combina rendimento A–C e qualidade 1–5; a qualidade considera marmoreio, brilho da carne, firmeza/textura e brilho/qualidade da gordura. O BMS usa escala de 1 a 12.
- Para mercado japonês, registrar BMS, método/avaliador, classificação de rendimento e qualidade, pesos e carcaça vinculada ao animal/lote. Não converter automaticamente GMD em marmoreio: são variáveis diferentes.
- Outros mercados asiáticos devem usar perfis de importação específicos por país, espécie, categoria, estabelecimento e certificado, com revisão normativa própria.

## 5. O que significa o “selo verde” da PecuariaTech

Não deve existir um selo único que prometa “apto para Europa, Ásia e EUA”. Proponho um **Passaporte de Evidências PecuariaTech** com estados claros:

1. **Sem avaliação** — ainda não há dados suficientes.
2. **Em coleta** — registros parciais e lacunas identificadas.
3. **Evidências organizadas** — dados e documentos internos completos para um escopo definido.
4. **Verificação externa registrada** — auditor/certificadora/órgão e documento conferidos, com escopo e validade.
5. **Certificação oficial/terceira parte vigente** — somente quando existir documento verificável, entidade emissora, escopo, estabelecimento, lote/animal e validade.

O selo verde só deve aparecer como “certificação verificada” no estado 5 e deve identificar qual certificação, emissor, escopo e validade. Estados 1–3 não podem ser apresentados como conformidade oficial.

Os perfis de evidência podem cobrir:
- sanidade: vacina, imunógeno, lote, datas, tratamentos, carência, exames, eventos, responsável técnico, GTA e certificados;
- origem/território: cadastro do estabelecimento, CAR, geolocalização, direito de uso, embargos e cruzamentos de desmatamento, com fonte e data;
- ambiente: uso do solo, cobertura nativa, mudanças de uso, áreas protegidas, licenças e evidências; não usar somente declaração do produtor;
- bem-estar/manejo: transporte, lotação, conforto térmico, mortalidade, ocorrências e protocolos;
- carne/carcaça: inspeção, classificação, pesos, rendimento, pH e marmoreio quando medidos;
- cadeia comercial: lote de produto, frigorífico, expedição, comprador e documentos.

## 6. Arquitetura de consumo pela NURA e ICBC

Fluxo proposto, mantendo o Supabase como fonte da verdade:

`Dispositivo / produtor / frigorífico / documento oficial`
→ `API autenticada / conector`
→ `Supabase: eventos + evidências + vínculos por animal`
→ `Views de leitura por titular e animal`
→ `Next.js: Rebanho / Engorda / Sanidade / histórico`
→ `NURA: análise preventiva e recomendações`
→ `ICBC: scores derivados de evidência e completude`

- Rebanho é o ponto central do passaporte individual.
- Engorda escreve e consulta suas fases, pesagens e nutrição, mas associa cada animal ao lote por relação explícita.
- NURA lê os dados consolidados; não cria eventos legais automaticamente.
- ICBC consome métricas de completude, atualidade e verificação; scores pendentes não são substituídos por zeros artificiais.
- Dados de fornecedor, laudos e integração têm proveniência e trilha de auditoria.

## 7. Ordem recomendada de implementação

1. Congelar/identificar as tabelas e rotas canônicas atuais; confirmar se a Engorda usará `engorda` ou `lotes_engorda` como registro de lote.
2. Criar e homologar o cadastro de estabelecimentos e o livro individual de eventos/movimentações com RLS, FKs compostas e trilha de correção.
3. Conectar nascimentos, identificadores e GTA/transferências aos eventos do animal.
4. Criar a relação animal–lote de Engorda sem reescrever os registros agregados históricos.
5. Consolidar pesagens e GMD por animal; separar peso vivo de carcaça.
6. Incluir módulo de abate/carçaça/produto e documentos de venda.
7. Integrar fontes territoriais e perfis regulatórios de exportação.
8. Expor as novas views à NURA e ao ICBC, com regras de qualidade, evidência e pendências.
9. Só depois disponibilizar o estado de certificação externa/selos.

## 8. Preservação e limite desta auditoria

- Nenhuma tabela histórica foi atualizada ou apagada nesta auditoria.
- Nenhuma migration de ciclo de vida, Engorda–animal, abate ou EUDR foi aplicada.
- A migration RFID já aplicada permanece separada.
- Nenhum status oficial de exportação, sanidade ou sustentabilidade foi inferido dos três animais QA.
- A NURA permanece motor de análise; não se cria um motor paralelo.

## Fontes oficiais consultadas

- MAPA — PNIB: https://www.gov.br/agricultura/pt-br/assuntos/sanidade-animal-e-vegetal/saude-animal/rastreabilidade-animal/pnib
- MAPA — SISBOV: https://www.gov.br/agricultura/pt-br/assuntos/sanidade-animal-e-vegetal/saude-animal/cgtqa/dpc/sisbov
- MAPA — Plano Estratégico PNIB 2025–2032: https://www.gov.br/agricultura/pt-br/assuntos/camaras-setoriais-tematicas/documentos/camaras-setoriais/carne-bovina/2025/72a-ro-18-03-2025/pnibv-planejamento-estrategico-2025-2032.pdf
- Comissão Europeia — Identificação animal: https://food.ec.europa.eu/animals/identification_en
- Comissão Europeia — Bovinos e movimentos: https://food.ec.europa.eu/animals/live-animal-movements/bovine-animals_en
- EUR-Lex — Regulamento Delegado (UE) 2019/2035: https://eur-lex.europa.eu/eli/reg/2019/2035
- Comissão Europeia — EUDR: https://environment.ec.europa.eu/topics/forests/eu-deforestation-regulation-eudr_en
- Comissão Europeia — EUDR, geolocalização e diligência: https://green-forum.ec.europa.eu/nature-and-biodiversity/deforestation-regulation-implementation/understand-due-diligence_en
- USDA APHIS — identificação eletrônica de bovinos: https://www.aphis.usda.gov/animal-disease-traceability
- Japan Meat Information Service Center — beef grading: https://www.jmi.or.jp/en/info/index2.html
- EUR-Lex — classificação de carcaças bovinas: https://eur-lex.europa.eu/eli/reg/2013/1308/oj/por
