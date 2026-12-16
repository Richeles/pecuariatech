"use client";

import { useEffect, useState } from "react";

type Vinculo = {
  id: string;
  animal: string | null;
  lote: string | null;
  origem: string | null;
  data_entrada: string;
  data_saida: string | null;
};

type Pagina = {
  associations: Vinculo[];
  proximo_cursor: string | null;
};

const texto = {
  pt: {
    titulo: "Origem e rastreabilidade",
    descricao: "Consulte o vínculo entre animal, lote de engorda e origem registrada.",
    abrir: "Consultar rastreabilidade",
    fechar: "Ocultar rastreabilidade",
    carregando: "Consultando vínculos de Engorda…",
    vazio: "Nenhum vínculo de Engorda encontrado nesta conta.",
    erro: "Não foi possível consultar a rastreabilidade.",
    acesso: "Rastreabilidade disponível para Dominus 360° e Admin Master.",
    tentar: "Tentar novamente",
    indicadores: "Rendimento de carcaça e margem aguardam dados industriais e comerciais.",
    colunas: ["Brinco", "Lote", "Origem", "Entrada", "Saída da Engorda"],
    anterior: "Anterior",
    proxima: "Próxima",
    pagina: "Página",
  },
  es: {
    titulo: "Origen y trazabilidad",
    descricao: "Consulte el vínculo entre el animal, el lote de engorde y su origen registrado.",
    abrir: "Consultar trazabilidad",
    fechar: "Ocultar trazabilidad",
    carregando: "Consultando vínculos de engorde…",
    vazio: "Esta cuenta no tiene vínculos de engorde.",
    erro: "No se pudo consultar la trazabilidad.",
    acesso: "Trazabilidad disponible para Dominus 360° y Admin Master.",
    tentar: "Reintentar",
    indicadores: "El rendimiento de la canal y el margen requieren datos industriales y comerciales.",
    colunas: ["Arete", "Lote", "Origen", "Entrada", "Salida de engorde"],
    anterior: "Anterior",
    proxima: "Siguiente",
    pagina: "Página",
  },
} as const;

export default function MeatIntelligencePanel({ lang = "pt", expandido = false }: {
  lang?: "pt" | "es";
  expandido?: boolean;
}) {
  const labels = texto[lang];
  const [abertoLocalmente, setAberto] = useState(false);
  const aberto = expandido || abertoLocalmente;
  const [cursores, setCursores] = useState<(string | null)[]>([null]);
  const [dados, setDados] = useState<Pagina | null>(null);
  const [erro, setErro] = useState("");
  const [revisao, setRevisao] = useState(0);
  const cursor = cursores.at(-1) ?? null;

  useEffect(() => {
    if (!aberto) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ visao: "meat-intelligence" });
    if (cursor) params.set("cursor", cursor);

    async function consultar() {
      setDados(null);
      setErro("");
      try {
        const response = await fetch(`/api/engorda/animais?${params}`, {
          signal: controller.signal,
          credentials: "same-origin",
          cache: "no-store",
        });
        if (response.status === 403) {
          if (!controller.signal.aborted) setErro(labels.acesso);
          return;
        }
        if (!response.ok) throw new Error();
        const pagina = await response.json() as Pagina;
        if (!Array.isArray(pagina.associations)) throw new Error();
        if (!controller.signal.aborted) setDados(pagina);
      } catch {
        if (!controller.signal.aborted) setErro(labels.erro);
      }
    }

    void consultar();
    return () => controller.abort();
  }, [aberto, cursor, revisao, labels]);

  const botao = "rounded-lg border border-emerald-400/50 px-3 py-2 text-sm font-semibold text-emerald-100 hover:bg-emerald-900 disabled:opacity-40";
  const formatarData = (data: string | null) => data?.split("-").reverse().join("/") || "—";

  return (
    <section className="rounded-3xl border border-emerald-400/25 bg-[#173828] p-5 text-emerald-50 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black text-white">{expandido ? labels.titulo : "Meat Intelligence"}</h2>
          {!expandido && <p className="mt-1 font-semibold text-emerald-200">{labels.titulo}</p>}
          <p className="mt-2 text-sm text-emerald-100/80">{labels.descricao}</p>
        </div>
        {!expandido && (
          <button type="button" aria-expanded={aberto} className={botao} onClick={() => setAberto((atual) => !atual)}>
            {aberto ? labels.fechar : labels.abrir}
          </button>
        )}
      </div>
      {aberto && (
        <div className="mt-5 space-y-4 border-t border-emerald-400/20 pt-4">
          {erro ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-amber-200">
              {erro}
              {erro !== labels.acesso && (
                <button type="button" className={botao} onClick={() => setRevisao((valor) => valor + 1)}>
                  {labels.tentar}
                </button>
              )}
            </div>
          ) : !dados ? (
            <p role="status" className="text-sm">{labels.carregando}</p>
          ) : dados.associations.length === 0 ? (
            <p role="status" className="text-sm">{labels.vazio}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full whitespace-nowrap text-left text-sm" aria-label={labels.titulo}>
                <thead className="text-emerald-200">
                  <tr>{labels.colunas.map((coluna) => <th key={coluna} scope="col" className="p-2">{coluna}</th>)}</tr>
                </thead>
                <tbody>
                  {dados.associations.map((vinculo) => (
                    <tr className="border-t border-emerald-400/15" key={vinculo.id}>
                      {[vinculo.animal ?? "—", vinculo.lote ?? "—", vinculo.origem ?? "—",
                        formatarData(vinculo.data_entrada), formatarData(vinculo.data_saida)].map((valor, index) => (
                        <td key={index} className="p-2">{valor}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!erro && dados && (cursores.length > 1 || dados.proximo_cursor) && (
            <div className="flex items-center gap-3">
              <button type="button" className={botao} disabled={cursores.length === 1} onClick={() => {
                setDados(null);
                setCursores(cursores.slice(0, -1));
              }}>{labels.anterior}</button>
              <span className="text-sm">{labels.pagina} {cursores.length}</span>
              <button type="button" className={botao} disabled={!dados.proximo_cursor} onClick={() => {
                setDados(null);
                setCursores([...cursores, dados.proximo_cursor]);
              }}>{labels.proxima}</button>
            </div>
          )}
          <p className="text-xs text-emerald-100/70">{labels.indicadores}</p>
        </div>
      )}
    </section>
  );
}
