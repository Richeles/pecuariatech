"""Leitura restrita de conhecimento institucional Notion para a NURA Diretoria."""
from __future__ import annotations

import asyncio
import os
import re
import time
import unicodedata
from typing import Any, Optional

import httpx

NOTION_API_BASE = "https://api.notion.com/v1"
NOTION_API_VERSION = "2026-12-01"
REQUEST_INTERVAL_SECONDS = 0.4
MAX_PAGES_PER_SOURCE = 4
MAX_BLOCKS_PER_SOURCE = 160
MAX_CHILD_DEPTH = 3
MAX_CONTEXT_CHARS = 10500

_REQUEST_LOCK = asyncio.Lock()
_LAST_REQUEST_AT = 0.0

_STOP_WORDS = {
    "para", "com", "sem", "uma", "uns", "das", "dos", "que", "por",
    "como", "qual", "quais", "quando", "onde", "esta", "esse", "essa",
    "isso", "sobre", "entre", "mais", "menos", "muito", "pouco", "ainda",
    "tambem", "tudo", "cada", "seu", "sua", "seus", "suas", "nosso",
    "nossa", "meu", "minha", "the", "and", "for", "with", "from",
}


class NotionReadError(Exception):
    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def _normalise(value: str) -> str:
    value = unicodedata.normalize("NFKD", value.lower())
    return "".join(ch for ch in value if not unicodedata.combining(ch))


def _tokens(value: str) -> set[str]:
    return {
        token for token in re.findall(r"[a-z0-9]{3,}", _normalise(value))
        if token not in _STOP_WORDS
    }


def _plain_text(items: Any) -> str:
    if not isinstance(items, list):
        return ""
    pieces: list[str] = []
    for item in items:
        if not isinstance(item, dict):
            continue
        value = item.get("plain_text")
        if not isinstance(value, str):
            text = item.get("text")
            value = text.get("content") if isinstance(text, dict) else ""
        if not value and isinstance(item.get("equation"), dict):
            value = item["equation"].get("expression", "")
        if isinstance(value, str) and value:
            pieces.append(value)
    return "".join(pieces)


def _page_title(page: dict[str, Any], fallback: str) -> str:
    properties = page.get("properties")
    if isinstance(properties, dict):
        for value in properties.values():
            if isinstance(value, dict):
                text = _plain_text(value.get("title"))
                if text:
                    return text
    return fallback


def _block_text(block: dict[str, Any]) -> str:
    kind = block.get("type")
    payload = block.get(kind) if isinstance(kind, str) else None
    if not isinstance(payload, dict):
        return ""
    for field in ("rich_text", "title", "caption"):
        text = _plain_text(payload.get(field))
        if text:
            return text.strip()
    if kind == "table_row":
        cells = payload.get("cells")
        if isinstance(cells, list):
            return " | ".join(_plain_text(cell) for cell in cells).strip()
    if kind == "child_page":
        title = payload.get("title")
        return title.strip() if isinstance(title, str) else ""
    return ""


def _map_api_error(status_code: int) -> str:
    if status_code == 401:
        return "invalid_token"
    if status_code == 403:
        return "access_denied"
    if status_code == 404:
        return "page_not_shared_or_not_found"
    if status_code == 429:
        return "rate_limited"
    if status_code >= 500:
        return "service_unavailable"
    return "api_error_" + str(status_code)


async def _get_json(
    client: httpx.AsyncClient,
    path: str,
    params: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    global _LAST_REQUEST_AT
    async with _REQUEST_LOCK:
        delay = REQUEST_INTERVAL_SECONDS - (time.monotonic() - _LAST_REQUEST_AT)
        if delay > 0:
            await asyncio.sleep(delay)
        response = await client.get(NOTION_API_BASE + path, params=params)
        _LAST_REQUEST_AT = time.monotonic()

    if response.status_code == 429:
        retry_after = response.headers.get("Retry-After", "1")
        try:
            wait_seconds = min(max(float(retry_after), 0.5), 3.0)
        except (TypeError, ValueError):
            wait_seconds = 1.0
        await asyncio.sleep(wait_seconds)
        async with _REQUEST_LOCK:
            response = await client.get(NOTION_API_BASE + path, params=params)
            _LAST_REQUEST_AT = time.monotonic()

    if response.status_code < 200 or response.status_code >= 300:
        raise NotionReadError(_map_api_error(response.status_code))
    data = response.json()
    if not isinstance(data, dict):
        raise NotionReadError("invalid_api_response")
    return data


async def _list_children(
    client: httpx.AsyncClient,
    block_id: str,
) -> tuple[list[dict[str, Any]], bool]:
    rows: list[dict[str, Any]] = []
    cursor: Optional[str] = None
    truncated = False
    for page_number in range(MAX_PAGES_PER_SOURCE):
        params: dict[str, Any] = {"page_size": 100}
        if cursor:
            params["start_cursor"] = cursor
        data = await _get_json(client, "/blocks/" + block_id + "/children", params)
        results = data.get("results", [])
        if isinstance(results, list):
            rows.extend(row for row in results if isinstance(row, dict))
        if not data.get("has_more"):
            break
        cursor_value = data.get("next_cursor")
        if not isinstance(cursor_value, str) or not cursor_value:
            truncated = True
            break
        cursor = cursor_value
        if page_number == MAX_PAGES_PER_SOURCE - 1:
            truncated = True
    return rows, truncated


async def _walk_blocks(
    client: httpx.AsyncClient,
    block_id: str,
    docs: list[dict[str, str]],
    budget: dict[str, int],
    depth: int = 0,
    heading: str = "",
) -> bool:
    if depth > MAX_CHILD_DEPTH or budget["blocks"] >= MAX_BLOCKS_PER_SOURCE:
        return True
    rows, truncated = await _list_children(client, block_id)
    current_heading = heading
    for block in rows:
        if budget["blocks"] >= MAX_BLOCKS_PER_SOURCE:
            return True
        budget["blocks"] += 1
        kind = block.get("type", "")
        text = _block_text(block)
        if kind in ("heading_1", "heading_2", "heading_3") and text:
            current_heading = text
        elif text:
            docs.append({"heading": current_heading, "text": text})
        if block.get("has_children") and depth < MAX_CHILD_DEPTH:
            child_id = block.get("id")
            if isinstance(child_id, str) and child_id:
                child_truncated = await _walk_blocks(
                    client, child_id, docs, budget,
                    depth=depth + 1, heading=current_heading,
                )
                truncated = truncated or child_truncated
    return truncated


def _select_relevant_blocks(
    blocks: list[dict[str, str]],
    question: str,
) -> list[dict[str, str]]:
    if not blocks:
        return []
    terms = _tokens(question)
    if not terms:
        return blocks[:12]
    scored: list[tuple[int, int, dict[str, str]]] = []
    for index, item in enumerate(blocks):
        combined = _tokens(item.get("heading", "") + " " + item.get("text", ""))
        score = len(terms.intersection(combined))
        if score:
            scored.append((score, index, item))
    if not scored:
        return blocks[:8]
    selected = sorted(scored, key=lambda row: (-row[0], row[1]))[:16]
    return [item for _, _, item in sorted(selected, key=lambda row: row[1])]


async def consultar_contexto_notion(pergunta: str) -> dict[str, Any]:
    """Consulta somente as páginas institucionais explicitamente autorizadas."""
    token = os.getenv("NOTION_API_KEY", "").strip()
    raw_ids = os.getenv("NOTION_EXECUTIVE_PAGE_IDS", "").strip()

    if not token:
        return {
            "context": "",
            "metadata": {
                "connected": False,
                "status": "credential_missing",
                "note": "Credencial interna Notion ainda não configurada no serviço NURA.",
                "sources": [],
                "context_chars": 0,
            },
        }

    page_ids = list(dict.fromkeys(
        value.strip()
        for value in re.split(r"[,;\\s]+", raw_ids)
        if value.strip()
    ))
    if not page_ids:
        return {
            "context": "",
            "metadata": {
                "connected": False,
                "status": "page_ids_missing",
                "note": "Nenhuma página institucional foi autorizada para leitura.",
                "sources": [],
                "context_chars": 0,
            },
        }

    sources: list[dict[str, Any]] = []
    all_blocks: list[dict[str, str]] = []
    errors: list[str] = []
    truncated_any = False
    headers = {
        "Authorization": "Bearer " + token,
        "Notion-Version": NOTION_API_VERSION,
        "Accept": "application/json",
    }

    try:
        async with httpx.AsyncClient(
            headers=headers,
            timeout=httpx.Timeout(8.0, connect=4.0),
            follow_redirects=False,
        ) as client:
            for page_id in page_ids[:5]:
                if not re.fullmatch(r"[0-9a-fA-F-]{32,36}", page_id):
                    errors.append("invalid_page_id")
                    continue
                try:
                    page = await _get_json(client, "/pages/" + page_id)
                    title = _page_title(page, page_id)
                    page_url = page.get("url")
                    if not isinstance(page_url, str) or not page_url:
                        page_url = "https://www.notion.so/" + page_id.replace("-", "")
                    docs: list[dict[str, str]] = []
                    budget = {"blocks": 0}
                    was_truncated = await _walk_blocks(client, page_id, docs, budget)
                    truncated_any = truncated_any or was_truncated
                    sources.append({
                        "title": title,
                        "url": page_url,
                        "last_edited_time": page.get("last_edited_time"),
                        "blocks_read": budget["blocks"],
                        "truncated": was_truncated,
                    })
                    for item in docs:
                        item["source_title"] = title
                        item["source_url"] = page_url
                        all_blocks.append(item)
                except NotionReadError as error:
                    errors.append(error.code)
                except (httpx.HTTPError, ValueError, TypeError):
                    errors.append("notion_transport_or_response_error")
    except httpx.HTTPError:
        errors.append("notion_transport_error")

    if sources:
        selected = _select_relevant_blocks(all_blocks, pergunta)
        context_parts: list[str] = []
        for item in selected:
            heading = item.get("heading", "").strip()
            source_title = item.get("source_title", "Notion")
            source_url = item.get("source_url", "")
            prefix = "[" + source_title
            if heading:
                prefix += " / " + heading
            prefix += "]"
            if source_url:
                prefix += " (" + source_url + ")"
            context_parts.append(prefix + "\\n" + item.get("text", ""))
        context = "\\n\\n".join(context_parts)[:MAX_CONTEXT_CHARS]
        status = "connected" if not errors else "partial"
        note = (
            "Documentação institucional consultada em modo somente leitura."
            if not errors
            else "Acesso documental parcial; algumas páginas ou blocos não puderam ser consultados."
        )
        if truncated_any:
            note += " A leitura atingiu o limite de conteúdo configurado."
        return {
            "context": context,
            "metadata": {
                "connected": True,
                "status": status,
                "note": note,
                "sources": sources,
                "context_chars": len(context),
            },
        }

    status = errors[0] if errors else "unavailable"
    note_by_status = {
        "invalid_token": "Token Notion inválido ou revogado.",
        "access_denied": "A integração não possui permissão de leitura para as páginas autorizadas.",
        "page_not_shared_or_not_found": "Compartilhe as páginas institucionais com a integração Notion usada pela NURA.",
        "rate_limited": "A API Notion limitou a consulta; tente novamente.",
        "service_unavailable": "A API Notion está temporariamente indisponível.",
        "invalid_page_id": "Um identificador de página configurado é inválido.",
    }
    return {
        "context": "",
        "metadata": {
            "connected": False,
            "status": status,
            "note": note_by_status.get(status, "Não foi possível consultar a documentação institucional."),
            "sources": [],
            "context_chars": 0,
        },
    }
