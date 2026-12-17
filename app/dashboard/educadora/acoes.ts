"use server";

import { createHmac } from "node:crypto";
import { cookies } from "next/headers";
import { requireAdminMaster } from "@/app/services/admin/requireAdminMaster";
import { getRtvContext } from "@/app/api/rtv/_lib/context";

const central = "https://nura-educadora-pecuariatech.pottedchant512.chatgpt.site";
const porPlano = new Map([["basico",2],["profissional",3],["ultra",4],["empresarial",5],["premium_dominus",6]]);

export async function campanha(modo: "consultar" | "publicar" | "privar") {
  const segredo = process.env.NURA_CAMPAIGN_SECRET;
  if (!segredo || !["consultar","publicar","privar"].includes(modo)) return null;
  try {
    if (!(await requireAdminMaster()).authorized) return null;
    async function enviar(publica?:boolean) {
      const res = await fetch(central + "/campanha", {
        method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000),
        headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ segredo, escopo:"institucional", publica }),
      });
      if (!res.ok) throw new Error("Central indisponível");
      return await res.json();
    }
    // A versão anterior abria toda a biblioteca. Exigir confirmação do novo contrato.
    if (modo === "publicar" && (await enviar()).escopo !== "institucional") return null;
    const dados = await enviar(modo === "consultar" ? undefined : modo === "publicar");
    return typeof dados.publica === "boolean" ? dados.publica as boolean : null;
  } catch { return null; }
}

type Perfil = "plano" | "cooperativa" | "rtv" | "master";

async function escopo(perfil: Perfil) {
  try {
    let aula: number | "master" | undefined;
    if (perfil === "master") {
      if (!(await requireAdminMaster()).authorized) return null;
      aula = "master";
    } else if (perfil === "rtv") {
      if (!(await getRtvContext()).ok) return null;
      aula = 8;
    } else if (perfil === "plano" || perfil === "cooperativa") {
      // A sessão vai somente para o domínio oficial. A central recebe apenas o escopo temporário.
      const res = await fetch("https://www.pecuariatech.com/api/assinaturas/status?incluir_cooperativa=1", {
        cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000),
        headers: { cookie: (await cookies()).toString() },
      });
      if (!res.ok) return null;
      const dados = await res.json();
      if (perfil === "cooperativa" && dados.gestor_cooperativa === true) aula = 7;
      if (perfil === "plano" && dados.ativo === true && dados.origem !== "trial") aula = porPlano.get(dados.plano);
    }
    return aula ?? null;
  } catch { return null; }
}

// Somente o servidor filtra e entrega os roteiros autorizados.
const trilha: [number,string,string,string,string][] = [
  [2,"Primeiro acesso","Entre com o e-mail usado no cadastro. Se já tem conta, não faça outra.","Confira o plano no alto do menu. Abra Rebanho para começar pelo primeiro animal.","Se o painel ainda estiver vazio, vamos preencher um cadastro por vez."],
  [2,"Minha propriedade","Comece pelo Dashboard. Antes de lançar, confira se entrou na conta da fazenda certa.","Abra Pastagem e localize seus piquetes. Use o mesmo nome que a equipe usa no campo.","Se a lista for de outra propriedade, pare e confira o acesso."],
  [2,"Rebanho · cadastro e importação","Em Rebanho, clique em Novo Animal. Digite o brinco e confira sexo, nascimento e peso em quilos.","Revise e clique em Cadastrar Animal. Aguarde a confirmação. Para importar os demais, clique em Importar dados.","Escolha CSV, selecione um arquivo e confira o nome. Clique em Enviar para o Motor π. Confira os confirmados e os avisos antes de tentar novamente."],
  [2,"Pastagem · conferir um piquete","Abra Pastagem. Encontre o piquete pelo nome, por exemplo, Baixada.","Confira a área em hectares e quantos animais estão ali. Compare com a última mudança de lote.","Se a lotação parecer estranha, confira os vínculos antes de decidir a troca de pasto."],
  [2,"Financeiro · entradas e saídas","Abra Financeiro. Separe a nota do sal mineral e o comprovante da venda.","Confira a compra em Despesas e a venda em Receita. Compare as datas com o período do painel.","Se faltar um valor, procure o lançamento pela data antes de registrar de novo."],
  [3,"Financeiro profissional","Escolha um mês já encerrado. Confira primeiro as entradas e depois os custos.","Compare as despesas de alimentação com o mês anterior. O lote cresceu ou o preço mudou?","Volte ao lançamento que explica a diferença e confira o comprovante."],
  [4,"Engorda · acompanhar o lote","Abra Engorda e localize o lote. Confira se o brinco está associado ao lote correto.","Compare duas pesagens do mesmo animal e observe as datas.","De 285 para 300 quilos em 30 dias, o ganho médio foi de meio quilo por dia."],
  [4,"NURA Nutrição","Em Engorda, abra NURA Nutrição e confira a quantidade de animais e o peso do lote.","Confira o alimento, a unidade e o preço antes de comparar os custos.","Se faltar um dado, complete a informação antes de usar a recomendação."],
  [4,"CFO Inteligente","Abra CFO Inteligente. Confira o período do indicador que chamou sua atenção.","Se o custo aumentou, volte ao Financeiro e localize a maior despesa do mês.","Compare os mesmos períodos. Um indicador sem dados não significa custo zero."],
  [4,"Planilha Operacional","Abra Planilha Operacional e clique em Importar dados. Em Destino dos dados, escolha o módulo.","Selecione o formato e um arquivo. Confira o destino antes de enviar para o Motor π.","Compare o total de linhas com as confirmações e pendências. Corrija apenas o que ficou de fora."],
  [4,"Linha do Tempo","Abra Linha do Tempo e localize a última movimentação pela data.","Compare o evento com o registro de origem. Confira o brinco e a data.","Quando faltar um evento, revise o módulo de origem antes de repetir o lançamento."],
  [5,"Gestão empresarial","Comece com uma propriedade e um mês fechado. Anote receitas e custos desse período.","Repita a conferência para a segunda unidade autorizada, usando o mesmo mês.","Antes de consolidar, confira se uma transferência interna entrou duas vezes."],
  [6,"Meat Intelligence","Abra Meat Intelligence se estiver habilitado para sua conta. Identifique o lote da análise.","Confira a unidade do peso e a data de referência do preço.","Compare os cenários com a mesma base. Uma projeção ainda não é uma venda."],
  [7,"Cooperativa · acompanhar convites","Em Pacote e pagamento, confira o pacote ativo e as vagas.","Abra Carteira e convites. Confira o destinatário e veja se já há convite para ele.","Compare os convites com as ativações antes de reenviar."],
  [8,"RTV · indicação e carteira","Em Meu link individual de indicação, clique em Copiar link.","Confira o Funil das minhas indicações. Uma indicação ainda não confirma a venda.","Abra Minha carteira e confira Assinaturas atribuídas. Use Registrar atividade para anotar o contato."],
  [9,"Master · revisar antes de publicar","Em Admin Master, abra NURA Educadora 360°. Escolha a prévia do perfil.","Confira o roteiro e assista à prévia no estúdio. Revise a legenda, o áudio e cada clique.","Mantenha as aulas privadas. Use apenas material comercial aprovado em campanhas externas."]
];

export async function biblioteca(perfil: Perfil, previa?: number) {
  const autorizado = await escopo(perfil);
  if (!autorizado || (previa !== undefined && autorizado !== "master")) return [];
  const nivel = autorizado === "master" ? (previa ?? 9) : autorizado;
  if (!Number.isInteger(nivel) || nivel < 2 || nivel > 9) return [];
  return trilha.flatMap(([minimo,titulo,...passos],i) =>
    (nivel <= 6 ? minimo <= nivel : minimo === nivel)
      ? [{id:i+1,titulo,passos,versao:1}] : []);
}

export async function abrirEducadora(perfil: Perfil) {
  const segredo = process.env.NURA_CAMPAIGN_SECRET;
  if (!segredo) return null;
  try {
    const aula = await escopo(perfil);
    if (!aula) return null;
    const ticket = aula + "." + (Date.now() + 900_000);
    return central + "/#" + ticket + "." + createHmac("sha256", segredo).update(ticket).digest("hex");
  } catch { return null; }
}
