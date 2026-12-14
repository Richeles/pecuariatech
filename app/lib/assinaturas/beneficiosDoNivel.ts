export function beneficiosDoNivel(nivel: number) {
  if (nivel >= 999) {
    return {
      all: true,
      rebanho: true,
      pastagem: true,
      financeiro: true,
      financeiro_profissional: true,
      financeiro_ultra: true,
      cfo: true,
      cfo_ultra: true,
      motor_pi: true,
      engorda_base: true,
      engorda_ultra: true,
      multiusuario: true,
      esg: true,
    };
  }

  return {
    all: false,
    rebanho: true,
    pastagem: true,
    engorda_base: nivel >= 2,
    // Financeiro essencial integra todos os planos ativos.
    // Profundidade profissional e ultra permanece diferenciada por nível.
    financeiro: nivel >= 1,
    financeiro_profissional: nivel >= 2,
    financeiro_ultra: nivel >= 3,
    cfo: nivel >= 3,
    cfo_ultra: nivel >= 3,
    motor_pi: nivel >= 3,
    engorda_ultra: nivel >= 3,
    multiusuario: nivel >= 4,
    esg: nivel >= 3,
  };
}
