type Link = {
  animal_id: string; data_entrada: string; data_saida: string | null;
  peso_entrada_kg: unknown; peso_saida_kg: unknown;
};
type EventRow = {
  id: string; animal_id: string | null; data_evento: string;
  tipo: string; origem: string; valor: unknown;
};
function positive(x: unknown) {
  if (typeof x !== "number" && typeof x !== "string") return null;
  const n = Number(x);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// Only recorded outlays. A full ledger reconciliation requires separate evidence.
export function recordedFeedCost(links: Link[], events: EventRow[], complete: boolean) {
  const pending = (status: string) => ({ status, recorded_rs_per_kg: null });
  if (!complete) return pending("source_incomplete");
  if (!links.length) return pending("missing_links");
  const animals = new Set<string>();
  const { data_entrada: start, data_saida: end } = links[0];
  if (!start || !end || !(Date.parse(end) > Date.parse(start))) return pending("open_period");
  let gain = 0;
  for (const link of links) {
    const a = positive(link.peso_entrada_kg), b = positive(link.peso_saida_kg);
    if (!link.animal_id || animals.has(link.animal_id) || a === null || b === null ||
        start !== link.data_entrada || end !== link.data_saida) return pending("inconsistent_cohort");
    animals.add(link.animal_id);
    gain += b - a;
  }
  if (!(gain > 0)) return pending("nonpositive_gain");
  const ids = new Set<string>();
  const covered = new Set<string>();
  let cents = 0, wholeLot = false;
  for (const e of events) {
    if (!["alimentacao","nutricao","racao","suplementacao"].includes(e.origem?.trim().toLowerCase())) continue;
    if (!e.data_evento || !Number.isFinite(Date.parse(e.data_evento))) return pending("invalid_date");
    const day = e.data_evento.slice(0,10);
    if (day < start.slice(0,10) || day > end.slice(0,10)) continue;
    const value = positive(e.valor);
    if (e.tipo !== "despesa" || !e.id || ids.has(e.id) || value === null ||
        (e.animal_id && !animals.has(e.animal_id))) return pending("review_events");
    ids.add(e.id);
    if (e.animal_id) covered.add(e.animal_id);
    else wholeLot = true;
    cents += Math.round(value * 100);
  }
  if (wholeLot && covered.size) return pending("mixed_allocation");
  if (!wholeLot && covered.size !== animals.size) return pending("incomplete_allocation");
  if (!Number.isSafeInteger(cents) || cents <= 0) return pending("review_amount");
  return { status: "recorded_only", recorded_rs_per_kg: Number((cents / 100 / gain).toFixed(4)),
    gain_kg: gain, events: ids.size, start, end };
}
