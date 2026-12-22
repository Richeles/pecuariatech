// Os IDs são os mesmos das mídias externas. A autorização da aula vem do servidor.
type Modulo = { nome:string; aulas:number[]; relacionadas?:number[]; resumo:string; rota?:string; guia:[string,string][] };
export const modulos:Modulo[] = [
  {nome:"Primeiros passos", aulas:[1,2], rota:"dashboard",
    resumo:"Confira a conta, o plano e a propriedade antes de ler os indicadores da fazenda.",
    guia:[
      ["Acesso e planos","Confira o plano no menu. Em Planos, compare benefícios e periodicidades antes de escolher. Depois do pagamento, confira se a assinatura foi ativada no painel."],
      ["Dashboard e indicadores","Confira receita, resultado e ganho médio diário. Se aparecer “Aguardando dados”, revise os cadastros de origem. Um campo vazio não representa zero."],
      ["Organizar a propriedade","Identifique as pastagens e os piquetes. Cadastre os animais e confira a localização de cada brinco. Use os mesmos nomes em todos os registros."]
    ]},
  {nome:"Rebanho", aulas:[3], relacionadas:[17,4], rota:"dashboard/rebanho",
    resumo:"Identifique os animais pelo brinco, confira as pesagens e acompanhe as campanhas sanitárias.",
    guia:[
      ["Cadastrar ou importar","Em Novo Animal, informe o brinco, sexo, nascimento e peso. Selecione Cadastrar Animal. Para uma lista, use Importar dados e confira as linhas confirmadas antes de reenviar."],
      ["Sanidade & Campanhas","Em Rebanho, compare os totais sem peso e sem localização. O percentual de cadastro básico usa esses dois campos. Verifique na ficha individual o produto, a data, o lote e o responsável por cada aplicação."],
      ["Histórico individual","Localize o brinco e confira pesagens, vacinação, tratamentos e ocorrências. Antes de incluir um registro, confira data e identificação do animal."],
      ["Brincos RFID e sensores","Em Integrar brincos, coleiras e sensores, confira a integração do equipamento. Em Brincos RFID e Sensores, compare o brinco e a última leitura. O RFID identifica o animal. Peso, GPS e temperatura dependem dos dispositivos conectados."]
    ]},
  {nome:"NURA Preventiva 360°", aulas:[17], relacionadas:[3,18], rota:"dashboard/rebanho/nura",
    resumo:"Em Rebanho, abra a NURA Rebanho para conferir vacinação, sanidade, clima e conforto dos animais.",
    guia:[
      ["Visão preventiva","Confira a atualização, os alertas e os animais citados. Abra a função correspondente para conferir a origem de cada indicação."],
      ["Vacinação","Compare o brinco, a data de nascimento e os comprovantes com o histórico. A falta de registro, sozinha, não comprova atraso."],
      ["Sanidade","Confira as ocorrências e os tratamentos na ficha do animal. Encaminhe dúvidas clínicas ao responsável técnico."],
      ["Ações preventivas","Escolha uma pendência, localize o cadastro de origem e confira o que já foi executado antes de atualizar o registro."],
      ["Radar regional","Confira a região, a fonte e a data dos avisos disponíveis. Um aviso regional não confirma uma ocorrência na propriedade."],
      ["Clima e conforto","Verifique a localidade, a data da leitura e as condições indicadas. Confira no campo a disponibilidade de água e sombra."],
      ["Manejo e lotação","Compare a localização registrada com o piquete atual e a quantidade de animais. Confira a última mudança de lote."],
      ["GMD e engorda","Compare duas pesagens do mesmo animal com datas diferentes. Se Engorda estiver disponível, confira também a evolução do lote."],
      ["Dados pendentes","Localize o campo ausente, revise o módulo indicado e volte à visão preventiva para conferir a atualização."]
    ]},
  {nome:"Pastagem", aulas:[4,18], relacionadas:[17,8], rota:"dashboard/pastagem",
    resumo:"Confira a lotação, o clima e a disponibilidade de pasto. Para vacinação e conforto dos animais, veja a NURA Preventiva em Rebanho.",
    guia:[
      ["Cadastrar a primeira pastagem","Abra + Novo Piquete. Se não houver pastagem, escolha Cadastrar primeira pastagem. Informe o nome e a área em hectares. Preencha forragem, município e UF quando disponíveis. Salve e volte a Novo Piquete."],
      ["Cadastrar um piquete","Em Pastagem vinculada, escolha a área correta. Informe número, nome e hectares do piquete. Confira forragem, capacidade em UA e status operacional. Clique em Salvar Piquete."],
      ["Ocupação e clima","Compare a Distribuição dos piquetes com os animais vinculados e o último manejo. Confira a região e a atualização em Clima e adaptação forrageira."],
      ["Motor π e nutrição","Em Análise da Pastagem, veja Diagnóstico do Motor π, Simulação de lotação e Autonomia forrageira. Para discutir suplementação, leve categoria, peso, meta de ganho e dados da forragem à NURA Nutrição em Engorda, se disponível no plano."]
    ]},
  {nome:"Engorda", aulas:[7], relacionadas:[8,13], rota:"dashboard/engorda",
    resumo:"Acompanhe o lote desde a entrada e compare o ganho médio diário com a meta de produção.",
    guia:[
      ["Formar o lote","Cadastre o lote na Engorda. Confira os animais pelo brinco e a origem no piquete. Revise a data de entrada antes de comparar pesagens."],
      ["Interpretar o ganho","Divida a diferença de peso pelos dias entre duas pesagens do mesmo animal. Confira a unidade em kg por dia. Uma única pesagem não basta."],
      ["Projeção e Motor π","Compare prazo, ganho e custo nos cenários disponíveis. Confira a dieta com a NURA Nutrição e os custos no Financeiro antes de decidir."]
    ]},
  {nome:"NURA Nutrição", aulas:[8,21], relacionadas:[7,13], rota:"dashboard/engorda",
    resumo:"Organize insumos e aplicações por lote para conferir o custo alimentar e formular perguntas à NURA.",
    guia:[
      ["Catálogo de insumos","Em Engorda, abra Nutrição e confira insumo, unidade e preço. Diferencie o preço por quilo do valor da embalagem."],
      ["Aplicações e custo diário","Selecione o lote e confira data e quantidade aplicada. Compare o custo do período com as quantidades registradas."],
      ["Consultar a NURA","Em Assistente Nura, informe a meta do lote e pergunte quais dados faltam para comparar dietas. Confira a resposta com o responsável técnico."]
    ]},
  {nome:"Meat Intelligence 360°", aulas:[13,20,22,23], relacionadas:[7,8,9], rota:"meat-intelligence",
    resumo:"Relacione rendimento, marmoreio, origem e resultado financeiro do lote com o padrão pedido pelo comprador.",
    guia:[
      ["Marmoreio sem lote","Entre em Qualidade ou use Conferir marmoreio sem lote. Selecione JMGA BMS ou MSA e confira a nota do laudo. Na foto, toque no músculo. A leitura local mede pixels claros e não atribui nota ou certificação."],
      ["Meta de venda","Escolha mercado, corte, padrão e qualidade desejada. Use Guardar meta nesta aba. Se criar o lote a partir da meta, confirme o vínculo ao voltar. Fechar a aba descarta a meta."],
      ["Romaneio e rendimento","Escolha o lote da Engorda. Em Dados e fotos, confira data, frigorífico, referência, cabeças, descartes e pesos do mesmo grupo. Clique em Salvar apuração. Compare até três lotes pelo rendimento de carcaça quente."],
      ["Qualidade e origem","Confira escala, peso frio, acabamento, gordura, área de olho de lombo, pH e horário. Consulte o histórico, a Rastreabilidade e o Dossiê para revisar brincos, piquetes de origem e datas."],
      ["NURA e resultado do lote","Compare dieta e raça em lotes com a mesma escala. Confira bônus e descontos já incluídos no líquido. O resultado local desconta o custo total e não cria lançamento financeiro. Use Baixar ficha para guardar a análise."]
    ]},
  {nome:"Financeiro", aulas:[5,6,24], relacionadas:[9,10], rota:"dashboard/financeiro",
    resumo:"Confira o fluxo de caixa e identifique o que alterou o resultado do período.",
    guia:[
      ["Conferir lançamentos","Compare data, categoria e valor com a nota ou comprovante. Verifique as entradas de vendas e as saídas de insumos antes de lançar novamente."],
      ["Interpretar o resultado","Compare meses fechados. Separe variação de quantidade e de preço. Confira os relatórios liberados no plano antes de exportar."],
      ["Pré-conciliação fiscal e bancária","A partir do Profissional, importe a NF-e XML e o extrato compatível. Confira titular, forma de pagamento e vínculos. Consulte possíveis registros existentes e baixe o relatório; a conferência não contabiliza nem consulta a SEFAZ."]
    ]},
  {nome:"CFO Inteligente", aulas:[9], relacionadas:[5,10], rota:"dashboard/cfo",
    resumo:"Use indicadores e alertas para localizar despesas que merecem revisão e conferir as recomendações da NURA.",
    guia:[
      ["Indicadores e alertas","Confira o período, a receita e os custos. Ao encontrar uma variação, abra Financeiro e localize os lançamentos que a explicam."],
      ["Revisar uma decisão","Verifique se o período está completo. Compare o alerta com os comprovantes e confira o histórico disponível antes de decidir."]
    ]},
  {nome:"Planilha Operacional", aulas:[10], relacionadas:[11,5], rota:"dashboard/planilha-operacional",
    resumo:"Reúna os registros da fazenda, importe informações por destino e gere relatórios em Excel ou PDF.",
    guia:[
      ["Importar por destino","Em Importar, validar e consolidar dados, escolha o módulo de destino, o formato e o arquivo. Confira o destino antes de enviar para o Motor π."],
      ["Resolver pendências","Compare linhas recebidas, confirmações e avisos. Revise no módulo de destino e corrija apenas os registros pendentes."],
      ["Conferir indicadores","Compare animais e localização, ocupação dos piquetes, evolução de peso dos lotes e fluxo financeiro. Os dados disponíveis dependem dos módulos ativos."],
      ["Baixar Excel ou PDF","Em Gerar relatórios inteligentes, use Baixar Excel completo para trabalhar nas abas disponíveis ou Baixar PDF executivo para consultar resumo e gráficos. O Master vê dados agregados em uma tela própria."]
    ]},
  {nome:"Linha do Tempo", aulas:[11], relacionadas:[10,3], rota:"dashboard/linha-do-tempo",
    resumo:"Reconstrua a sequência de movimentações e identifique onde um registro precisa de revisão.",
    guia:[
      ["Atualizar eventos","Clique em Atualizar eventos. Compare os indicadores atuais com a atividade por competência e as receitas e despesas registradas."],
      ["Filtrar por módulo","Em Eventos e alterações registradas, troque Todos os módulos por Financeiro, Rebanho, Pastagem e piquetes, Engorda ou ICBC. Confira a data e a identificação do evento."],
      ["Investigar ausências","Confira Estado das fontes e volte ao cadastro de origem. Verifique o período e os vínculos antes de repetir uma operação."]
    ]},
  {nome:"Gestão empresarial", aulas:[12],
    resumo:"Compare períodos equivalentes entre unidades autorizadas e identifique duplicidades.",
    guia:[["Consolidar resultados","Confira cada unidade separadamente. Verifique se transferências internas aparecem nas duas pontas e compare os mesmos meses."]]},
  {nome:"Cooperativa", aulas:[14],
    resumo:"Administre as vagas e acompanhe os convites até a ativação dos cooperados.",
    guia:[["Apresentar um plano","Escolha o módulo de interesse e confira o plano indicado na aula. Mostre a demonstração e confirme as condições do pacote antes de convidar."],["Conferir vagas","Em Pacote e pagamento, confira o pacote. Em Carteira e convites, compare convites pendentes e ativações antes de reenviar."]]},
  {nome:"Equipe RTV", aulas:[15],
    resumo:"Apresente as ferramentas, compartilhe seu link de indicação e acompanhe o funil comercial.",
    guia:[["Demonstrar por necessidade","Pergunte qual rotina o produtor deseja resolver. Mostre a aula correspondente e confira o plano antes de fazer a oferta."],["Acompanhar a indicação","Copie o link individual. Confira o funil e as assinaturas atribuídas em Minha carteira. Em Registrar atividade, anote o retorno."]]},
  {nome:"Admin Master", aulas:[16,19],
    resumo:"Revise aulas por perfil e acompanhe as fontes e decisões da NURA Executiva.",
    guia:[["Revisar conteúdo","Selecione uma prévia de perfil. Confira os passos e o áudio. O estúdio abre arquivos locais. A publicação institucional controla somente a campanha."],["Governança e promoções","No Painel Master, confira permissões, pacotes, campanhas e concessões. Verifique vigência, periodicidades e planos antes de aplicar alterações."],["NURA Executiva","Em NURA Executiva, confira Auditoria das fontes antes de usar a Controladoria ou a Consultoria NURA."]]}
];
