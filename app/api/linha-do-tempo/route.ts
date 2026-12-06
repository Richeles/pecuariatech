import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireNonRtvOperationalAccess } from "@/app/api/_lib/requireNonRtvOperationalAccess";
import { requireBenefitSSR } from "@/app/lib/getStatusPlanoSSR";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

const HEADERS = { "Cache-Control": "private, no-store, no-cache, must-revalidate" };

type ModuleKey = "financeiro" | "rebanho" | "pastagem" | "engorda";
type TimelineEvent = {
  id: string;
  occurredAt: string;
  module: ModuleKey | "icbc";
  kind: string;
  title: string;
  description: string;
  amount: number | null;
  records: number;
  scope: "tenant" | "platform";
  nature: "operational" | "demonstration";
};

function fail(error: string, status: number) {
  return NextResponse.json({ ok: false, error }, { status, headers: HEADERS });
}

function adminDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function allPages<T>(build: (from: number, to: number) => any) {
  const rows: T[] = [];
  const size = 500;
  for (let from = 0; ; from += size) {
    const { data, error } = await build(from, from + size - 1);
    if (error) return { rows, error };
    const batch = Array.isArray(data) ? data as T[] : [];
    rows.push(...batch);
    if (batch.length < size) break;
  }
  return { rows, error: null };
}

function iso(value: unknown): string | null {
  if (!value) return null;
  const parsed = new Date(String(value));
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
}

function amount(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toCents(value: unknown): bigint | null {
  if (value === null || value === undefined || value === "") return null;
  let raw = String(value).trim().replace(/R\$/gi, "").replace(/\s/g, "");
  if (raw.includes(",") && raw.includes(".")) {
    raw = raw.lastIndexOf(",") > raw.lastIndexOf(".")
      ? raw.replace(/\./g, "").replace(",", ".")
      : raw.replace(/,/g, "");
  } else if (raw.includes(",")) raw = raw.replace(",", ".");
  const match = raw.match(/^([+-]?)(\d+)(?:\.(\d+))?$/);
  if (!match) return null;
  const fraction = (match[3] || "").padEnd(3, "0");
  let cents = BigInt(match[2]) * 100n + BigInt(fraction.slice(0, 2) || "0");
  if (fraction.charAt(2) >= "5") cents += 1n;
  return match[1] === "-" ? -cents : cents;
}

function fromCents(value: bigint) { return Number(value) / 100; }

function pushEvent(
  events: TimelineEvent[],
  item: Omit<TimelineEvent, "nature"> & { nature?: TimelineEvent["nature"] }
) {
  if (!iso(item.occurredAt)) return;
  events.push({ ...item, nature: item.nature ?? "operational" });
}

function pushCreated(
  events: TimelineEvent[],
  item: {
    id: string; at: unknown; module: ModuleKey | "icbc"; kind: string;
    title: string; description: string; scope: "tenant" | "platform";
    nature?: TimelineEvent["nature"];
  }
) {
  const occurredAt = iso(item.at);
  if (!occurredAt) return;
  pushEvent(events, {
    id: item.id, occurredAt, module: item.module, kind: item.kind,
    title: item.title, description: item.description,
    amount: null, records: 1, scope: item.scope, nature: item.nature,
  });
}

function groupRecords(
  events: TimelineEvent[],
  rows: any[],
  module: ModuleKey,
  kind: string,
  title: string
) {
  const grouped = new Map<string, { count: number; tenants: Set<string> }>();
  for (const row of rows) {
    const date = iso(row.criado_em);
    if (!date) continue;
    const day = date.slice(0, 10);
    const item = grouped.get(day) ?? { count: 0, tenants: new Set<string>() };
    item.count += 1;
    if (row.user_id) item.tenants.add(String(row.user_id));
    grouped.set(day, item);
  }
  for (const [day, item] of grouped) {
    pushEvent(events, {
      id: `${module}:platform:${day}`,
      occurredAt: new Date(`${day}T12:00:00-04:00`).toISOString(),
      module, kind,
      title: `${item.count} ${title} registrados`,
      description: `${item.count} registro(s) em ${item.tenants.size} conta(s). Visão agregada sem identificadores de produtores.`,
      amount: null, records: item.count, scope: "platform",
    });
  }
}

function addSource(
  sources: Record<string, any>,
  name: string,
  count: number,
  note: string
) {
  sources[name] = {
    status: count > 0 ? "available" : "empty",
    records: count,
    note,
  };
}

export async function GET(request: NextRequest) {
  try {
    const access = await requireNonRtvOperationalAccess();
    if (access.allowed === false) return fail(access.reason, access.status);

    const isAdmin = access.actor === "admin_master";
    const scope: "tenant" | "platform" = isAdmin ? "platform" : "tenant";
    const userId = access.userId;
    const db = adminDb();
    if (!db) return fail("supabase_server_config_missing", 503);

    const gates: Record<ModuleKey, boolean> = {
      financeiro: isAdmin,
      rebanho: isAdmin,
      pastagem: isAdmin,
      engorda: isAdmin,
    };

    if (!isAdmin) {
      const checks = await Promise.all([
        requireBenefitSSR("financeiro", request),
        requireBenefitSSR("rebanho", request),
        requireBenefitSSR("pastagem", request),
        requireBenefitSSR("engorda_base", request),
      ]);
      const keys: ModuleKey[] = ["financeiro", "rebanho", "pastagem", "engorda"];
      checks.forEach((check, index) => {
        if (check.allowed === false && check.httpStatus === 503) {
          throw new Error("subscription_status_unavailable");
        }
        gates[keys[index]] = check.allowed;
      });
    }

    const events: TimelineEvent[] = [];
    const sources: Record<string, any> = {};
    const rows: Record<ModuleKey, any[]> = {
      financeiro: [], rebanho: [], pastagem: [], engorda: [],
    };

    // Financeiro: usa a mesma view unificada consumida pelo módulo financeiro.
    if (gates.financeiro) {
      const result = await allPages<any>((from, to) => {
        let query = db.from("financeiro_movimentos_unificados_view")
          .select("id,user_id,data,tipo,valor,categoria,descricao,criado_em,origem")
          .order("criado_em", { ascending: false })
          .range(from, to);
        if (!isAdmin) query = query.eq("user_id", userId);
        return query;
      });
      if (result.error) {
        sources.financeiro = { status: "unavailable", records: null, note: "Falha ao consultar a view financeira." };
      } else {
        rows.financeiro = result.rows;
        addSource(sources, "financeiro", result.rows.length, "View financeira unificada, somente leitura.");

        if (isAdmin) {
          const grouped = new Map<string, { count: number; receipts: bigint; expenses: bigint; users: Set<string> }>();
          for (const row of result.rows) {
            const timestamp = iso(row.criado_em) ?? iso(row.data);
            if (!timestamp) continue;
            const day = timestamp.slice(0, 10);
            const group = grouped.get(day) ?? { count: 0, receipts: 0n, expenses: 0n, users: new Set<string>() };
            group.count++;
            if (row.user_id) group.users.add(String(row.user_id));
            const value = toCents(row.valor);
            if (value !== null && String(row.tipo).toLowerCase() === "receita") group.receipts += value;
            if (value !== null && String(row.tipo).toLowerCase() === "despesa") group.expenses += value;
            grouped.set(day, group);
          }
          for (const [day, group] of grouped) {
            pushEvent(events, {
              id: `financeiro:platform:${day}`,
              occurredAt: new Date(`${day}T12:00:00-04:00`).toISOString(),
              module: "financeiro",
              kind: "financial_batch",
              title: `${group.count} movimentação(ões) financeiras`,
              description: `${group.users.size} conta(s); receitas ${fromCents(group.receipts).toFixed(2)} e despesas ${fromCents(group.expenses).toFixed(2)}. Valores agregados da plataforma.`,
              amount: fromCents(group.receipts - group.expenses),
              records: group.count,
              scope,
            });
          }
        } else {
          for (const row of result.rows) {
            const occurredAt = iso(row.criado_em) ?? iso(row.data);
            if (!occurredAt) continue;
            const type = String(row.tipo ?? "").toLowerCase();
            const title = type === "receita" ? "Receita registrada" :
              type === "despesa" ? "Despesa registrada" : "Movimentação financeira";
            pushEvent(events, {
              id: `financeiro:${row.id}`, occurredAt, module: "financeiro",
              kind: type, title,
              description: [
                row.categoria ? `Categoria: ${row.categoria}` : null,
                row.descricao || null,
                row.data ? `Data do lançamento: ${String(row.data).slice(0, 10)}` : null,
                row.origem ? `Origem: ${row.origem}` : null,
              ].filter(Boolean).join(" • "),
              amount: amount(row.valor), records: 1, scope,
            });
          }
        }
      }
    } else {
      sources.financeiro = { status: "locked", records: null, note: "Benefício Financeiro não incluído no plano." };
    }

    // Rebanho: cadastros e movimentos só quando o animal pertence à conta.
    let animalIds: string[] = [];
    const animalNames = new Map<string, string>();
    if (gates.rebanho) {
      let query = db.from("animais")
        .select("id,user_id,brinco,lote,raca,criado_em,data_vacina")
        .order("criado_em", { ascending: false })
        .limit(5000);
      if (!isAdmin) query = query.eq("user_id", userId);
      const { data, error } = await query;
      if (error) {
        sources.rebanho = { status: "unavailable", records: null, note: "Falha na consulta de animais." };
      } else {
        rows.rebanho = Array.isArray(data) ? data : [];
        animalIds = rows.rebanho.map(row => String(row.id)).filter(Boolean);
        for (const row of rows.rebanho) animalNames.set(String(row.id), row.brinco ? `Brinco ${row.brinco}` : "Animal");
        addSource(sources, "rebanho", rows.rebanho.length, "Cadastros vinculados à identidade do produtor.");

        if (isAdmin) {
          groupRecords(events, rows.rebanho, "rebanho", "animal_created", "cadastro(s) de animal");
        } else {
          for (const row of rows.rebanho) {
            pushCreated(events, {
              id: `animal:${row.id}`, at: row.criado_em, module: "rebanho",
              kind: "animal_created", title: "Animal cadastrado",
              description: [
                row.brinco ? `Brinco ${row.brinco}` : null,
                row.raca || null, row.lote ? `Lote ${row.lote}` : null,
              ].filter(Boolean).join(" • "),
              scope,
            });
            pushCreated(events, {
              id: `animal-vaccine:${row.id}`, at: row.data_vacina, module: "rebanho",
              kind: "sanitary_date", title: "Data de vacinação informada",
              description: animalNames.get(String(row.id)) ?? "Animal",
              scope,
            });
          }
        }
      }
    } else {
      sources.rebanho = { status: "locked", records: null, note: "Benefício Rebanho não incluído no plano." };
    }

    if (gates.rebanho && animalIds.length) {
      const movementResult = await allPages<any>((from, to) =>
        db.from("animal_movimentacoes")
          .select("id,animal_id,tipo,local,data_entrada,data_saida,criado_em,observacao")
          .in("animal_id", animalIds)
          .order("criado_em", { ascending: false })
          .range(from, to)
      );
      if (movementResult.error) {
        sources.movimentacao_rebanho = { status: "unavailable", records: null, note: "Falha ao consultar movimentos vinculados." };
      } else {
        addSource(sources, "movimentacao_rebanho", movementResult.rows.length, "Somente movimentos vinculados aos animais da conta.");
        for (const row of movementResult.rows) {
          pushCreated(events, {
            id: `animal-movement:${row.id}`,
            at: row.criado_em ?? row.data_saida ?? row.data_entrada,
            module: "rebanho",
            kind: "animal_movement",
            title: "Movimentação de animal",
            description: [
              animalNames.get(String(row.animal_id)) ?? "Animal",
              row.tipo || null, row.local ? `Local: ${row.local}` : null,
              row.observacao || null,
            ].filter(Boolean).join(" • "),
            scope,
          });
        }
      }
    } else if (gates.rebanho) {
      sources.movimentacao_rebanho = { status: "empty", records: 0, note: "Sem animais vinculados para associar movimentações." };
    }

    // Pastagem e Piquetes: propriedade do piquete é inferida apenas pela pastagem do mesmo produtor.
    let pastureIds: string[] = [];
    if (gates.pastagem) {
      let query = db.from("pastagem")
        .select("id,user_id,nome,criado_em,data_plantio,data_ultima_adubacao")
        .order("criado_em", { ascending: false })
        .limit(5000);
      if (!isAdmin) query = query.eq("user_id", userId);
      const { data, error } = await query;
      if (error) {
        sources.pastagem = { status: "unavailable", records: null, note: "Falha na consulta de pastagens." };
      } else {
        rows.pastagem = Array.isArray(data) ? data : [];
        pastureIds = rows.pastagem.map(row => String(row.id)).filter(Boolean);
        addSource(sources, "pastagem", rows.pastagem.length, "Cadastros vinculados ao titular.");
        if (isAdmin) {
          groupRecords(events, rows.pastagem, "pastagem", "pasture_created", "cadastro(s) de pastagem");
        } else {
          for (const row of rows.pastagem) {
            pushCreated(events, {
              id: `pasture:${row.id}`, at: row.criado_em, module: "pastagem",
              kind: "pasture_created", title: "Pastagem cadastrada",
              description: row.nome || "Novo cadastro de pastagem", scope,
            });
            pushCreated(events, {
              id: `pasture-planting:${row.id}`, at: row.data_plantio, module: "pastagem",
              kind: "planting_date", title: "Plantio informado",
              description: row.nome || "Pastagem", scope,
            });
            pushCreated(events, {
              id: `pasture-fertilization:${row.id}`, at: row.data_ultima_adubacao, module: "pastagem",
              kind: "fertilization_date", title: "Última adubação informada",
              description: row.nome || "Pastagem", scope,
            });
          }
        }
      }

      if (pastureIds.length) {
        const paddocks = await allPages<any>((from, to) =>
          db.from("piquetes")
            .select("id,pastagem_id,nome,numero,status,criado_em,atualizado_em")
            .in("pastagem_id", pastureIds)
            .order("atualizado_em", { ascending: false })
            .range(from, to)
        );
        if (paddocks.error) {
          sources.piquetes = { status: "unavailable", records: null, note: "Falha na consulta de piquetes relacionados às pastagens." };
        } else {
          addSource(sources, "piquetes", paddocks.rows.length, "Vínculo feito por pastagem_id pertencente ao produtor.");
          const parent = new Map(rows.pastagem.map(row => [String(row.id), row]));
          if (isAdmin) {
            groupRecords(events, paddocks.rows.map(row => ({
              ...row, user_id: parent.get(String(row.pastagem_id))?.user_id,
            })), "pastagem", "paddock_created", "cadastro(s) de piquete");
          } else {
            for (const row of paddocks.rows) {
              pushCreated(events, {
                id: `paddock-created:${row.id}`, at: row.criado_em, module: "pastagem",
                kind: "paddock_created", title: "Piquete cadastrado",
                description: [
                  row.nome || (row.numero ? `Piquete ${row.numero}` : null),
                  parent.get(String(row.pastagem_id))?.nome || null,
                  row.status ? `Status: ${row.status}` : null,
                ].filter(Boolean).join(" • "),
                scope,
              });
              const created = iso(row.criado_em);
              const updated = iso(row.atualizado_em);
              if (updated && (!created || Date.parse(updated) > Date.parse(created) + 60_000)) {
                pushCreated(events, {
                  id: `paddock-updated:${row.id}:${updated}`, at: updated,
                  module: "pastagem", kind: "paddock_updated",
                  title: "Piquete atualizado", description: row.nome || "Piquete",
                  scope,
                });
              }
            }
          }

          const paddockIds = paddocks.rows.map(row => String(row.id)).filter(Boolean);
          if (paddockIds.length) {
            const moves = await allPages<any>((from, to) =>
              db.from("piquete_movimentacoes")
                .select("id,piquete_id,tipo,lote_id,observacao,data_evento,criado_em")
                .in("piquete_id", paddockIds)
                .order("data_evento", { ascending: false })
                .range(from, to)
            );
            if (moves.error) {
              sources.movimentacao_piquetes = { status: "unavailable", records: null, note: "Falha na consulta de movimentações de piquete." };
            } else {
              addSource(sources, "movimentacao_piquetes", moves.rows.length, "Movimentos vinculados a piquetes da conta.");
              for (const row of moves.rows) {
                pushCreated(events, {
                  id: `paddock-move:${row.id}`, at: row.data_evento ?? row.criado_em,
                  module: "pastagem", kind: "paddock_movement",
                  title: "Movimentação de piquete",
                  description: [row.tipo, row.observacao].filter(Boolean).join(" • "),
                  scope,
                });
              }
            }
          } else {
            sources.movimentacao_piquetes = { status: "empty", records: 0, note: "Sem piquetes vinculados." };
          }
        }
      } else {
        sources.piquetes = { status: "empty", records: 0, note: "Nenhuma pastagem disponível para vincular piquetes." };
        sources.movimentacao_piquetes = { status: "empty", records: 0, note: "Sem piquetes vinculados." };
      }
    } else {
      for (const name of ["pastagem", "piquetes", "movimentacao_piquetes"]) {
        sources[name] = { status: "locked", records: null, note: "Benefício Pastagem não incluído no plano." };
      }
    }

    // Engorda records and dated cycle milestones.
    let engordaIds: string[] = [];
    if (gates.engorda) {
      let query = db.from("engorda")
        .select("id,user_id,lote,data_inicio,data_fim,criado_em")
        .order("criado_em", { ascending: false })
        .limit(5000);
      if (!isAdmin) query = query.eq("user_id", userId);
      const { data, error } = await query;
      if (error) {
        sources.engorda = { status: "unavailable", records: null, note: "Falha na consulta dos lotes de engorda." };
      } else {
        rows.engorda = Array.isArray(data) ? data : [];
        engordaIds = rows.engorda.map(row => String(row.id)).filter(Boolean);
        addSource(sources, "engorda", rows.engorda.length, "Lotes de engorda vinculados ao titular.");
        if (isAdmin) {
          groupRecords(events, rows.engorda, "engorda", "lot_created", "cadastro(s) de lote de engorda");
        } else {
          for (const row of rows.engorda) {
            pushCreated(events, {
              id: `engorda-created:${row.id}`, at: row.criado_em,
              module: "engorda", kind: "lot_created",
              title: "Lote de engorda cadastrado",
              description: row.lote || "Novo lote", scope,
            });
            pushCreated(events, {
              id: `engorda-start:${row.id}`, at: row.data_inicio,
              module: "engorda", kind: "lot_start",
              title: "Início de ciclo de engorda informado",
              description: row.lote || "Lote", scope,
            });
            pushCreated(events, {
              id: `engorda-end:${row.id}`, at: row.data_fim,
              module: "engorda", kind: "lot_end",
              title: "Término de ciclo de engorda informado",
              description: row.lote || "Lote", scope,
            });
          }
        }
      }
    } else {
      sources.engorda = { status: "locked", records: null, note: "Benefício Engorda não incluído no plano." };
    }

    // Sanitary table lacks user_id; only follow already identified animal/lot IDs.
    const linkedIds = [...animalIds, ...engordaIds];
    if (linkedIds.length && (gates.rebanho || gates.engorda)) {
      const clauses: string[] = [];
      if (animalIds.length) clauses.push(`animal_id.in.(${animalIds.join(",")})`);
      if (engordaIds.length) clauses.push(`lote_id.in.(${engordaIds.join(",")})`);
      const result = await allPages<any>((from, to) =>
        db.from("eventos_sanitarios")
          .select("id,tipo,data_evento,animal_id,lote_id,descricao,criado_em")
          .or(clauses.join(","))
          .order("data_evento", { ascending: false })
          .range(from, to)
      );
      if (result.error) {
        sources.eventos_sanitarios = { status: "unavailable", records: null, note: "Falha ao consultar eventos sanitários vinculados." };
      } else {
        addSource(sources, "eventos_sanitarios", result.rows.length, "Somente eventos ligados a animais ou lotes desta conta.");
        for (const row of result.rows) {
          pushCreated(events, {
            id: `sanitary:${row.id}`, at: row.data_evento ?? row.criado_em,
            module: "rebanho", kind: "sanitary_event",
            title: String(row.tipo || "Evento sanitário").replaceAll("_", " "),
            description: [row.animal_id ? animalNames.get(String(row.animal_id)) : null, row.descricao].filter(Boolean).join(" • "),
            scope,
          });
        }
      }
    } else {
      sources.eventos_sanitarios = { status: "empty", records: 0, note: "Sem eventos sanitários vinculados aos animais/lotes da conta." };
    }

    // ICBC snapshots: one latest row for each month/account.
    if (isAdmin || gates.financeiro) {
      let query = db.from("icbc_historico")
        .select("user_id,mes,icbc_calculado,caixa_acumulado,divida_exigivel,criado_em")
        .order("mes", { ascending: false })
        .order("criado_em", { ascending: false })
        .limit(5000);
      if (!isAdmin) query = query.eq("user_id", userId);
      const { data, error } = await query;
      if (error) {
        sources.icbc = { status: "unavailable", records: null, note: "Falha na consulta de snapshots ICBC." };
      } else {
        const unique = new Map<string, any>();
        for (const row of Array.isArray(data) ? data : []) {
          const key = `${row.user_id}:${row.mes}`;
          if (!unique.has(key)) unique.set(key, row);
        }
        const uniqueRows = Array.from(unique.values());
        addSource(sources, "icbc", uniqueRows.length, "Um snapshot mais recente por competência e conta.");
        if (isAdmin) {
          const monthly = new Map<string, { accounts: number; values: number[] }>();
          for (const row of uniqueRows) {
            const key = String(row.mes).slice(0, 7);
            const group = monthly.get(key) ?? { accounts: 0, values: [] };
            group.accounts++;
            const score = amount(row.icbc_calculado);
            if (score !== null) group.values.push(score);
            monthly.set(key, group);
          }
          for (const [month, group] of monthly) {
            pushEvent(events, {
              id: `icbc:platform:${month}`,
              occurredAt: new Date(`${month}-01T12:00:00-04:00`).toISOString(),
              module: "icbc", kind: "icbc_snapshot",
              title: "Snapshot ICBC consolidado",
              description: `${group.accounts} conta(s) na competência; média do indicador ${group.values.length ? (group.values.reduce((a,b)=>a+b,0)/group.values.length).toFixed(2) : "N/D"}.`,
              amount: null, records: group.accounts, scope,
            });
          }
        } else {
          for (const row of uniqueRows) {
            pushCreated(events, {
              id: `icbc:${row.user_id}:${row.mes}`, at: row.criado_em,
              module: "icbc", kind: "icbc_snapshot",
              title: "Snapshot ICBC registrado",
              description: `Competência ${row.mes}; caixa acumulado ${amount(row.caixa_acumulado) ?? "N/D"}; dívida exigível ${amount(row.divida_exigivel) ?? "N/D"}.`,
              scope,
            });
          }
        }
      }
    } else {
      sources.icbc = { status: "locked", records: null, note: "Benefício Financeiro não incluído no plano." };
    }

    // Fictitious legacy dataset: kept separate from attributable operations.
    let demonstrationDataset: any = null;
    if (isAdmin) {
      const [{ count, error }, { count: linkedCount, error: linkedError }] = await Promise.all([
        db.from("animal_movimentacoes").select("id", { count: "exact", head: true }),
        animalIds.length
          ? db.from("animal_movimentacoes").select("id", { count: "exact", head: true }).in("animal_id", animalIds)
          : Promise.resolve({ count: 0, error: null }),
      ]);
      demonstrationDataset = error
        ? { status: "unavailable", records: null, note: "Falha ao consultar a base demonstrativa." }
        : {
            status: "demonstration_only",
            records: typeof count === "number" ? count : null,
            linkedToCurrentAnimals: linkedError ? null : linkedCount ?? 0,
            note: "Base fictícia legada, autorizada para demonstração visual. Registros sem vínculo não entram na linha do tempo operacional nem em relatórios de produtores.",
          };
    }

    events.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
    const latest = events.slice(0, 500);
    const summary = {
      totalEvents: events.length,
      byModule: {
        financeiro: events.filter(item => item.module === "financeiro").length,
        rebanho: events.filter(item => item.module === "rebanho").length,
        pastagem: events.filter(item => item.module === "pastagem").length,
        engorda: events.filter(item => item.module === "engorda").length,
        icbc: events.filter(item => item.module === "icbc").length,
      },
    };

    return NextResponse.json({
      ok: true,
      scope,
      actor: access.actor,
      nature: "operational",
      generatedAt: new Date().toISOString(),
      summary,
      events: latest,
      sources,
      demonstrationDataset,
      note: "O responsável informou que a base atualmente usada é fictícia e pode ser utilizada para demonstração e homologação. Não representa operação, receita ou apuração fiscal real.",
    }, { status: 200, headers: HEADERS });
  } catch (error) {
    console.error("[LINHA_DO_TEMPO][UNHANDLED]", error instanceof Error ? error.name : "unknown_error");
    const message = error instanceof Error ? error.message : "timeline_unavailable";
    return fail(message === "subscription_status_unavailable" ? message : "timeline_unavailable",
      message === "subscription_status_unavailable" ? 503 : 500);
  }
}
