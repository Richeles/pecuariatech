const DIA_MS = 86_400_000;

type Pesagem = { animal_id: string; data: string; peso_kg: number };
type Associacao = {
  animal_id: string;
  data_entrada: string;
  data_saida: string | null;
  peso_entrada_kg: number | string | null;
  peso_saida_kg: number | string | null;
};

export function diasDaSerie(inicio: string, fim: string): string[] {
  const dias: string[] = [];
  for (let cursor = Date.parse(inicio); cursor <= Date.parse(fim); cursor += DIA_MS) {
    dias.push(new Date(cursor).toISOString().slice(0, 10));
  }
  return dias;
}

export function serieGmd(associacoes: Associacao[], pesagens: Pesagem[], inicio: string, fim: string) {
  const dias = new Map<string, { somaKg: number; amostras: number }>();
  let ganhoKg = 0;
  let animalDias = 0;
  const animaisMedidos = new Set<string>();
  const pesagensPorAnimal = new Map<string, Pesagem[]>();
  for (const pesagem of pesagens) {
    const anteriores = pesagensPorAnimal.get(pesagem.animal_id) ?? [];
    anteriores.push(pesagem);
    pesagensPorAnimal.set(pesagem.animal_id, anteriores);
  }

  for (const associacao of associacoes) {
    const pesos = new Map<string, number>();
    for (const pesagem of pesagensPorAnimal.get(associacao.animal_id) ?? []) {
      if (pesagem.data >= associacao.data_entrada && (!associacao.data_saida || pesagem.data < associacao.data_saida)) {
        pesos.set(pesagem.data, pesagem.peso_kg);
      }
    }

    const entrada = Number(associacao.peso_entrada_kg);
    const saida = Number(associacao.peso_saida_kg);
    if (entrada > 0 && Number.isFinite(entrada)) pesos.set(associacao.data_entrada, entrada);
    if (saida > 0 && Number.isFinite(saida) && associacao.data_saida) pesos.set(associacao.data_saida, saida);

    const pontos = [...pesos.entries()].sort(([a], [b]) => a.localeCompare(b));
    for (let i = 1; i < pontos.length; i += 1) {
      const [dataAnterior, pesoAnterior] = pontos[i - 1];
      const [data, peso] = pontos[i];
      const diasMedidos = (Date.parse(data) - Date.parse(dataAnterior)) / DIA_MS;
      const ganho = peso - pesoAnterior;
      if (data < inicio || data > fim || diasMedidos <= 0 || !Number.isFinite(ganho)) continue;
      if (dataAnterior >= inicio) {
        ganhoKg += ganho;
        animalDias += diasMedidos;
        animaisMedidos.add(associacao.animal_id);
      }
      if (diasMedidos === 1) {
        const dia = dias.get(data) ?? { somaKg: 0, amostras: 0 };
        dia.somaKg += ganho;
        dia.amostras += 1;
        dias.set(data, dia);
      }
    }
  }

  return {
    gmd_periodo_kg_dia: animalDias ? ganhoKg / animalDias : null,
    animal_dias_medidos: animalDias,
    animais_medidos_periodo: animaisMedidos.size,
    dias: diasDaSerie(inicio, fim).map(data => {
      const medicao = dias.get(data);
      return {
        data,
        gmd_kg_dia: medicao ? medicao.somaKg / medicao.amostras : null,
        animais_medidos: medicao?.amostras ?? 0,
      };
    }),
  };
}
