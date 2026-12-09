# Integração agnóstica de RFID, coleiras e sensores — Rebanho

## Objetivo

A PecuariaTech recebe eventos de diferentes fabricantes através de um único contrato HTTP. O fornecedor pode ter seus próprios nomes de campos, tipos de medição, identificadores e estrutura JSON. A camada adaptadora normaliza esses formatos antes da persistência.

O Supabase continua sendo a fonte de verdade. A API de ingestão não aceita `user_id` como autoridade: o titular é obtido exclusivamente pelo token de integração registrado no servidor.

## Componentes

- `POST /api/rebanho/integracoes`: cria um conector para o titular autenticado e entrega um token uma única vez.
- `GET /api/rebanho/integracoes`: lista conectores e pareamentos do titular.
- `PATCH /api/rebanho/integracoes`: pausa/reativa/revoga um conector, rotaciona o token, altera o mapeamento de campos ou associa identificadores externos aos animais.
- `POST /api/rebanho/telemetria`: entrada única para webhooks, gateways e APIs que enviam JSON por HTTP.
- `app/lib/rebanho/telemetria-adapter.ts`: tradutor de payloads proprietários para o contrato canônico.
- `animal_dados`: histórico operacional existente, agora com referência opcional à integração e ao ID externo do evento.

## Autenticação e isolamento

1. Um usuário autenticado com benefício `rebanho` cria o conector.
2. A API gera uma credencial aleatória `ptk_...`; o valor bruto é exibido somente na criação/rotação.
3. O banco armazena somente SHA-256 do token.
4. O equipamento envia o token em `Authorization: Bearer ...` ou `x-pecuariatech-device-token`.
5. O servidor resolve a credencial para uma integração ativa e, portanto, para um único `user_id`.
6. O identificador externo do animal precisa estar pareado àquele conector e a um animal do mesmo titular.
7. Somente o servidor grava em `animal_dados` com a credencial administrativa. O equipamento nunca recebe Service Role Key.

Nunca envie `user_id`, tokens de Supabase ou Service Role Key no payload do equipamento. O `user_id` presente em um payload é ignorado.

## Criação de integração

Exemplo executado por uma sessão autenticada do produtor:

```http
POST /api/rebanho/integracoes
Content-Type: application/json
```

```json
{
  "nome": "Gateway curral norte",
  "provedor": "generic",
  "field_map": {}
}
```

A resposta contém `integration.id` e `device_token`. Armazene o token no cofre de credenciais do equipamento/gateway. Ele não pode ser recuperado pela aplicação.

O campo `provedor` é apenas identificador descritivo; não seleciona nem bloqueia fabricantes.

## Pareamento animal–identificador externo

O titular associa o identificador que o equipamento usa ao animal interno:

```http
PATCH /api/rebanho/integracoes
Content-Type: application/json
```

```json
{
  "integration_id": "UUID_DA_INTEGRACAO",
  "mappings": [
    {
      "external_animal_id": "EPC-3034AABBCCDD",
      "chip_rfid": "3034AABBCCDD",
      "animal_id": "UUID_DO_ANIMAL"
    }
  ]
}
```

A API valida cada `animal_id` em `animais` com o `user_id` da sessão. Um pareamento não pode apontar para animal de outro titular.

## Contrato canônico de ingestão

O fornecedor pode enviar uma coleção em `events`, `readings`, `measurements`, `records` ou `data`, ou um único evento JSON:

```http
POST /api/rebanho/telemetria
Authorization: Bearer ptk_TOKEN_DO_CONECTOR
Content-Type: application/json
```

```json
{
  "events": [
    {
      "event_id": "evt-000001",
      "external_animal_id": "EPC-3034AABBCCDD",
      "type": "weight",
      "value": 402.5,
      "unit": "kg",
      "measured_at": "2026-12-09T13:00:00Z",
      "sensor_id": "scale-gate-01",
      "quality": 98
    },
    {
      "event_id": "evt-000002",
      "external_animal_id": "EPC-3034AABBCCDD",
      "type": "temperature",
      "value": 38.4,
      "unit": "C",
      "measured_at": "2026-12-09T13:02:00Z",
      "sensor_id": "collar-01"
    },
    {
      "event_id": "evt-000003",
      "external_animal_id": "EPC-3034AABBCCDD",
      "type": "gps",
      "value": {
        "latitude": -20.45,
        "longitude": -54.62
      },
      "unit": "coordinates",
      "measured_at": "2026-12-09T13:03:00Z",
      "sensor_id": "collar-01"
    },
    {
      "event_id": "evt-000004",
      "external_animal_id": "EPC-3034AABBCCDD",
      "type": "rfid",
      "value": "3034AABBCCDD",
      "measured_at": "2026-12-09T13:04:00Z",
      "sensor_id": "reader-gate-01"
    }
  ]
}
```

Tipos principais:
- `chip_rfid`
- `peso`
- `temperatura`
- `gps`
- `heartbeat`

Além desses tipos, métricas proprietárias são aceitas automaticamente quando usam
identificador seguro em `snake_case` (por exemplo `ruminacao`, `atividade`,
`bateria`, `frequencia_cardiaca` ou `pressao`). O nome é preservado em
`animal_dados.tipo`, com valor numérico ou textual, sem criar uma coluna ou tabela
por fabricante. Assim, a aquisição pode receber medições que ainda não tenham um
cartão específico no painel; sua interpretação pela NURA será habilitada por etapa
própria e somente quando houver contrato e unidade validados.

Aliases comuns são normalizados automaticamente: `rfid`, `epc`, `weight`, `weighing`, `temperature`, `location`, `ping` e outros.

Cada lote aceita até 100 eventos e 256 KiB. A resposta informa quantos eventos foram recebidos, gravados, duplicados, não pareados ou rejeitados. Não pareados não são gravados.

## Adaptar um payload proprietário com field_map

Quando os nomes/caminhos do fabricante forem diferentes, configure os caminhos JSON no conector. Os caminhos aceitam notação por ponto e índice de array.

Exemplo de payload proprietário:

```json
{
  "payload": {
    "items": [
      {
        "animal": { "uid": "TAG-88" },
        "measure": { "code": "TMP", "reading": 38.1, "uom": "C" },
        "sentAt": "2026-12-09T13:10:00Z",
        "message": "abc-123"
      }
    ]
  }
}
```

Configuração correspondente:

```json
{
  "records_path": "payload.items",
  "external_animal_id_path": "animal.uid",
  "type_path": "measure.code",
  "numeric_value_path": "measure.reading",
  "unit_path": "measure.uom",
  "timestamp_path": "sentAt",
  "event_id_path": "message",
  "type_aliases": {
    "TMP": "temperatura"
  }
}
```

Atualize o conector autenticado com `PATCH /api/rebanho/integracoes`, enviando `integration_id` e `field_map`. Não é necessário criar rota específica para cada fabricante.

## Idempotência e operação

- `event_id` do fornecedor é preferido e armazenado em `external_event_id`.
- Existe índice único por `integration_id + external_event_id`; reenvios são contabilizados como duplicados.
- Sem `event_id`, a aplicação calcula hash estável do conteúdo normalizado e do horário de medição. Para máxima idempotência, configure sempre `event_id` ou `measured_at`.
- `last_seen_at` indica que o conector autenticado comunicou com a API; não prova que cada sensor individual está saudável.
- `heartbeat` atualiza o contato do conector, mas não cria leitura biológica.
- Leituras com animal não pareado são devolvidas em `unmapped_events` e não entram no histórico.
- Tokens podem ser rotacionados. Ao rotacionar, o token anterior é invalidado.
- O titular pode pausar ou revogar a integração.

## Limite de protocolo

Esta etapa recebe HTTP POST/JSON (webhook ou gateway). Equipamentos BLE, serial, LoRaWAN, MQTT ou APIs exclusivamente pull precisam de um gateway/bridge que converta o protocolo de origem para HTTP/JSON, ou de um adaptador de polling específico. A camada canônica e o armazenamento não dependem do fabricante, mas nem todo rádio/protocolo fala HTTP diretamente.

## Implantação

A migration `20261209140000_rebanho_agnostic_integrations.sql` é aditiva e precisa ser revisada e aplicada no Supabase antes de publicar as rotas. Não aplicar automaticamente nem testar contra a Produção nesta PR. A PR deve passar build, TypeScript, revisão de RLS e teste com integração QA antes do merge.
