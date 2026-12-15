import { LIMITE_ARQUIVO_NURA, LIMITE_UPLOAD_GATEWAY } from "./limite-upload-nura";

export async function enviarArquivoNura(file: File, tipo: string, ampliar = true) {
  if (!file.size || file.size > LIMITE_ARQUIVO_NURA) {
    throw new Error("Selecione um arquivo de até 50 MB.");
  }

  const form = new FormData();
  form.append("file", file);
  form.append("tipo", tipo);

  if (!ampliar || file.size <= LIMITE_UPLOAD_GATEWAY) {
    return fetch("/api/upload-arquivo", {
      method: "POST", credentials: "same-origin", body: form,
    });
  }

  const resposta = await fetch("/api/upload-arquivo", {
    method: "POST", credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tipo, tamanho: file.size }),
  });
  const envio = await resposta.json().catch(() => null);
  if (!resposta.ok || typeof envio?.url !== "string" || typeof envio?.autorizacao !== "string") {
    throw new Error(envio?.error ?? "Não foi possível autorizar o envio do arquivo.");
  }

  return fetch(envio.url, {
    method: "POST",
    credentials: "omit",
    headers: { "X-Pi-Upload-Grant": envio.autorizacao },
    body: form,
  });
}
