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

Depois da homologação com o Admin Master, habilite `PILOTO_B2_PRODUTORES_ENABLED=1` no ambiente selecionado e configure `PILOTO_B2_TITULARES` com os IDs do Supabase das contas de teste, separados por vírgula. As contas incluídas podem abrir `/pt/dashboard/importacoes/armazenamento`. A API identifica o titular com o mesmo login do importador atual, exclui perfis RTV e verifica assinatura, concessão ou trial para iniciar, enviar e concluir. Uma conta ainda incluída pode descartar suas cópias quando o plano expirar.

As reservas e as permissões continuam limitadas à conta titular, conforme o modelo de propriedade usado pelo importador existente. Teste duas contas distintas e confira que uma não pode consultar, retomar nem excluir arquivos da outra. Descarte as cópias antes de retirar uma conta da lista do piloto.

## Revisão nos importadores (somente homologação)

Configure PILOTO_B2_SUPABASE_TEST_REF com a referência do projeto Supabase descartável de teste. Confirme que as URLs, as chaves e a autenticação são desse projeto antes de aplicar a migração. Nunca aponte a referência para a base real. O Preview recusa a base de produção, referência ausente ou URL divergente. Mantenha os limites de consumo e substitua credenciais expostas antes do teste real.

No Preview restrito à branch, NEXT_PUBLIC_PILOTO_B2_IMPORTADORES=1 habilita a interface. O servidor mantém os controles de titularidade, permissão e plano. Sem a variável, os importadores não consultam o piloto. Use apenas arquivos sintéticos. Após armazenar, reabra o importador, selecione o formato original (o nome não fica no banco) e confira a prévia antes de gravar. Um mesmo titular só tem uma cópia ativa. A revisão não descarta essa cópia. Após confirmar o resultado, use Gerenciar cópia temporária e descarte somente a versão de teste.

- Meat Intelligence: CSV/Excel até 1 MiB para apuração. Fotos permanecem no envio privado existente.
- NURA operacional: até 2 MiB para leitura remota. CSV maior exige selecionar o original local, conferido contra o SHA-256 registrado, para leitura em partes sem nova transferência. Essa conferência local não prova integridade do objeto remoto.
- UploadPlanilha, incluindo Controladoria: até 4 MiB, com 2 MiB para a opção de planilha com suporte ODS. O formato e o plano continuam validados no fluxo existente.

O limite para guardar não amplia os limites do processamento. A conferência remota integral consome downloads do B2. Não executar uma leitura de 2,5 GB com teto diário de 1 GB. Para desativar, remova as flags no próximo Preview. Nenhum segredo deve usar NEXT_PUBLIC_.


## Validação em produção

O painel administrativo continua exclusivo do Master. Use dados sintéticos e descarte a cópia após a conferência. A ativação exige PILOTO_B2_ENABLED=1, PILOTO_B2_PROD_REF do projeto oficial e bucket/região verificados. O prefixo validacao-producao é separado do Preview. O acesso do produtor exige simultaneamente PILOTO_B2_LIBERAR_PROD=1, PILOTO_B2_PRODUTORES_ENABLED=1 e inclusão do UUID verificado em PILOTO_B2_TITULARES. NEXT_PUBLIC_PILOTO_B2_IMPORTADORES=1 habilita a consulta à API nos importadores. A sessão e as permissões continuam no servidor.

O produtor pode ler por até 24 h desde a reserva. O cron diário de 05h35 UTC usa CRON_SECRET na API existente e recolhe apenas as reservas dos titulares listados com mais de 24 h e 10 minutos. A remoção física pode levar até o próximo ciclo ou mais em caso de falha. Verificar respostas 503. O Master fora da lista mantém descarte manual. Descartar antes de retirar IDs da lista. Para suspender, desative PILOTO_B2_ENABLED e reimplante. Não promova o relatório do Preview.
