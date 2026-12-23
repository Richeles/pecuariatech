"""Teste de contrato isolado. Nenhum serviço de IA, web ou banco é chamado."""
import importlib.util
import os
import sys
import types
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, Mock, patch
from fastapi import HTTPException

with patch.dict(os.environ, {"ENABLE_RAG": "false"}, clear=True), patch("dotenv.load_dotenv", return_value=False):
    fake_requests = types.ModuleType("requests")
    fake_groq = types.ModuleType("groq")
    fake_groq.Groq = Mock()
    with patch.dict(sys.modules, {"requests": fake_requests, "groq": fake_groq}):
        spec = importlib.util.spec_from_file_location("nura_contexto_teste", Path(__file__).resolve().parents[1] / "nura.py")
        nura = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(nura)


class ContextoIntegradoTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.env = patch.dict(os.environ, {"NURA_INTERNAL_TOKEN": "apenas-teste"})
        self.env.start()
        self.addCleanup(self.env.stop)
        nura.memorias.clear()
        self.client = Mock()
        self.client.chat.completions.create.return_value.choices = [
            types.SimpleNamespace(message=types.SimpleNamespace(content="Resposta de teste"))
        ]
        self.client_patch = patch.object(nura, "groq_client", self.client)
        self.client_patch.start()
        self.addCleanup(self.client_patch.stop)

    async def chamada(self, texto, contexto=None):
        return await nura.nura(nura.Pergunta(texto=texto, fazenda_id="teste", contexto_zootecnico=contexto), "apenas-teste")

    async def test_contexto_privado_nao_aciona_web_nem_rag_legado(self):
        contexto = "[NURA_DOMAIN: NUTRICAO_BOVINOS]\nclima, custo privado"
        with patch.object(nura, "ENABLE_RAG", True), patch.object(nura, "busca_rag") as rag, patch.object(nura, "buscar_web", AsyncMock()) as web:
            resposta = await self.chamada("Preço do boi?", contexto)
            self.assertTrue(resposta["metadata"]["contexto_zootecnico"])
            self.assertFalse(resposta["metadata"]["rag_ativado"])
            web.assert_not_awaited()
            rag.assert_not_called()
        prompt = self.client.chat.completions.create.call_args.kwargs["messages"][-1]["content"]
        self.assertIn(contexto, prompt)

    async def test_legado_continua_usando_busca_quando_solicitada(self):
        with patch.object(nura, "buscar_web", AsyncMock(return_value="resultado de teste")) as web:
            resposta = await self.chamada("Preço do boi?")
            web.assert_awaited_once_with("Preço do boi?")
        self.assertNotIn("contexto_zootecnico", resposta["metadata"])

    async def test_contexto_invalido_recusado(self):
        for contexto in ["invalido", "[NURA_DOMAIN: NUTRICAO_BOVINOS]\n" + "x"*8500]:
            with self.assertRaises(HTTPException) as raised:
                await self.chamada("pergunta", contexto)
            self.assertEqual(raised.exception.status_code, 422)
        self.client.chat.completions.create.assert_not_called()

    async def test_cache_distingue_contextos(self):
        await self.chamada("questao", "[NURA_DOMAIN: NUTRICAO_BOVINOS]\nA")
        await self.chamada("questao", "[NURA_DOMAIN: NUTRICAO_BOVINOS]\nB")
        await self.chamada("questao", "[NURA_DOMAIN: NUTRICAO_BOVINOS]\nA")
        self.assertEqual(self.client.chat.completions.create.call_count, 2)

    async def test_token_invalido_recusado(self):
        with self.assertRaises(HTTPException) as raised:
            await nura.nura(nura.Pergunta(texto="pergunta"), "invalido")
        self.assertEqual(raised.exception.status_code, 401)
        self.client.chat.completions.create.assert_not_called()
