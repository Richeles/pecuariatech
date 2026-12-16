type Convite = {
  email: string;
  criado_em?: string | null;
  resgatado_em: string | null;
};

type Pacote = {
  nome: string;
  expira_em: string | null;
  suspenso_em: string | null;
};

export function checklistCooperado(convite: Convite, pacote: Pacote, agora: number) {
  const expiraEm = pacote.expira_em;
  const resgatado = Boolean(convite.resgatado_em);
  const situacao = pacote.suspenso_em ? "Suspenso"
    : expiraEm && Date.parse(expiraEm) <= agora ? "Vigência encerrada"
    : !expiraEm ? "Aguardando liberação"
    : resgatado ? "Dominus ativo" : "Aguardando resgate";
  const proximo = situacao === "Aguardando resgate" ? "Compartilhar o convite ou confirmar o resgate"
    : situacao === "Dominus ativo" ? "Acompanhar a vigência do acesso"
    : situacao === "Vigência encerrada" ? "Verificar renovação com a PecuariaTech"
    : "Consultar a situação do pacote";
  return { situacao, proximo, resgatado };
}

function campoCsv(dado: string | null | undefined) {
  const valor = dado ?? "";
  const literal = /^[\t\r\n]|^\s*[=+\-@]/.test(valor) ? "'" + valor : valor;
  return '"' + literal.replaceAll('"', '""') + '"';
}

export function demonstrativoCooperados(convites: Convite[], pacote: Pacote, agora: number) {
  const linhas = [[
    "Cooperado", "Pacote", "Convite gerado em", "Resgatado em",
    "Vigência do pacote até", "Situação", "Próxima ação", "Emitido em",
  ], ...convites.map(convite => {
    const { situacao, proximo } = checklistCooperado(convite, pacote, agora);
    return [convite.email, pacote.nome, convite.criado_em, convite.resgatado_em,
      pacote.expira_em, situacao, proximo, new Date(agora).toISOString()];
  })];
  return "\uFEFF" + linhas.map(linha => linha.map(campoCsv).join(";")).join("\r\n") + "\r\n";
}
