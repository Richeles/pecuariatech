"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";

type AnimalOption = {
  animal_id: string;
  animal_brinco: string;
  raca?: string;
  piquete_atual?: string | null;
  localizacao_atual?: {
    id: string;
    piquete_id: string;
    pastagem_id: string;
    data_entrada: string;
    piquete_nome: string;
    pastagem_nome: string | null;
  } | null;
};

type PiqueteOption = {
  id: string;
  pastagem_id: string | null;
  nome: string;
  area_ha?: number | string | null;
};

type EngordaOption = {
  id: string;
  lote: string | null;
  data_inicio: string | null;
  data_fim: string | null;
};

type Association = {
  id: string;
  engorda_id: string;
  animal_id: string;
  data_entrada: string;
  data_saida: string | null;
  peso_entrada_kg: number | string | null;
  peso_saida_kg: number | string | null;
  observacoes: string | null;
  sistema_manejo?: string | null;
  base_alimentar?: string | null;
  piquete_origem?: { id: string; nome: string; pastagem_id: string } | null;
  pastagem_origem?: { id: string; nome: string } | null;
  ativo: boolean;
  animal: { id: string; brinco: string | null; raca: string | null; sexo: string | null } | null;
  engorda: { id: string; lote: string | null } | null;
};

type ApiResult = {
  ok?: boolean;
  error?: string;
  code?: string;
  integracao_pastagem?: "pendente" | "disponivel";
  rows?: EngordaOption[];
  data?: AnimalOption[];
  associations?: Association[];
};

function localDateToday() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10);
}

function nextDateOnly(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

function formatDate(value: string | null) {
  if (!value) return "—";
  const [year, month, day] = value.slice(0, 10).split("-");
  return year && month && day ? `${day}/${month}/${year}` : value;
}

function formatWeight(value: number | string | null) {
  if (value === null || value === "") return "—";
  const number = Number(value);
  return Number.isFinite(number)
    ? `${number.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} kg`
    : "—";
}

export default function EngordaAnimalAssociationPanel() {
  const [animals, setAnimals] = useState<AnimalOption[]>([]);
  const [lots, setLots] = useState<EngordaOption[]>([]);
  const [associations, setAssociations] = useState<Association[]>([]);
  const [piquetes, setPiquetes] = useState<PiqueteOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [featureUnavailable, setFeatureUnavailable] = useState(false);
  const [integrationPending, setIntegrationPending] = useState(false);

  const [selectedAnimal, setSelectedAnimal] = useState("");
  const [selectedLot, setSelectedLot] = useState("");
  const [entryDate, setEntryDate] = useState(localDateToday);
  const [movementDate, setMovementDate] = useState("");
  const [leavePaddock, setLeavePaddock] = useState(false);
  const [entryWeight, setEntryWeight] = useState("");
  const [note, setNote] = useState("");
  const [sistemaManejo, setSistemaManejo] = useState("a_pasto");
  const [baseAlimentar, setBaseAlimentar] = useState("capim_pastejado");
  const [selectedPiquete, setSelectedPiquete] = useState("");
  const [confirmarPiqueteAtual, setConfirmarPiqueteAtual] = useState(false);

  const [closingId, setClosingId] = useState<string | null>(null);
  const [exitDate, setExitDate] = useState(localDateToday);
  const [exitWeight, setExitWeight] = useState("");
  const [returnPaddock, setReturnPaddock] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [confirmReturn, setConfirmReturn] = useState(false);

  const activeByAnimal = useMemo(() => {
    const map = new Map<string, Association>();
    for (const association of associations) {
      if (association.ativo) map.set(association.animal_id, association);
    }
    return map;
  }, [associations]);

  const availableAnimals = useMemo(
    () => animals.filter((animal) => !activeByAnimal.has(animal.animal_id)),
    [animals, activeByAnimal]
  );
  const selectedAnimalDetails = animals.find((animal) => animal.animal_id === selectedAnimal) ?? null;
  const selectedPiqueteDetails = piquetes.find((piquete) => piquete.id === selectedPiquete) ?? null;
  const currentLocation = selectedAnimalDetails?.localizacao_atual;
  const currentPaddockId = currentLocation?.piquete_id ?? null;
  const canLeavePaddock = Boolean(
    piquetes.length && currentLocation &&
    (sistemaManejo === "semi_confinamento" || sistemaManejo === "confinamento")
  );
  const legacyPaddockName = String(selectedAnimalDetails?.piquete_atual ?? "").trim().toLocaleLowerCase("pt-BR");
  const selectedPaddockName = String(selectedPiqueteDetails?.nome ?? "").trim().toLocaleLowerCase("pt-BR");
  const needsLocationRegistration = sistemaManejo === "a_pasto" && Boolean(selectedPiquete) && currentPaddockId !== selectedPiquete;
  const requiresPaddockConfirmation =
    sistemaManejo === "a_pasto" &&
    Boolean(selectedPiquete) &&
    (currentPaddockId
      ? currentPaddockId !== selectedPiquete
      : Boolean(legacyPaddockName && legacyPaddockName !== selectedPaddockName));

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    setFeatureUnavailable(false);

    try {
      const [lotsResponse, animalsResponse, associationsResponse, paddocksResponse] = await Promise.all([
        fetch("/api/engorda", { cache: "no-store", credentials: "include" }),
        fetch("/api/rebanho", { cache: "no-store", credentials: "include" }),
        fetch("/api/engorda/animais", { cache: "no-store", credentials: "include" }),
        fetch("/api/pastagem/piquetes", { cache: "no-store", credentials: "include" }).catch(() => null),
      ]);

      if (
        lotsResponse.status === 401 || lotsResponse.status === 403 ||
        animalsResponse.status === 401 || animalsResponse.status === 403 ||
        associationsResponse.status === 401 || associationsResponse.status === 403
      ) {
        setFeatureUnavailable(true);
        throw new Error("A associação individual exige os benefícios Rebanho e Engorda no plano contratado.");
      }

      const [lotsPayload, animalsPayload, associationsPayload, paddocksPayload] = await Promise.all([
        lotsResponse.json().catch(() => null) as Promise<ApiResult | null>,
        animalsResponse.json().catch(() => null) as Promise<ApiResult | null>,
        associationsResponse.json().catch(() => null) as Promise<ApiResult | null>,
        paddocksResponse
          ? paddocksResponse.json().catch(() => null) as Promise<{ ok?: boolean; data?: { piquetes?: PiqueteOption[] } } | null>
          : Promise.resolve(null),
      ]);

      if (
        !lotsResponse.ok || !lotsPayload?.ok ||
        !animalsResponse.ok || !animalsPayload?.ok ||
        !associationsResponse.ok || !associationsPayload?.ok
      ) {
        throw new Error("Não foi possível carregar animais, lotes e associações.");
      }

      setIntegrationPending(associationsPayload.integracao_pastagem === "pendente");
      setLots(Array.isArray(lotsPayload.rows) ? lotsPayload.rows : []);
      setAnimals(Array.isArray(animalsPayload.data) ? animalsPayload.data : []);
      setAssociations(
        Array.isArray(associationsPayload.associations)
          ? associationsPayload.associations
          : []
      );
      setPiquetes(
        paddocksResponse?.ok && paddocksPayload?.ok && Array.isArray(paddocksPayload.data?.piquetes)
          ? paddocksPayload.data.piquetes.filter((piquete) => Boolean(piquete.pastagem_id))
          : []
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao carregar associações.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function createAssociation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (integrationPending || saving) return;

    setSaving(true);
    setError("");
    setNotice("");

    try {
      if (sistemaManejo === "a_pasto") {
        if (!selectedPiquete) {
          throw new Error("Selecione o piquete atual do animal para registrar a Engorda a pasto.");
        }
        if (needsLocationRegistration && (!movementDate || movementDate > entryDate)) {
          throw new Error("A movimentação não pode ocorrer depois do início da Engorda. Informe a data real da movimentação.");
        }
        if (requiresPaddockConfirmation && !confirmarPiqueteAtual) {
          throw new Error("Confirme que o animal está fisicamente no piquete selecionado.");
        }
      }

      const response = await fetch("/api/engorda/animais", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          animal_id: selectedAnimal,
          engorda_id: selectedLot,
          data_entrada: entryDate,
          peso_entrada_kg: entryWeight === "" ? null : Number(entryWeight),
          observacoes: note.trim() || null,
          sistema_manejo: sistemaManejo,
          base_alimentar: baseAlimentar,
          ...(sistemaManejo === "a_pasto" ? {
            piquete_id: selectedPiquete,
            ...(needsLocationRegistration ? {
              data_movimentacao: movementDate,
              confirmar_piquete_atual: confirmarPiqueteAtual,
            } : {}),
          } : {}),
          ...(canLeavePaddock && leavePaddock ? {
            piquete_id: currentPaddockId,
            data_movimentacao: movementDate,
            confirmar_piquete_atual: true,
            encerrar_piquete: true,
          } : {}),
        }),
      });
      const payload = await response.json().catch(() => null) as ApiResult | null;

      if (!response.ok || !payload?.ok) {
        if (payload?.code === "pasture_integration_pending") setIntegrationPending(true);
        throw new Error(payload?.error ?? "Não foi possível associar o animal.");
      }

      setNotice(
        sistemaManejo === "a_pasto"
          ? "Engorda iniciada a pasto. O vínculo ativo com a pastagem foi preservado."
          : canLeavePaddock && leavePaddock
            ? "Engorda iniciada e saída do piquete registrada."
            : "Animal associado ao lote de Engorda."
      );
      setSelectedAnimal("");
      setSelectedPiquete("");
      setConfirmarPiqueteAtual(false);
      setLeavePaddock(false);
      setMovementDate("");
      setEntryWeight("");
      setNote("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao criar associação.");
    } finally {
      setSaving(false);
    }
  }

  async function closeAssociation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!closingId || integrationPending || saving) return;

    setSaving(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/api/engorda/animais", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          association_id: closingId,
          data_saida: exitDate,
          peso_saida_kg: exitWeight === "" ? null : Number(exitWeight),
          ...(returnPaddock ? {
            piquete_id: returnPaddock,
            data_movimentacao: returnDate,
            confirmar_piquete_atual: confirmReturn,
          } : {}),
        }),
      });
      const payload = await response.json().catch(() => null) as ApiResult | null;

      if (!response.ok || !payload?.ok) {
        if (payload?.code === "pasture_integration_pending") setIntegrationPending(true);
        throw new Error(payload?.error ?? "Não foi possível encerrar a associação.");
      }

      setNotice(returnPaddock
        ? "Etapa encerrada e retorno à pastagem registrado."
        : "Etapa encerrada. O vínculo histórico permanece registrado.");
      setClosingId(null);
      setExitWeight("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao encerrar associação.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-3xl border border-[#34D399]/15 bg-[#143522]/75 p-5 md:p-7">
      <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
        <div>
          <div className="text-[11px] font-black tracking-[0.24em] text-[#83C783]">
            RASTREABILIDADE PRODUTIVA INDIVIDUAL
          </div>
          <h2 className="mt-2 text-xl font-black text-white md:text-2xl">
            Rebanho conectado à Engorda
          </h2>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#A7F3D0]/65">
            Associe cada animal ao registro de Engorda pelo identificador interno.
            O mesmo animal pode passar por diferentes etapas ao longo da vida,
            sem perder o histórico das associações anteriores.
          </p>
        </div>
        <span className="w-fit rounded-full border border-[#34D399]/20 bg-[#34D399]/10 px-3 py-1.5 text-xs font-bold text-[#A7F3D0]">
          animal_id ↔ engorda_id
        </span>
      </div>

      {error ? (
        <p role="alert" className="mt-5 rounded-xl border border-amber-300/25 bg-amber-400/5 p-3 text-sm text-amber-100">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="mt-5 rounded-xl border border-emerald-300/20 bg-emerald-400/5 p-3 text-sm text-emerald-100">
          {notice}
        </p>
      ) : null}

      {loading ? (
        <p className="mt-5 animate-pulse text-sm text-[#A7F3D0]/60">Consultando animais, lotes e histórico...</p>
      ) : featureUnavailable ? null : (
        <div className="mt-6 grid gap-5 xl:grid-cols-[0.85fr_1.15fr]">
          {integrationPending ? (
            <p role="status" className="rounded-xl border border-amber-300/25 bg-amber-400/5 p-3 text-sm text-amber-100 xl:col-span-2">
              O histórico está disponível para consulta. Para registrar ou encerrar associações, este ambiente precisa da atualização da integração Pastagem e Engorda.
            </p>
          ) : null}
          <div className="rounded-2xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-5">
            <h3 className="font-bold text-white">Associar animal a um lote</h3>
            <form onSubmit={createAssociation} className="mt-4 space-y-3">
              <label className="block text-xs font-bold text-[#A7F3D0]/70">
                Lote de Engorda
                <select
                  value={selectedLot}
                  onChange={(event) => setSelectedLot(event.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-[#34D399]/20 bg-[#0B2417] px-3 py-2.5 text-sm text-white"
                >
                  <option value="">Selecione um lote</option>
                  {lots.map((lot) => (
                    <option key={lot.id} value={lot.id}>
                      {lot.lote || "Lote sem identificação"}
                      {lot.data_inicio ? ` · início ${formatDate(lot.data_inicio)}` : ""}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-bold text-[#A7F3D0]/70">
                Animal do Rebanho
                <select
                  value={selectedAnimal}
                  onChange={(event) => {
                    const animalId = event.target.value;
                    setSelectedAnimal(animalId);
                    const animal = animals.find((item) => item.animal_id === animalId);
                    setSelectedPiquete(animal?.localizacao_atual?.piquete_id ?? "");
                    setConfirmarPiqueteAtual(false);
                    setLeavePaddock(false);
                    setMovementDate("");
                  }}
                  required
                  className="mt-1 w-full rounded-lg border border-[#34D399]/20 bg-[#0B2417] px-3 py-2.5 text-sm text-white"
                >
                  <option value="">Selecione um animal</option>
                  {availableAnimals.map((animal) => (
                    <option key={animal.animal_id} value={animal.animal_id}>
                      {animal.animal_brinco}
                      {animal.raca ? ` · ${animal.raca}` : ""}
                    </option>
                  ))}
                </select>
              </label>

              {selectedAnimalDetails ? (
                <p className="text-[11px] text-[#A7F3D0]/55">
                  Localização relacional atual: {selectedAnimalDetails.localizacao_atual
                    ? `${selectedAnimalDetails.localizacao_atual.piquete_nome} · ${selectedAnimalDetails.localizacao_atual.pastagem_nome ?? "Pastagem"}`
                    : selectedAnimalDetails.piquete_atual
                      ? `registro legado textual: ${selectedAnimalDetails.piquete_atual}`
                      : "ainda não registrada por UUID"}
                </p>
              ) : null}

              <label className="block text-xs font-bold text-[#A7F3D0]/70">
                Sistema de manejo da Engorda
                <select
                  value={sistemaManejo}
                  onChange={(event) => {
                    setSistemaManejo(event.target.value);
                    setConfirmarPiqueteAtual(false);
                    setLeavePaddock(false);
                    setMovementDate("");
                  }}
                  className="mt-1 w-full rounded-lg border border-[#34D399]/20 bg-[#0B2417] px-3 py-2.5 text-sm text-white"
                >
                  <option value="a_pasto">A pasto — permanece na pastagem</option>
                  <option value="semi_confinamento">Semiconfinamento</option>
                  <option value="confinamento">Confinamento</option>
                </select>
              </label>

              <label className="block text-xs font-bold text-[#A7F3D0]/70">
                Base alimentar
                <select
                  value={baseAlimentar}
                  onChange={(event) => setBaseAlimentar(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#34D399]/20 bg-[#0B2417] px-3 py-2.5 text-sm text-white"
                >
                  <option value="capim_pastejado">Capim pastejado</option>
                  <option value="capim_cortado">Capim cortado</option>
                  <option value="feno">Feno</option>
                  <option value="silagem">Silagem</option>
                  <option value="suplementacao">Suplementação</option>
                  <option value="mista">Alimentação mista</option>
                </select>
              </label>

              {sistemaManejo === "a_pasto" ? (
                <>
                  <label className="block text-xs font-bold text-[#A7F3D0]/70">
                    Pastagem / piquete atual
                    <select
                      value={selectedPiquete}
                      onChange={(event) => {
                        setSelectedPiquete(event.target.value);
                        setConfirmarPiqueteAtual(false);
                        setMovementDate("");
                      }}
                      required
                      className="mt-1 w-full rounded-lg border border-[#34D399]/20 bg-[#0B2417] px-3 py-2.5 text-sm text-white"
                    >
                      <option value="">Selecione o piquete onde o animal permanece</option>
                      {piquetes.map((piquete) => (
                        <option key={piquete.id} value={piquete.id}>
                          {piquete.nome}
                        </option>
                      ))}
                    </select>
                  </label>
                  {!piquetes.length ? (
                    <p className="text-xs text-amber-200/75">
                      Não há piquetes vinculados a uma pastagem disponíveis. Verifique o benefício Pastagem e os vínculos da fazenda.
                    </p>
                  ) : null}
                  {requiresPaddockConfirmation ? (
                    <label className="flex items-start gap-2 text-xs text-amber-100/85">
                      <input
                        type="checkbox"
                        checked={confirmarPiqueteAtual}
                        onChange={(event) => setConfirmarPiqueteAtual(event.target.checked)}
                        className="mt-0.5"
                      />
                      Confirmo a localização física selecionada. A data efetiva será registrada no histórico, sem presumir movimentação anterior.
                    </label>
                  ) : null}
                  {needsLocationRegistration ? (
                    <label className="block text-xs font-bold text-[#A7F3D0]/70">
                      Data efetiva da localização/movimentação
                      <input type="date" value={movementDate} max={entryDate}
                        onChange={(event) => setMovementDate(event.target.value)} required
                        className="mt-1 w-full rounded-lg border border-[#34D399]/20 bg-[#0B2417] px-3 py-2.5 text-sm text-white" />
                    </label>
                  ) : null}
                  <p className="text-[11px] text-[#A7F3D0]/50">
                    A Engorda a pasto não exige cocho nem encerra a localização na pastagem. A base alimentar pode ser capim, feno ou outra combinação registrada.
                  </p>
                </>
              ) : null}

              {canLeavePaddock ? (
                <label className="flex items-start gap-2 text-xs text-amber-100">
                  <input
                    type="checkbox"
                    checked={leavePaddock}
                    onChange={(event) => {
                      setLeavePaddock(event.target.checked);
                      setMovementDate("");
                    }}
                  />
                  Confirmo a saída física do piquete {currentLocation?.piquete_nome}.
                </label>
              ) : null}
              {canLeavePaddock && leavePaddock && currentLocation ? (
                <label className="block text-xs font-bold text-[#A7F3D0]/70">
                  Data efetiva da saída do piquete
                  <input
                    type="date"
                    value={movementDate}
                    min={nextDateOnly(currentLocation.data_entrada)}
                    max={entryDate}
                    onChange={(event) => setMovementDate(event.target.value)}
                    required
                    className="mt-1 w-full rounded-lg border border-[#34D399]/20 bg-[#0B2417] px-3 py-2.5 text-sm text-white"
                  />
                </label>
              ) : null}

              <label className="block text-xs font-bold text-[#A7F3D0]/70">
                Data de entrada na etapa
                <input
                  type="date"
                  value={entryDate}
                  onChange={(event) => setEntryDate(event.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-[#34D399]/20 bg-[#0B2417] px-3 py-2.5 text-sm text-white"
                />
              </label>

              <label className="block text-xs font-bold text-[#A7F3D0]/70">
                Peso individual de entrada (kg) — opcional
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={entryWeight}
                  onChange={(event) => setEntryWeight(event.target.value)}
                  placeholder="Informe somente se houver pesagem"
                  className="mt-1 w-full rounded-lg border border-[#34D399]/20 bg-[#0B2417] px-3 py-2.5 text-sm text-white"
                />
              </label>

              <label className="block text-xs font-bold text-[#A7F3D0]/70">
                Referência / observação — opcional
                <input
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  maxLength={1000}
                  placeholder="Manejo, origem da entrada ou documento"
                  className="mt-1 w-full rounded-lg border border-[#34D399]/20 bg-[#0B2417] px-3 py-2.5 text-sm text-white"
                />
              </label>

              <button
                type="submit"
                disabled={integrationPending || saving || !lots.length || !availableAnimals.length}
                className="rounded-lg bg-[#34D399] px-4 py-2.5 text-sm font-bold text-[#0F2A1A] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? "Salvando..." : "Registrar associação"}
              </button>
              {!availableAnimals.length ? (
                <p className="text-xs text-[#A7F3D0]/50">
                  Todos os animais já possuem uma etapa de Engorda ativa ou não há animais cadastrados.
                </p>
              ) : null}
            </form>
          </div>

          <div className="rounded-2xl border border-[#34D399]/10 bg-[#0F2A1A]/50 p-5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-bold text-white">Histórico de associações</h3>
              <button
                type="button"
                onClick={() => void load()}
                className="text-xs font-bold text-[#83C783] hover:text-white"
              >
                Atualizar
              </button>
            </div>

            {associations.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-[#34D399]/20 p-5 text-sm text-[#A7F3D0]/60">
                Nenhum animal associado ainda. Os lotes e animais existentes foram preservados sem vínculo presumido.
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {associations.map((association) => (
                  <div key={association.id} className="rounded-xl border border-[#34D399]/10 bg-[#173B28]/70 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="font-bold text-white">
                          {association.animal?.brinco ?? "Animal"}
                        </div>
                        <div className="mt-1 text-xs text-[#A7F3D0]/65">
                          Lote: {association.engorda?.lote ?? "Sem identificação"}
                        </div>
                        <div className="mt-1 text-[11px] text-[#A7F3D0]/55">
                          Manejo: {association.sistema_manejo ?? "não informado"} · Base: {association.base_alimentar ?? "não informada"}
                        </div>
                        {association.piquete_origem || association.pastagem_origem ? (
                          <div className="mt-1 text-[11px] text-[#A7F3D0]/55">
                            Origem: {association.piquete_origem?.nome ?? "Piquete"} · {association.pastagem_origem?.nome ?? "Pastagem"}
                          </div>
                        ) : null}
                      </div>
                      <span className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase ${
                        association.ativo
                          ? "border border-emerald-300/20 bg-emerald-400/10 text-emerald-200"
                          : "border border-slate-300/20 bg-slate-400/10 text-slate-200"
                      }`}>
                        {association.ativo ? "Etapa ativa" : "Etapa encerrada"}
                      </span>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <div className="text-[#A7F3D0]/45">Entrada</div>
                        <div className="mt-1 text-[#D1FAE5]">{formatDate(association.data_entrada)}</div>
                        <div className="mt-1 text-[#A7F3D0]/70">{formatWeight(association.peso_entrada_kg)}</div>
                      </div>
                      <div>
                        <div className="text-[#A7F3D0]/45">Saída</div>
                        <div className="mt-1 text-[#D1FAE5]">{formatDate(association.data_saida)}</div>
                        <div className="mt-1 text-[#A7F3D0]/70">{formatWeight(association.peso_saida_kg)}</div>
                      </div>
                    </div>

                    {association.observacoes ? (
                      <p className="mt-3 text-xs text-[#A7F3D0]/55">{association.observacoes}</p>
                    ) : null}

                    {association.ativo && !integrationPending ? (
                      <div className="mt-3 border-t border-[#34D399]/10 pt-3">
                        {closingId === association.id ? (
                          <form onSubmit={closeAssociation} className="grid gap-2 sm:grid-cols-3">
                            <label className="text-[11px] font-semibold text-[#A7F3D0]/65">
                              Data de saída
                              <input
                                type="date"
                                value={exitDate}
                                min={nextDateOnly(association.data_entrada)}
                                onChange={(event) => setExitDate(event.target.value)}
                                required
                                className="mt-1 w-full rounded-lg border border-[#34D399]/20 bg-[#0B2417] px-2 py-2 text-xs text-white"
                              />
                            </label>
                            <label className="text-[11px] font-semibold text-[#A7F3D0]/65">
                              Peso de saída (kg)
                              <input
                                type="number"
                                min="0.01"
                                step="0.01"
                                value={exitWeight}
                                onChange={(event) => setExitWeight(event.target.value)}
                                placeholder="Opcional"
                                className="mt-1 w-full rounded-lg border border-[#34D399]/20 bg-[#0B2417] px-2 py-2 text-xs text-white"
                              />
                            </label>
                            {piquetes.length ? (
                              <label className="text-[11px] font-semibold text-[#A7F3D0]/65 sm:col-span-3">
                                Piquete de retorno à pastagem (opcional)
                                <select
                                  value={returnPaddock}
                                  onChange={(event) => {
                                    setReturnPaddock(event.target.value);
                                    setReturnDate("");
                                    setConfirmReturn(false);
                                  }}
                                  className="mt-1 w-full rounded-lg border border-[#34D399]/20 bg-[#0B2417] px-2 py-2 text-xs text-white"
                                >
                                  <option value="">Encerrar somente a etapa de Engorda</option>
                                  {piquetes.map((piquete) => (
                                    <option key={piquete.id} value={piquete.id}>{piquete.nome}</option>
                                  ))}
                                </select>
                              </label>
                            ) : null}
                            {returnPaddock ? (
                              <>
                                <label className="text-[11px] font-semibold text-[#A7F3D0]/65">
                                  Data efetiva do retorno
                                  <input
                                    type="date"
                                    value={returnDate}
                                    min={exitDate}
                                    max={localDateToday()}
                                    onChange={(event) => setReturnDate(event.target.value)}
                                    required
                                    className="mt-1 w-full rounded-lg border border-[#34D399]/20 bg-[#0B2417] px-2 py-2 text-xs text-white"
                                  />
                                </label>
                                <label className="flex items-center gap-2 text-[11px] text-[#A7F3D0]/65 sm:col-span-2">
                                  <input
                                    type="checkbox"
                                    checked={confirmReturn}
                                    onChange={(event) => setConfirmReturn(event.target.checked)}
                                    required
                                  />
                                  Confirmo a entrada física no piquete selecionado.
                                </label>
                              </>
                            ) : null}
                            <div className="flex items-end gap-2 sm:col-span-3">
                              <button
                                type="submit"
                                disabled={saving}
                                className="rounded-lg bg-[#34D399] px-3 py-2 text-xs font-bold text-[#0F2A1A] disabled:opacity-50"
                              >
                                Confirmar saída
                              </button>
                              <button
                                type="button"
                                onClick={() => setClosingId(null)}
                                className="rounded-lg border border-[#34D399]/20 px-3 py-2 text-xs text-[#A7F3D0]"
                              >
                                Cancelar
                              </button>
                            </div>
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              const today = localDateToday();
                              const earliestExit = nextDateOnly(association.data_entrada);
                              setExitDate(today > earliestExit ? today : earliestExit);
                              setExitWeight("");
                              setReturnPaddock("");
                              setReturnDate("");
                              setConfirmReturn(false);
                              setClosingId(association.id);
                            }}
                            className="rounded-lg border border-[#34D399]/20 px-3 py-2 text-xs font-bold text-[#A7F3D0] hover:bg-[#34D399]/10"
                          >
                            Encerrar etapa
                          </button>
                        )}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <p className="mt-5 text-[11px] leading-relaxed text-[#A7F3D0]/45">
        O encerramento preserva o histórico. A data de saída é o limite exclusivo
        do período: uma nova etapa pode começar nessa mesma data. O GMD individual
        não é calculado nesta entrega; dependerá de pesagens válidas do mesmo animal.
      </p>
    </section>
  );
}
