"""Contrato do runtime unificado; não usa credenciais nem serviços externos."""
import subprocess
import sys
import unittest
from pathlib import Path


class NuraRuntimeMountTest(unittest.TestCase):
    def test_rotas_e_autenticacao(self):
        code = """
import asyncio, importlib, os, sys, types
from unittest.mock import Mock, patch
from httpx import AsyncClient, ASGITransport
supabase = types.ModuleType('supabase_client')
supabase.supabase = None
groq = types.ModuleType('groq')
groq.Groq = Mock()
requests = types.ModuleType('requests')
def routes(app):
    return {(r.path, tuple(sorted(r.methods or [])))
            for r in app.routes if hasattr(r, 'methods')}
async def check():
    with patch.dict(os.environ, {'ENABLE_RAG': 'false'}, clear=True), \\
         patch('dotenv.load_dotenv', return_value=False), \\
         patch.dict(sys.modules, {'supabase_client': supabase,
                                  'groq': groq, 'requests': requests}):
        import main
        before = routes(main.app)
        async with AsyncClient(transport=ASGITransport(app=main.app),
                               base_url='http://test') as client:
            assert (await client.get('/health')).status_code == 200
            assert (await client.get('/nura/health')).status_code == 404
        os.environ['ENABLE_NURA_RUNTIME'] = 'true'
        os.environ['NURA_INTERNAL_TOKEN'] = 'token-local-de-teste'
        main = importlib.reload(main)
        assert routes(main.app) - before == {
            ('/nura', ('POST',)), ('/nura/diretoria', ('POST',)),
            ('/nura/health', ('GET',))}
        assert before <= routes(main.app)
        async with AsyncClient(transport=ASGITransport(app=main.app),
                               base_url='http://test') as client:
            assert (await client.get('/health')).status_code == 200
            assert (await client.get('/nura/health')).json()['token_interno_configurado']
            assert (await client.post('/nura', json={'texto':'validação',
                   'fazenda_id':'teste'})).status_code == 401
            assert (await client.post('/nura/diretoria',
                   json={'texto':'validação'})).status_code == 401
asyncio.run(check())
"""
        result = subprocess.run(
            [sys.executable, "-c", code],
            cwd=Path(__file__).resolve().parents[1],
            capture_output=True, text=True,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
