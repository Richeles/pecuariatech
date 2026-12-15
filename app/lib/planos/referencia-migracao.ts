const UUID = "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}";
const REFERENCIA = new RegExp(`^pt-upgrade:(${UUID})$`, "i");

export function referenciaMigracao(id: string) {
  return `pt-upgrade:${id}`;
}

export function identificarMigracao(referencia: string | null) {
  return referencia?.match(REFERENCIA)?.[1] ?? null;
}
