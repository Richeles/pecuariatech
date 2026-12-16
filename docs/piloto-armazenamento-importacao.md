# Piloto privado de armazenamento de importações

O painel piloto usa o login do Admin Master em `/pt/dashboard/admin/armazenamento-importacao`.
A API `/api/importacoes/armazenamento` recebe metadados e autoriza até quatro partes de cada vez. Os arquivos são enviados pelo navegador ao B2.
O piloto registra as reservas em uma tabela isolada, com teto de 3 GB por arquivo, um envio ativo por conta titular e 8 GB somados. Uma vaga só é liberada após a confirmação de cancelamento ou exclusão no armazenamento.

## Homologação no B2

1. Crie um bucket B2 privado exclusivo para o piloto. Mantenha a conta na franquia gratuita e confira os limites de uso.
2. Restrinja CORS à origem exata usada na homologação, com leitura e envio de partes pelo navegador (`s3_get` e `s3_put`). Configure o descarte de uploads incompletos e a expiração das versões temporárias no bucket.
3. Crie uma chave de aplicação limitada a esse bucket com leitura, escrita, listagem e exclusão de arquivos. Cadastre `PILOTO_B2_BUCKET`, `PILOTO_B2_REGION`, `PILOTO_B2_KEY_ID` e `PILOTO_B2_APP_KEY` como variáveis de servidor no ambiente de teste. A região é a parte do endpoint entre `s3.` e `.backblazeb2.com`.
4. Aplique a migração no banco do ambiente de teste e habilite `PILOTO_B2_ENABLED=1` nesse ambiente. O padrão mantém a página e a API indisponíveis.
5. Entre como Admin Master, selecione um arquivo sintético de 2,5 GB e interrompa após algumas partes. Selecione o mesmo arquivo para retomar. Use **Conferir SHA-256** uma vez, confira a coincidência e descarte a cópia. A conferência baixa os bytes necessários para calcular o hash no navegador e consome a cota de transferência do provedor.
6. Confira a ausência do objeto e da sessão ativa. Se a reserva ficar pendente após uma abertura incerta, faça o descarte pelo painel depois de 15 minutos. A expiração do bucket não libera a reserva no banco automaticamente. Use o descarte no painel para conciliar e liberar o espaço.

Os arquivos enviados durante a homologação são sintéticos. O piloto termina no armazenamento e no descarte dos objetos. A ingestão no Motor π fica em um trabalho próprio.

## Piloto restrito por conta titular

Depois da homologação com o Admin Master, habilite `PILOTO_B2_PRODUTORES_ENABLED=1` apenas no ambiente de teste e configure `PILOTO_B2_TITULARES` com os IDs do Supabase das contas de teste, separados por vírgula. As contas incluídas podem abrir `/pt/dashboard/importacoes/armazenamento`. A API identifica o titular com o mesmo login do importador atual, exclui perfis RTV e verifica assinatura, concessão ou trial para iniciar, enviar e concluir. Uma conta ainda incluída pode descartar suas cópias quando o plano expirar.

As reservas e as permissões continuam limitadas à conta titular, conforme o modelo de propriedade usado pelo importador existente. Teste duas contas distintas e confira que uma não pode consultar, retomar nem excluir arquivos da outra. Descarte as cópias antes de retirar uma conta da lista do piloto.
