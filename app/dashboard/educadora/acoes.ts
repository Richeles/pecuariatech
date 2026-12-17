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
    const res = await fetch(central + "/campanha", {
      method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ segredo, publica: modo === "consultar" ? undefined : modo === "publicar" }),
    });
    if (!res.ok) return null;
    const dados = await res.json();
    return typeof dados.publica === "boolean" ? dados.publica as boolean : null;
  } catch { return null; }
}

export async function abrirEducadora(perfil: "plano" | "cooperativa" | "rtv" | "master") {
  const segredo = process.env.NURA_CAMPAIGN_SECRET;
  if (!segredo) return null;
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
      if (perfil === "plano" && dados.ativo === true) aula = porPlano.get(dados.plano);
    }
    if (!aula) return null;
    const ticket = aula + "." + (Date.now() + 900_000);
    return central + "/#" + ticket + "." + createHmac("sha256", segredo).update(ticket).digest("hex");
  } catch { return null; }
}
