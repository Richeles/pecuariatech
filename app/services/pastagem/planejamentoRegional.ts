// Catálogo versionado de triagem agropecuária. Não é zoneamento de plantio,
// recomendação veterinária, estimativa genética ou previsão de produtividade.
export const VERSAO_REGIONAL = "br-uf-planejamento-2026-12-23-v1";

export const referencias = {
  ibge: { nome: "IBGE — Biomas e sistema costeiro-marinho", url: "https://www.ibge.gov.br/geociencias/cartas-e-mapas/informacoes-ambientais/15842-biomas.html" },
  inmet: { nome: "INMET — Normais climatológicas", url: "https://portal.inmet.gov.br/normais" },
  barenbrug: { nome: "Barenbrug — Urochloa e híbridos (catálogo comercial)", url: "https://www.barenbrug.com.br/cultivares-barenbrug/brachiaria" },
  hibrido: { nome: "Barenbrug — ficha Mulato II e drenagem", url: "https://barenbrug.com.br/product/pdf/generate/88" },
  soesp: { nome: "SOESP — qualidade e tratamento de sementes (catálogo comercial)", url: "https://sementesoesp.com.br/produtos/" },
  qualitas: { nome: "Qualitas — avaliação, seleção e acasalamento tropical", url: "https://qualitas.agr.br/nelore/" },
  abs: { nome: "ABS — genética de corte em vacas leiteiras (referência comercial específica)", url: "https://www.absglobal.com/br/solucoes/beef-infocus/" },
  norte: { nome: "Embrapa — estudos regionais de Roraima e Amapá (referência histórica)", url: "https://www.infoteca.cnptia.embrapa.br/infoteca/bitstream/doc/387577/1/Relatorio-da-I-reuniao-tecnica-sobre-pecuaria.pdf" },
  idam: { nome: "IDAM — ambientes de várzea e terra firme no Amazonas", url: "https://www.idam.am.gov.br/ater/producao-vegetal/" },
  pampa_nativo: { nome: "Embrapa Pecuária Sul — manejo e conservação de campo nativo", url: "https://www.embrapa.br/web/pecuaria-sul/busca-de-noticias/-/noticia/151202510/prosa-rural---como-melhor-manejar-campo-nativo-do-bioma-pampa" },
  matsuda: { nome: "Matsuda — Marandu (ficha comercial)", url: "https://www.matsuda.com.br/sementes-forrageiras/produto/brizantha" },
  amazonia: { nome: "Embrapa — risco de morte do Marandu na Amazônia", url: "https://www.embrapa.br/en/busca-de-publicacoes/-/publicacao/504600/solucoes-tecnologicas-para-a-sindrome-da-morte-do-capim-marandu" },
  tocantins: { nome: "Governo do Tocantins — contexto de pastagens do estado", url: "https://central.to.gov.br/download/350561" },
  cerrado: { nome: "Embrapa — manejo forrageiro em ILPF", url: "https://www.atermaisdigital.cnptia.embrapa.br/web/ilpf/pastagem" },
  semiarido: { nome: "IPA — segurança alimentar no semiárido", url: "https://www.ipa.br/novo/pdf/cadernos-do-semiarido/2---segurancaalimentar-enutricional.pdf" },
  palma: { nome: "CNA — palma forrageira no Nordeste", url: "https://www.cnabrasil.org.br/assets/arquivos/dtec-icna-pt-08palma_forrageira_herbicidas.21jul21.pdf" },
  pantanal: { nome: "Embrapa — diagnóstico de pastagens no Pantanal", url: "https://www.embrapa.br/en/busca-de-publicacoes/-/publicacao/1190017/diagnostico-e-monitoramento-de-pastagens-no-bioma-pantanal" },
  sudeste: { nome: "Incaper — diagnóstico e monitoramento por bioma", url: "https://biblioteca.incaper.es.gov.br/digital/bitstream/item/5403/1/diagnostico-monitoramento-pastagens-biomas-brasileiros.pdf" },
  minas: { nome: "IEF-MG — diversidade ambiental", url: "https://www.ief.mg.gov.br/w/biodiversidade-em-minas" },
  parana: { nome: "IDR-Paraná — aveia de inverno", url: "https://www.idrparana.pr.gov.br/Noticia/Aveia-e-opcao-de-inverno-e-exige-uso-de-sementes-certificadas" },
  inverno: { nome: "Barenbrug — azevéns de outono e inverno (catálogo comercial)", url: "https://www.barenbrug.com.br/forrageiras/azevens/products" },
  epagri: { nome: "Epagri — zoneamento agroecológico de SC", url: "https://ciram.epagri.sc.gov.br/ciram_arquivos/site/documentos/ZonAgroecoMapas.pdf" },
  pampa: { nome: "Embrapa Clima Temperado — forrageiras", url: "https://www.embrapa.br/web/clima-temperado/forrageiras" },
  ancp: { nome: "ANCP — características avaliadas e DEPs", url: "https://ancp.org.br/programas/conceitos-basicos/caracteristicas-avaliadas/" },
  ultrassom: { nome: "ANCP — mensuração de carcaça por ultrassom", url: "https://www.ancp.org.br/servicos/ultrassonografia-de-carcaca/" },
  brcorte: { nome: "BR-CORTE — exigências nutricionais, edição 2023", url: "https://brcorte.com.br/assets/book2023/br/17.pdf" },
  pastureio: { nome: "Pasture.io — monitoramento de pastos por dados e satélite", url: "https://help.pasture.io/how-does-pasture-io-measure-pasture-remotely" },
  agriwebb: { nome: "AgriWebb — planejamento do pastejo", url: "https://help.agriwebb.com/en/articles/13681604-grazing-management" },
  performance: { nome: "Performance Beef — gestão de cocho e desempenho", url: "https://www.performancelivestockanalytics.com/performance-beef" },
  tortuga: { nome: "Tortuga/dsm-firmenich — suplementação na estiagem (referência comercial)", url: "https://www.dsm-firmenich.com/tortuga/pt_BR/magazine-noticiario/noticias/periodo-de-seca-suplementos-nutricionais-mantem-os-resultados-positivos-na-pecuaria.html" },
} as const;
type Ref = keyof typeof referencias;
export const ambientes = {
  tropical_umido: "Tropical úmido / terra firme",
  tropical_sazonal: "Tropical sazonal / Cerrado ou transição",
  semiarido: "Semiárido / déficit hídrico prolongado",
  subtropical: "Subtropical / inverno frio",
  inundavel: "Várzea / área sujeita a inundação",
  altitude: "Altitude / frio ou relevo acidentado",
  campo_nativo: "Campo nativo / vegetação a conservar",
} as const;
type Ambiente = keyof typeof ambientes;
type UFInfo = { nome: string; regiao: string; ambientes: readonly Ambiente[]; foco: string; refs: readonly Ref[] };
const uf = (nome: string, regiao: string, zonas: Ambiente[], foco: string, refs: Ref[]): UFInfo => ({nome, regiao, ambientes: zonas, foco, refs});
// As zonas são hipóteses de triagem, não mapeamento de biomas no imóvel.
// Não inferir ambiente, drenagem, época das águas ou aptidão por UF.
export const catalogoUF = {
 AC: uf("Acre","Norte",["tropical_umido","inundavel"],"Distinguir terra firme de baixadas e investigar históricos de morte do capim-marandu.",["amazonia"]),
 AP: uf("Amapá","Norte",["tropical_umido","tropical_sazonal","inundavel","campo_nativo"],"Separar cerrados, terra firme e campos inundáveis; verificar pulso de inundação.",["ibge","amazonia","norte"]),
 AM: uf("Amazonas","Norte",["tropical_umido","inundavel"],"Diferenciar várzea e terra firme; planejar o acesso a água e áreas seguras nas cheias.",["ibge","amazonia","idam"]),
 PA: uf("Pará","Norte",["tropical_umido","tropical_sazonal","inundavel"],"Checar drenagem, sazonalidade local e histórico de degradação e morte súbita.",["amazonia"]),
 RO: uf("Rondônia","Norte",["tropical_umido","tropical_sazonal","inundavel"],"Investigar compactação e encharcamento antes de trocar gramíneas.",["amazonia"]),
 RR: uf("Roraima","Norte",["tropical_sazonal","tropical_umido","campo_nativo","inundavel"],"Distinguir lavrado e áreas florestais já abertas; não adotar calendário fixo do Brasil Central.",["ibge","inmet","norte"]),
 TO: uf("Tocantins","Norte",["tropical_sazonal","tropical_umido","inundavel"],"Planejar reserva para estiagem, calor e água; diferenciar Cerrado de áreas de transição e várzea.",["tocantins","cerrado"]),
 AL: uf("Alagoas","Nordeste",["tropical_umido","semiarido","tropical_sazonal"],"Diferenciar litoral/Zona da Mata, Agreste e Sertão; avaliar reserva adaptada à seca.",["semiarido","palma"]),
 BA: uf("Bahia","Nordeste",["semiarido","tropical_sazonal","tropical_umido","altitude"],"Separar oeste do Cerrado, semiárido, Chapada e faixa úmida; evitar uma única indicação estadual.",["semiarido","cerrado","palma"]),
 CE: uf("Ceará","Nordeste",["semiarido","tropical_umido","altitude","campo_nativo"],"Estocar volumoso e verificar água, irregularidade de chuva e condição das serras.",["semiarido","palma"]),
 MA: uf("Maranhão","Nordeste",["tropical_umido","tropical_sazonal","inundavel","semiarido"],"Distinguir transição amazônica, Cerrado e baixada; confirmar drenagem e ciclo das chuvas.",["ibge","cerrado"]),
 PB: uf("Paraíba","Nordeste",["semiarido","tropical_umido","altitude"],"Planejar reservas para Sertão/Cariri; diferenciar Agreste e faixa úmida.",["semiarido","palma"]),
 PE: uf("Pernambuco","Nordeste",["semiarido","tropical_umido","altitude"],"Considerar Sertão, Agreste e Zona da Mata; dimensionar reserva hídrica e volumosa.",["semiarido","palma"]),
 PI: uf("Piauí","Nordeste",["semiarido","tropical_sazonal","tropical_umido"],"Distinguir Cerrado do sul e semiárido; verificar calendário de chuvas e disponibilidade de água.",["semiarido","cerrado"]),
 RN: uf("Rio Grande do Norte","Nordeste",["semiarido","tropical_umido"],"Priorizar segurança hídrica no interior seco e condições distintas da faixa litorânea.",["semiarido","palma"]),
 SE: uf("Sergipe","Nordeste",["semiarido","tropical_umido","tropical_sazonal"],"Separar Alto Sertão, Agreste e litoral; evitar extrapolar a reserva de palma a todo o estado.",["semiarido","palma"]),
 DF: uf("Distrito Federal","Centro-Oeste",["tropical_sazonal","altitude"],"Considerar Cerrado de altitude, estiagem e correção do solo baseada em análise.",["cerrado","inmet"]),
 GO: uf("Goiás","Centro-Oeste",["tropical_sazonal","altitude","inundavel"],"Organizar águas/seca e integração lavoura-pecuária em áreas aptas.",["cerrado"]),
 MT: uf("Mato Grosso","Centro-Oeste",["tropical_sazonal","tropical_umido","inundavel","campo_nativo"],"Separar Cerrado, norte amazônico e planície pantaneira; atenção a calor, cheias e drenagem.",["amazonia","pantanal","cerrado"]),
 MS: uf("Mato Grosso do Sul","Centro-Oeste",["tropical_sazonal","inundavel","campo_nativo","subtropical"],"Distinguir planície pantaneira de planaltos; considerar frio no sul do estado.",["pantanal","cerrado"]),
 ES: uf("Espírito Santo","Sudeste",["tropical_umido","tropical_sazonal","altitude"],"Distinguir montanhas, tabuleiros e áreas sujeitas a estiagem; conservar solo e cobertura.",["sudeste"]),
 MG: uf("Minas Gerais","Sudeste",["tropical_sazonal","tropical_umido","semiarido","altitude"],"Separar norte semiárido, Cerrado, Zona da Mata e áreas de altitude.",["minas","sudeste","semiarido"]),
 RJ: uf("Rio de Janeiro","Sudeste",["tropical_umido","tropical_sazonal","altitude","inundavel"],"Distinguir baixadas, vertentes e serras; proteger cobertura e evitar erosão.",["sudeste"]),
 SP: uf("São Paulo","Sudeste",["tropical_sazonal","tropical_umido","subtropical","altitude"],"Planejar entressafra no interior; verificar frio e umidade nas regiões mais altas ou ao sul.",["sudeste","inverno"]),
 PR: uf("Paraná","Sul",["subtropical","tropical_sazonal","altitude"],"Diferenciar norte mais quente e regiões com geada; planejar pastagens de inverno.",["parana","inverno"]),
 SC: uf("Santa Catarina","Sul",["subtropical","altitude"],"Distinguir litoral e planalto; planejar vazio forrageiro e inverno conforme microclima.",["epagri","inverno"]),
 RS: uf("Rio Grande do Sul","Sul",["subtropical","campo_nativo","inundavel","altitude"],"Preservar campo nativo do Pampa e planejar oferta de inverno e risco de água na estiagem.",["pampa","inverno","pampa_nativo"]),
} satisfies Record<string, UFInfo>;
export type UF = keyof typeof catalogoUF;
const fontesUF: Record<UF,string> = {
  "AC": "https://www.embrapa.br/busca-de-noticias/-/noticia/3015125/dia-de-campo-na-tv---como-evitar-a-sindrome-da-morte-da-braquiaria",
  "AM": "https://www.alice.cnptia.embrapa.br/alice/bitstream/doc/386800/1/PASTAGENS.pdf#page=35",
  "AP": "https://www.infoteca.cnptia.embrapa.br/infoteca/bitstream/doc/341806/1/AP1989comportamentogramineasforrageiras.pdf#page=1",
  "PA": "https://ainfo.cnptia.embrapa.br/digital/bitstream/item/101783/1/500perguntasgadodecorte.pdf#page=112",
  "RO": "https://www.infoteca.cnptia.embrapa.br/infoteca/bitstream/doc/1064863/1/VIERAetalBoletimdePesquisa76..pdf#page=11",
  "RR": "https://www.infoteca.cnptia.embrapa.br/infoteca/bitstream/doc/904681/1/Sistema-de-producao-para-gado-de-corte-Roraima.pdf#page=7",
  "TO": "https://central.to.gov.br/download/350561#page=64",
  "AL": "https://www.sbpcnet.org.br/livro/70ra/trabalhos/resumos/1231_1ee7bf0cee00fe768137478fd302713c1.pdf#page=4",
  "BA": "https://inovagri.org.br/revista/index.php/rbai/article/view/1087/0",
  "CE": "https://www.ce.gov.br/ematerce/2018/04/26/boa-viagem-ematerce-participa-de-dia-de-campo-sobre-palma-forrageira/",
  "MA": "https://www.infoteca.cnptia.embrapa.br/infoteca/bitstream/doc/905864/1/Sistema-de-producao-para-gado-de-corte-regiao-dos-cerrados.pdf#page=8",
  "PB": "https://empaer.pb.gov.br/noticias/pesquisadores-da-paraiba-desenvolvem-palma-forrageira-mais-resistente-para-o-semiarido",
  "PE": "https://site.ipa.br/wp-content/uploads/2021/08/7-palma-forrageira-cultivo-e-usos.pdf#page=20",
  "PI": "https://ainfo.cnptia.embrapa.br/digital/bitstream/doc/1156621/1/ProdutividadeForragemTeoresProteinaBrutaFibraBPD151.2023.pdf#page=11",
  "RN": "https://repositorio.ufrn.br/bitstream/123456789/20506/1/FernandaDanieleGoncalvesDantas_DISSERT.pdf#page=51",
  "SE": "https://www.infoteca.cnptia.embrapa.br/infoteca/bitstream/doc/1024345/1/COT152.pdf#page=6",
  "DF": "https://sinj.df.gov.br/sinj/Norma/f399394d901046459c140b959b54d8f2/exec_dec_45810_2024.html",
  "GO": "https://goias.gov.br/emater/emater-goias-promove-melhorias-na-pecuaria-com-o-programa-bovinocultura-sustentavel/",
  "MT": "https://www.embrapa.br/web/agrobiologia/busca-de-noticias/-/noticia/2125574/pesquisas-apontam-formas-de-evitar-sindrome-da-morte-da-braquiaria-em-mato-grosso",
  "MS": "https://www.embrapa.br/en/busca-de-publicacoes/-/publicacao/1190017/diagnostico-e-monitoramento-de-pastagens-no-bioma-pantanal",
  "ES": "https://biblioteca.incaper.es.gov.br/digital/bitstream/123456789/4265/1/Souza-et-al-2021-Sistemas-silvipastoris-e-preparo-do-solo.pdf#page=8",
  "MG": "https://www.ief.mg.gov.br/w/biodiversidade-em-minas",
  "RJ": "https://www.infoteca.cnptia.embrapa.br/infoteca/bitstream/doc/338523/1/Zoneamento-RJ.PDF#page=89",
  "SP": "https://repositorio-aptaregional.agricultura.sp.gov.br/server/api/core/bitstreams/12e8b7f4-28e4-4e0a-80f5-d7b195810dfb/content#page=2",
  "PR": "https://www.idrparana.pr.gov.br/Noticia/Aveia-e-opcao-de-inverno-e-exige-uso-de-sementes-certificadas",
  "SC": "https://www.observatorioagro.sc.gov.br/noticias/desenvolvimento-rural/azevem-alto-vale-proporciona-ganhos-na-producao-de-forragem-e-no-desempenho-animal/",
  "RS": "https://www.embrapa.br/web/pecuaria-sul/busca-de-noticias/-/noticia/151202510/prosa-rural---como-melhor-manejar-campo-nativo-do-bioma-pampa"
};
export const opcoesUF = Object.entries(catalogoUF).map(([sigla, info]) => ({sigla: sigla as UF, nome: info.nome, regiao: info.regiao}));
export function perfilUF(value: unknown) {
  if (typeof value !== "string" || !Object.hasOwn(catalogoUF,value)) return null;
  return { uf: value as UF, ...catalogoUF[value as UF] };
}
export const situacoes = { desconhecida:"Não confirmada", seca:"Estiagem / déficit de água", aguas:"Chuvas / crescimento observado", transicao:"Transição de estação", frio:"Frio / geada", inundacao:"Encharcamento / cheia" } as const;
export const drenagens = { desconhecida:"Não avaliada", boa:"Bem drenado", ruim:"Drenagem deficiente / encharcamento" } as const;
export const fertilidades = { desconhecida:"Sem análise confirmada", baixa:"Baixa (avaliada)", media:"Média (avaliada)", alta:"Alta (avaliada)" } as const;
export const areas = { desconhecida:"Não confirmada", formada:"Área de pastagem já formada", nativa:"Campo ou vegetação nativa / área sensível" } as const;
export const categorias = { desconhecida:"Não informada", cria:"Cria / matrizes", recria:"Recria", terminacao:"Terminação" } as const;
export const sistemas = { desconhecido:"Não informado", pasto:"A pasto", semi:"Semiconfinamento", confinamento:"Confinamento" } as const;
export class PlanejamentoRegionalInvalido extends Error {}
function opcao<T extends Record<string,string>>(v: unknown, obj:T, campo:string): keyof T {
  if (typeof v !== "string" || !Object.hasOwn(obj,v)) throw new PlanejamentoRegionalInvalido("Parâmetro inválido: "+campo);
  return v as keyof T;
}

export function montarPlanejamentoRegional(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new PlanejamentoRegionalInvalido("Informe UF e contexto local.");
  const d = input as Record<string,unknown>;
  const p = perfilUF(d.uf);
  if (!p) throw new PlanejamentoRegionalInvalido("UF inválida.");
  const ambiente = d.ambiente === "desconhecido" ? "desconhecido" : opcao(d.ambiente, ambientes, "ambiente");
  if (ambiente !== "desconhecido" && !(p.ambientes as readonly string[]).includes(ambiente)) throw new PlanejamentoRegionalInvalido("Ambiente fora da triagem estadual. Revise a localização.");
  const situacao = opcao(d.situacao, situacoes, "situação");
  const drenagem = opcao(d.drenagem, drenagens, "drenagem");
  const fertilidade = opcao(d.fertilidade, fertilidades, "fertilidade");
  const area = opcao(d.area, areas, "área");
  const categoria = opcao(d.categoria, categorias, "categoria");
  const sistema = opcao(d.sistema, sistemas, "sistema");
  const alertas:string[] = [], candidatos:string[] = [], suprimento:string[] = [];
  const conservacao = area !== "formada" || ambiente === "campo_nativo" || ambiente === "inundavel";
  const bloqueio = conservacao || fertilidade === "desconhecida" || drenagem !== "boa" || ambiente === "desconhecido" || situacao === "inundacao" || situacao === "desconhecida";
  if (conservacao) alertas.push("Não indicar formação, introdução de exóticas ou conversão de vegetação. Verificar uso permitido da área e manejo do pasto já existente.");
  if (drenagem !== "boa" || situacao === "inundacao" || ambiente === "inundavel") alertas.push("Avaliar drenagem e inundação; não indicar Marandu nem híbridos sensíveis a encharcamento sem diagnóstico local.");
  if (ambiente === "desconhecido" || situacao === "desconhecida") alertas.push("Não há condição climática/ambiental confirmada. UF não substitui medições da área.");
  if (fertilidade === "desconhecida") alertas.push("Confirmar fertilidade por análise do solo e avaliação técnica antes da triagem de cultivares.");
  if (categoria === "desconhecida" || sistema === "desconhecido") alertas.push("Completar fase e sistema antes da tomada de decisão nutricional.");
  if (!bloqueio) {
    if (ambiente === "semiarido") candidatos.push("Sorgo forrageiro e milheto como alternativas de reserva, condicionadas à aptidão hídrica e janela local.", "Palma forrageira como reserva complementar, não como gramínea de pastejo nem dieta exclusiva.");
    else if (ambiente === "subtropical" || ambiente === "altitude" || situacao === "frio") candidatos.push("Aveia e azevém de inverno somente onde clima, altitude, solo e calendário local forem adequados.");
    else {
      candidatos.push("Urochloa spp.: pesquisar cultivar e ficha técnica conforme fertilidade, seca, drenagem e pragas; não assumir adaptação de toda a espécie.");
      if (fertilidade !== "baixa") candidatos.push("Megathyrsus maximus (ex.: Mombaça): avaliar em áreas de maior capacidade de manejo e fertilidade suficiente, confirmada por técnico.");
    }
  }
  if (situacao === "seca" || ambiente === "semiarido") suprimento.push("Medir massa e qualidade do pasto, estoque de volumoso, água e consumo. Avaliar com nutricionista a necessidade de correção mineral, proteica ou energética; suplementação não substitui falta de fibra/volumoso.");
  if (situacao === "frio" || ambiente === "subtropical") suprimento.push("Planejar vazio forrageiro e reservas de feno/silagem com base em aferições; revisar energia e proteína da dieta.");
  if (situacao === "inundacao" || ambiente === "inundavel") suprimento.push("Priorizar acesso seguro a água, abrigo e forragem em área permitida; reavaliar o estoque e capacidade de deslocamento.");
  if (situacao === "aguas" || situacao === "transicao") suprimento.push("Reavaliar massa, qualidade, oferta e consumo em cada rotação; ajustes minerais ou energéticos dependem de análise da dieta e objetivo.");
  if (suprimento.length === 0) suprimento.push("Sem condição local conhecida: coletar medições antes de definir suplementação.");
  if (categoria === "cria") suprimento.push("Acompanhar condição corporal, reprodução, lactação e desempenho dos bezerros.");
  if (categoria === "recria") suprimento.push("Registrar pesos em datas comparáveis; confrontar ganho médio diário com oferta, sanidade e custo.");
  if (categoria === "terminacao") suprimento.push("Verificar consumo, sobras, GMD e acabamento medido; adaptar mudanças de dieta com responsável técnico.");
  if (sistema === "semi" || sistema === "confinamento") suprimento.push("Registrar matéria seca oferecida e sobra no cocho, com adaptação monitorada e análise da dieta. Não inferir consumo real pela dose planejada.");
  return {
    versao: VERSAO_REGIONAL, natureza: "planejamento_orientativo_sem_gravacao",
    perfil: p, contexto: { ambiente,situacao,drenagem,fertilidade,area,categoria,sistema, fonte:"informado_pelo_usuario" },
    aptidao_confirmada: false,
    candidatos, alertas, suplementacao:suprimento,
    horizontes: [
      { prazo:"0–30 dias", titulo:"Diagnóstico do lote e da área", acoes:["Registrar localização e piquetes; vincular animais às movimentações reais.", "Medir matéria seca, resíduo, água, peso e condição corporal; consultar UltraClima e orçamento forrageiro. Verificar origem, cultivar, valor cultural e certificação de sementes antes de qualquer compra.", "Conferir sanidade, identificação e dieta existente."], indicadores:["kg MS/ha","UA/ha real","peso vivo","condição corporal"] },
      { prazo:"31–90 dias", titulo:"Desempenho e controle do custo", acoes:["Revisar lotação e descanso com medições; não usar intervalo fixo de rotação.", "Registrar pesagens comparáveis, alimento oferecido, sobras e custos comprovados.", "Avaliar GMD, conversão em kg MS/kg de ganho e custo por kg de ganho somente com consumo e pesos reais."], indicadores:["GMD","consumo de MS","conversão alimentar","custo/kg de ganho"] },
      { prazo:"3–12 meses", titulo:"Acabamento e resultado industrial", acoes:["Planejar reserva entre estações; revisar metas de terminação por lote.", "Se disponível, coletar ultrassonografia profissional: AOL, gordura subcutânea/garupa e marmoreio.", "Conciliar lote e romaneio no Meat Intelligence: peso vivo, carcaça quente, rendimento e bonificação real."], indicadores:["AOL (cm²)","gordura (mm)","marmoreio medido","kg de carcaça e rendimento"] },
      { prazo:"1–5 anos", titulo:"Melhoramento contínuo", acoes:["Definir objetivo de seleção equilibrando adaptação, fertilidade, sanidade, crescimento, eficiência e carcaça.", "Usar DEPs e acurácia do programa de avaliação na mesma raça/base/ano; não comparar avaliações incompatíveis.", "Comparar grupos contemporâneos e progênies, preservar diversidade e registrar resultados industriais por ciclo."], indicadores:["DEP e acurácia","taxa de prenhez e desmama","desempenho por grupo","carcaça por progênie"] },
    ],
    fontes: [{id:"uf-"+p.uf,nome:"Consulta estadual — "+p.nome,url:fontesUF[p.uf]}, ...Array.from(new Set<Ref>(["ibge","inmet",...p.refs,"barenbrug","hibrido","matsuda","soesp","inverno","cerrado","semiarido","brcorte","ancp","ultrassom","qualitas","abs","pastureio","agriwebb","performance","tortuga"])).map(id=>({id,...referencias[id]}))],
    limites:["Triagem para estudo, não indicação de cultivar, plantio, dose, tratamento, acasalamento ou previsão de carcaça.", "Confirmar município, solo, fertilidade, drenagem, espécie, análise bromatológica, categoria, água e responsável técnico. Consultar clima local e regras ambientais.", "Não altera planos, fórmulas NURA/BR-CORTE, Motor π, registros, CFO ou Meat Intelligence. Não faz contratação nem consulta a APIs comerciais."],
  };
}
export type PlanejamentoRegional = ReturnType<typeof montarPlanejamentoRegional>;
