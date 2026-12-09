# Associação individual Rebanho ↔ Engorda

Data da implantação do schema: 09/12/2026  
Fonte canônica do lote: `public.engorda`  
Identidade mestre do animal: `public.animais.id`

## Objetivo

Ligar cada animal identificado no Rebanho a um registro de Engorda sem substituir o cadastro do animal, sem duplicar lotes e sem reescrever o histórico agregado existente.

## Modelo temporal

A tabela `public.engorda_animais` armazena uma associação por etapa:

- `user_id`: titular autenticado;
- `animal_id`: identidade permanente em `public.animais`;
- `engorda_id`: registro canônico em `public.engorda`;
- `data_entrada` e `data_saida`: período da participação do animal;
- `peso_entrada_kg` e `peso_saida_kg`: pesagens individuais opcionais;
- `observacoes`: referência operacional/documental.

O intervalo é semiaberto: `[data_entrada, data_saida)`. A data de saída não pertence ao período; uma nova etapa pode começar nessa mesma data.

Um animal pode participar de diferentes etapas ao longo da vida, mas não pode ter períodos sobrepostos nem duas etapas ativas simultaneamente.

## Integridade e isolamento

- FKs compostas ligam `(animal_id,user_id)` a `animais(id,user_id)` e `(engorda_id,user_id)` a `engorda(id,user_id)`.
- A aplicação não aceita `user_id` do navegador; o titular vem da sessão.
- A API valida sessão, bloqueio RTV e os benefícios `rebanho` e `engorda_base`.
- Trigger serializa alterações do mesmo animal e impede sobreposição temporal.
- Índice parcial único impede mais de uma associação ativa por animal.
- RLS está habilitado. Os privilégios de tabela são restritos ao gateway servidor: `service_role` tem SELECT/INSERT/UPDATE; `PUBLIC`, `anon` e `authenticated` não têm acesso direto. DELETE/TRUNCATE não são concedidos.
- Encerrar uma etapa mantém a linha histórica; não há operação de exclusão.

## APIs

- `GET /api/engorda/animais`: consulta associações do titular e enriquece animal/lote.
- `POST /api/engorda/animais`: cria associação, após validar a titularidade e o período.
- `PATCH /api/engorda/animais`: encerra uma associação ativa, registrando data de saída e peso de saída opcional.

## Interface

- Engorda possui painel de associação de animais aos lotes e histórico de etapas.
- Rebanho exibe o lote/etapa ativa ao lado do animal somente quando o Plan Gate confirma o benefício `engorda_base`.
- Plano sem benefício Engorda não recebe o lote ativo na interface do Rebanho.

## GMD e pesagens

Esta entrega não calcula GMD individual. Pesos de entrada/saída podem ficar nulos quando não existe pesagem comprovada. O GMD individual será calculado em etapa posterior a partir de medições válidas do mesmo `animal_id`, com unidade kg, datas confiáveis e intervalo positivo. Peso vivo não será misturado com peso de carcaça.

## Fonte de lote e preservação

A rota principal `GET/POST /api/engorda` lê e grava `public.engorda`; portanto ela é a fonte canônica nesta etapa. `public.lotes_engorda` permanece intocada.

Nenhum vínculo foi inferido pelo nome textual do lote. Nenhum dos registros legados foi reescrito.

## Migrations aplicadas em Supabase Produção

1. `20261209192627_engorda_animal_association`
   - adiciona índice composto à tabela `engorda`;
   - cria `engorda_animais`, FKs, checks, índices, RLS, trigger de sobreposição;
   - acesso inicial foi posteriormente restringido pela segunda migration.

2. `20261209192716_engorda_animais_server_managed_history`
   - revoga todos os privilégios prévios de tabela;
   - concede somente SELECT/INSERT/UPDATE a `service_role`;
   - não concede DELETE nem TRUNCATE.

## Base de integração e preservação visual

A PR de associação `#49` está empilhada sobre `feat/rebanho-agnostic-integrations` (PR `#48`). O merge commit `1722fe118c083ee0af12d4411c2d30506e15b9e5` possui os dois heads como pais; a PR `#48` permanece independente, aberta e em rascunho.

Assim, o Preview da associação herda da PR `#48`:
- cabeçalho da NURA Preventiva com gradiente verde-grama `#2C6E3F → #377F45 → #609B43`;
- painel de rastreabilidade eletrônica e integração RFID/telemetria;
- status “Sanidade em acompanhamento” e distinção de risco biológico;
- APIs e adaptador universal de telemetria.

Os arquivos compartilhados `app/api/rebanho/route.ts` e `app/dashboard/rebanho/components/RebanhoClient.tsx` foram combinados para preservar a telemetria e acrescentar, sem substituição, a etapa ativa de Engorda.

Preview da branch (após autenticação):  
https://pecuariatech-git-feat-ee57cf-richeles-alves-dos-santos-projects.vercel.app

## Homologação e limite

- Vercel Preview: READY no commit `3537c785961552e63517706c0d34c9066aabff6a`.
- Next.js compilado, TypeScript concluído e 72 páginas estáticas geradas.
- Schema aplicado e conferido no Supabase de Produção.
- Total de associações gravadas após a migration: 0.
- Os três animais QA continuam preservados.
- Os dois registros de Engorda QA continuam preservados.

Não foi criada associação positiva de QA porque ainda não existe correspondência confirmada entre cada animal e cada registro de lote. A interface autenticada ainda precisa ser testada com a sessão do produtor e uma correspondência escolhida conscientemente. A Vercel Produção não foi promovida e a PR permanece em rascunho.
