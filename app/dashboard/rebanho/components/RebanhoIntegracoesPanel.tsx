"use client";

import { useEffect, useMemo, useState } from "react";

type AnimalOption = {
  animal_id: string;
  brinco: string;
};

type Integration = {
  id: string;
  nome: string;
  provedor: string;
  status: "active" | "paused" | "revoked";
  field_map: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  last_seen_at: string | null;
};

type Mapping = {
  id: string;
  integration_id: string;
  animal_id: string;
  external_animal_id: string;
  chip_rfid: string | null;
};

type ApiPayload = {
  ok?: boolean;
  error?: string;
  integrations?: Integration[];
  mappings?: Mapping[];
  integration?: Integration;
  device_token?: string;
};

function messageForError(value?: string): string {
  const errors: Record<string, string> = {
    authentication_required: "Entre novamente na sua conta para administrar integrações.",
    subscription_inactive: "A assinatura não está ativa.",
    plan_feature_not_included: "O plano atual não inclui o módulo Rebanho.",
    subscription_status_unavailable: "Não foi possível confirmar os benefícios do plano.",
  };
  return errors[value ?? ""] ?? value ?? "Não foi possível concluir a operação.";
}

function formatDate(value?: string | null): string {
  if (!value) return "Sem comunicação registrada";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Data não reconhecida"
    : date.toLocaleString("pt-BR");
}

export default function RebanhoIntegracoesPanel({
  animals,
  onUpdated,
}: {
  animals: AnimalOption[];
  onUpdated?: () => void;
}) {
  const [integrations, setIntegrations] = useState<Integration[]>([]);
  const [mappings, setMappings] = useState<Mapping[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [schemaUnavailable, setSchemaUnavailable] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [provider, setProvider] = useState("generic");
  const [token, setToken] = useState("");

  const [fieldMapText, setFieldMapText] = useState("{}");
  const [mappingAnimalId, setMappingAnimalId] = useState("");
  const [externalAnimalId, setExternalAnimalId] = useState("");
  const [chipRfid, setChipRfid] = useState("");

  const selected = integrations.find((item) => item.id === selectedId) ?? null;
  const selectedMappings = useMemo(
    () => mappings.filter((item) => item.integration_id === selectedId),
    [mappings, selectedId]
  );

  async function loadIntegrations() {
    setLoading(true);
    setError("");
    setSchemaUnavailable(false);

    try {
      const response = await fetch("/api/rebanho/integracoes", {
        method: "GET",
        cache: "no-store",
        credentials: "include",
      });
      const payload = (await response.json().catch(() => null)) as ApiPayload | null;

      if (!response.ok || !payload?.ok) {
        if (response.status >= 500) setSchemaUnavailable(true);
        throw new Error(messageForError(payload?.error));
      }

      const rows = Array.isArray(payload.integrations) ? payload.integrations : [];
      const linked = Array.isArray(payload.mappings) ? payload.mappings : [];
      setIntegrations(rows);
      setMappings(linked);
      setSelectedId((current) =>
        current && rows.some((item) => item.id === current)
          ? current
          : rows[0]?.id ?? ""
      );
    } catch (cause) {
      setIntegrations([]);
      setMappings([]);
      setError(cause instanceof Error ? cause.message : "Falha ao consultar integrações.");
      setSchemaUnavailable(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadIntegrations();
  }, []);

  useEffect(() => {
    if (selected) {
      setFieldMapText(JSON.stringify(selected.field_map ?? {}, null, 2));
    } else {
      setFieldMapText("{}");
    }
    setMappingAnimalId("");
    setExternalAnimalId("");
    setChipRfid("");
  }, [selectedId, selected?.id]);

  async function createIntegration(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    setToken("");

    try {
      const response = await fetch("/api/rebanho/integracoes", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome: name.trim(),
          provedor: provider.trim() || "generic",
          field_map: {},
        }),
      });
      const payload = (await response.json().catch(() => null)) as ApiPayload | null;

      if (!response.ok || !payload?.ok || !payload.integration?.id || !payload.device_token) {
        throw new Error(messageForError(payload?.error));
      }

      setToken(payload.device_token);
      setName("");
      setNotice("Integração criada. Copie a credencial agora; ela não poderá ser recuperada depois.");
      await loadIntegrations();
      setSelectedId(payload.integration.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível criar a integração.");
    } finally {
      setSaving(false);
    }
  }

  async function updateIntegration(body: Record<string, unknown>, successMessage: string) {
    if (!selectedId) return;
    setSaving(true);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/api/rebanho/integracoes", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ integration_id: selectedId, ...body }),
      });
      const payload = (await response.json().catch(() => null)) as ApiPayload | null;

      if (!response.ok || !payload?.ok) {
        throw new Error(messageForError(payload?.error));
      }

      if (payload.device_token) {
        setToken(payload.device_token);
        setNotice("Credencial rotacionada. A credencial anterior foi invalidada; copie a nova agora.");
      } else {
        setNotice(successMessage);
      }

      await loadIntegrations();
      onUpdated?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível atualizar a integração.");
    } finally {
      setSaving(false);
    }
  }

  async function saveFieldMap() {
    let parsed: unknown;
    try {
      parsed = JSON.parse(fieldMapText);
    } catch {
      setError("O mapeamento precisa ser um JSON válido.");
      return;
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      setError("O mapeamento precisa ser um objeto JSON.");
      return;
    }

    await updateIntegration(
      { field_map: parsed },
      "Mapeamento de campos salvo."
    );
  }

  async function saveAnimalMapping(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedId || !mappingAnimalId || !externalAnimalId.trim()) return;

    await updateIntegration(
      {
        mappings: [
          {
            animal_id: mappingAnimalId,
            external_animal_id: externalAnimalId.trim(),
            chip_rfid: chipRfid.trim() || null,
          },
        ],
      },
      "Animal associado ao identificador externo."
    );

    setMappingAnimalId("");
    setExternalAnimalId("");
    setChipRfid("");
  }

  async function copyToken() {
    try {
      await navigator.clipboard.writeText(token);
      setNotice("Credencial copiada.");
    } catch {
      setError("O navegador bloqueou a cópia automática. Selecione e copie a credencial exibida.");
    }
  }

  const endpoint =
    typeof window === "undefined"
      ? "/api/rebanho/telemetria"
      : `${window.location.origin}/api/rebanho/telemetria`;

  return (
    <section
      aria-labelledby="rebanho-integracoes-title"
      className="rounded-3xl border border-[#34D399]/15 bg-[#0F2A1A]/70 p-6 md:p-8"
    >
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <div className="text-xs font-black tracking-[0.25em] text-[#34D399]">
            CONECTIVIDADE UNIVERSAL
          </div>
          <h3 id="rebanho-integracoes-title" className="mt-2 text-2xl font-black text-white">
            Integrar brincos, coleiras e sensores
          </h3>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#A7F3D0]/65">
            Conector independente de fabricante. Gateways e APIs HTTP/JSON enviam
            dados para um único endereço; o mapeamento traduz o formato externo
            para o padrão da PecuariaTech.
          </p>
        </div>
        <span className="w-fit rounded-full border border-[#34D399]/20 bg-[#34D399]/10 px-3 py-1 text-xs font-bold text-[#A7F3D0]">
          API agnóstica
        </span>
      </div>

      {error ? (
        <p role="alert" className="mt-5 rounded-xl border border-amber-400/20 bg-amber-500/5 p-4 text-sm text-amber-100">
          {error}
          {schemaUnavailable ? " A estrutura de conectores ainda precisa ser aplicada no Supabase antes de ativar esta área." : ""}
        </p>
      ) : null}

      {notice ? (
        <p role="status" className="mt-5 rounded-xl border border-emerald-400/20 bg-emerald-500/5 p-4 text-sm text-emerald-100">
          {notice}
        </p>
      ) : null}

      {token ? (
        <div className="mt-4 rounded-xl border border-amber-400/30 bg-amber-500/5 p-4">
          <div className="text-sm font-bold text-amber-100">Credencial do dispositivo — exibida uma única vez</div>
          <code className="mt-2 block break-all rounded-lg bg-black/30 p-3 text-xs text-white">{token}</code>
          <button
            type="button"
            onClick={copyToken}
            className="mt-3 rounded-lg bg-amber-300 px-4 py-2 text-sm font-bold text-[#0F2A1A]"
          >
            Copiar credencial
          </button>
          <p className="mt-2 text-xs text-amber-100/70">
            Guarde no cofre de credenciais do leitor/gateway. Não envie esta chave em planilhas ou mensagens.
          </p>
        </div>
      ) : null}

      <div className="mt-6 grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#34D399]/10 bg-[#1A3F2A]/45 p-5">
            <h4 className="font-bold text-white">Cadastrar integração</h4>
            <form onSubmit={createIntegration} className="mt-4 space-y-3">
              <label className="block text-xs font-bold text-[#A7F3D0]/65">
                Nome do leitor ou gateway
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  minLength={2}
                  maxLength={100}
                  required
                  placeholder="Ex.: Gateway do curral norte"
                  className="mt-1 w-full rounded-lg border border-[#34D399]/20 bg-[#0F2A1A] px-3 py-2 text-sm text-white"
                />
              </label>
              <label className="block text-xs font-bold text-[#A7F3D0]/65">
                Fabricante / fornecedor (identificação livre)
                <input
                  value={provider}
                  onChange={(event) => setProvider(event.target.value)}
                  maxLength={80}
                  placeholder="generic, fabricante, API própria..."
                  className="mt-1 w-full rounded-lg border border-[#34D399]/20 bg-[#0F2A1A] px-3 py-2 text-sm text-white"
                />
              </label>
              <button
                type="submit"
                disabled={saving || loading}
                className="rounded-lg bg-[#34D399] px-4 py-2 text-sm font-bold text-[#0F2A1A] disabled:opacity-50"
              >
                {saving ? "Salvando..." : "Criar conector"}
              </button>
            </form>
          </div>

          <div className="rounded-2xl border border-[#34D399]/10 bg-[#1A3F2A]/45 p-5">
            <div className="flex items-center justify-between gap-3">
              <h4 className="font-bold text-white">Integrações cadastradas</h4>
              <button type="button" onClick={() => void loadIntegrations()} className="text-xs font-bold text-[#34D399]">
                Atualizar
              </button>
            </div>
            {loading ? (
              <p className="mt-3 text-sm text-[#A7F3D0]/60">Consultando conectores...</p>
            ) : integrations.length === 0 ? (
              <p className="mt-3 text-sm text-[#A7F3D0]/60">
                Nenhum conector cadastrado. A criação ficará disponível após a estrutura aditiva do Supabase ser aplicada.
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {integrations.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`w-full rounded-xl border p-3 text-left ${
                      selectedId === item.id
                        ? "border-[#34D399]/50 bg-[#34D399]/10"
                        : "border-[#34D399]/10 bg-[#0F2A1A]/40"
                    }`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-bold text-white">{item.nome}</span>
                      <span className="text-[10px] uppercase text-[#A7F3D0]/70">{item.status}</span>
                    </span>
                    <span className="mt-1 block text-xs text-[#A7F3D0]/55">
                      {item.provedor} · Último contato: {formatDate(item.last_seen_at)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-5">
          <div className="rounded-2xl border border-[#34D399]/10 bg-[#1A3F2A]/45 p-5">
            <h4 className="font-bold text-white">Entrada universal de eventos</h4>
            <p className="mt-2 text-sm text-[#A7F3D0]/65">
              Configure o equipamento ou gateway para enviar HTTP POST com JSON e
              a credencial exclusiva do conector no cabeçalho Authorization: Bearer.
            </p>
            <code className="mt-3 block break-all rounded-lg bg-black/30 p-3 text-xs text-[#A7F3D0]">
              POST {endpoint}
            </code>
            <div className="mt-3 rounded-lg bg-[#0F2A1A]/70 p-3 text-xs leading-relaxed text-[#A7F3D0]/65">
              Tipos normalizados: RFID, peso, temperatura, GPS e heartbeat. Para
              Bluetooth, LoRaWAN, MQTT ou serial, o equipamento precisa de um
              gateway que converta o protocolo para HTTP/JSON.
            </div>
          </div>

          {selected ? (
            <>
              <div className="rounded-2xl border border-[#34D399]/10 bg-[#1A3F2A]/45 p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="font-bold text-white">{selected.nome}</h4>
                    <p className="mt-1 text-xs text-[#A7F3D0]/55">Fornecedor: {selected.provedor}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void updateIntegration(
                        { status: selected.status === "active" ? "paused" : "active" },
                        selected.status === "active" ? "Conector pausado." : "Conector reativado."
                      )}
                      className="rounded-lg border border-[#34D399]/20 px-3 py-2 text-xs font-bold text-[#A7F3D0]"
                    >
                      {selected.status === "active" ? "Pausar" : "Reativar"}
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void updateIntegration(
                        { rotate_token: true },
                        "Credencial rotacionada."
                      )}
                      className="rounded-lg border border-amber-300/30 px-3 py-2 text-xs font-bold text-amber-100"
                    >
                      Renovar chave
                    </button>
                  </div>
                </div>
                <p className="mt-3 text-xs text-[#A7F3D0]/55">
                  A comunicação registrada em {formatDate(selected.last_seen_at)} comprova contato do conector, não a saúde de cada sensor.
                </p>
              </div>

              <div className="rounded-2xl border border-[#34D399]/10 bg-[#1A3F2A]/45 p-5">
                <h4 className="font-bold text-white">Mapeamento de campos do fornecedor</h4>
                <p className="mt-2 text-xs text-[#A7F3D0]/60">
                  Use caminhos JSON para traduzir payloads diferentes. Deixe {} para formatos padrão.
                </p>
                <textarea
                  value={fieldMapText}
                  onChange={(event) => setFieldMapText(event.target.value)}
                  rows={8}
                  spellCheck={false}
                  className="mt-3 w-full rounded-lg border border-[#34D399]/20 bg-[#0F2A1A] p-3 font-mono text-xs text-[#A7F3D0]"
                />
                <button
                  type="button"
                  onClick={() => void saveFieldMap()}
                  disabled={saving}
                  className="mt-3 rounded-lg bg-[#34D399] px-4 py-2 text-sm font-bold text-[#0F2A1A] disabled:opacity-50"
                >
                  Salvar mapeamento
                </button>
                <details className="mt-3 text-xs text-[#A7F3D0]/55">
                  <summary className="cursor-pointer font-bold">Exemplo de API com campos proprietários</summary>
                  <pre className="mt-2 overflow-x-auto rounded-lg bg-black/30 p-3">{JSON.stringify({
                    records_path: "payload.items",
                    external_animal_id_path: "animal.uid",
                    type_path: "measure.code",
                    numeric_value_path: "measure.reading",
                    unit_path: "measure.uom",
                    timestamp_path: "sentAt",
                    event_id_path: "message",
                    type_aliases: { TMP: "temperatura", WGT: "peso" },
                  }, null, 2)}</pre>
                </details>
              </div>

              <div className="rounded-2xl border border-[#34D399]/10 bg-[#1A3F2A]/45 p-5">
                <h4 className="font-bold text-white">Parear identificador com animal</h4>
                <form onSubmit={saveAnimalMapping} className="mt-4 space-y-3">
                  <label className="block text-xs font-bold text-[#A7F3D0]/65">
                    Animal da fazenda
                    <select
                      value={mappingAnimalId}
                      onChange={(event) => setMappingAnimalId(event.target.value)}
                      required
                      className="mt-1 w-full rounded-lg border border-[#34D399]/20 bg-[#0F2A1A] px-3 py-2 text-sm text-white"
                    >
                      <option value="">Selecione um animal</option>
                      {animals.map((animal) => (
                        <option key={animal.animal_id} value={animal.animal_id}>
                          {animal.brinco}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs font-bold text-[#A7F3D0]/65">
                    Identificador externo enviado pela API/leitor
                    <input
                      value={externalAnimalId}
                      onChange={(event) => setExternalAnimalId(event.target.value)}
                      required
                      maxLength={180}
                      placeholder="EPC, EID, tag_id ou código externo"
                      className="mt-1 w-full rounded-lg border border-[#34D399]/20 bg-[#0F2A1A] px-3 py-2 text-sm text-white"
                    />
                  </label>
                  <label className="block text-xs font-bold text-[#A7F3D0]/65">
                    Código RFID (opcional)
                    <input
                      value={chipRfid}
                      onChange={(event) => setChipRfid(event.target.value)}
                      maxLength={180}
                      placeholder="Código gravado no brinco"
                      className="mt-1 w-full rounded-lg border border-[#34D399]/20 bg-[#0F2A1A] px-3 py-2 text-sm text-white"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={saving || animals.length === 0}
                    className="rounded-lg bg-[#34D399] px-4 py-2 text-sm font-bold text-[#0F2A1A] disabled:opacity-50"
                  >
                    Salvar pareamento
                  </button>
                </form>

                {selectedMappings.length > 0 ? (
                  <div className="mt-4 space-y-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-[#A7F3D0]/50">Pareamentos existentes</div>
                    {selectedMappings.map((mapping) => {
                      const animal = animals.find((item) => item.animal_id === mapping.animal_id);
                      return (
                        <div key={mapping.id} className="rounded-lg bg-[#0F2A1A]/70 p-3 text-xs text-[#A7F3D0]/75">
                          <strong className="text-white">{animal?.brinco ?? "Animal vinculado"}</strong>
                          <span> ← {mapping.external_animal_id}</span>
                          {mapping.chip_rfid ? <span> · RFID {mapping.chip_rfid}</span> : null}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-[#A7F3D0]/55">Nenhum animal pareado com este conector.</p>
                )}
              </div>
            </>
          ) : (
            <div className="rounded-2xl border border-dashed border-[#34D399]/20 bg-[#1A3F2A]/25 p-5 text-sm text-[#A7F3D0]/60">
              Selecione ou crie um conector para configurar os campos e parear os animais.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
