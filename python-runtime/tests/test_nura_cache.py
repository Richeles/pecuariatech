import unittest
from unittest.mock import patch

from core.nutricao.cache_respostas import CacheRespostas


class CacheRespostasTest(unittest.TestCase):
    def test_limite_global_preserva_isolamento_por_fazenda(self):
        cache = CacheRespostas(limite=2)
        cache.salvar("fazenda-a", "pergunta", {"resposta": "A"})
        cache.salvar("fazenda-b", "pergunta", {"resposta": "B"})
        self.assertIsNone(cache.obter("fazenda-c", "pergunta"))
        self.assertEqual(cache.obter("fazenda-a", "pergunta"), {"resposta": "A"})
        self.assertEqual(cache.obter("fazenda-b", "pergunta"), {"resposta": "B"})

        cache.salvar("fazenda-c", "pergunta", {"resposta": "C"})
        self.assertIsNone(cache.obter("fazenda-a", "pergunta"))
        self.assertEqual(cache.obter("fazenda-b", "pergunta"), {"resposta": "B"})
        self.assertEqual(cache.obter("fazenda-c", "pergunta"), {"resposta": "C"})

    @patch("core.nutricao.cache_respostas.monotonic")
    def test_expiracao_remove_entradas_de_outras_fazendas(self, relogio):
        cache = CacheRespostas(ttl_segundos=10)
        relogio.return_value = 1
        cache.salvar("fazenda-a", "pergunta", {"resposta": "A"})
        relogio.return_value = 7
        cache.salvar("fazenda-b", "pergunta", {"resposta": "B"})
        relogio.return_value = 11

        self.assertEqual(cache.obter("fazenda-b", "pergunta"), {"resposta": "B"})
        self.assertEqual(len(cache._entradas), 1)
        self.assertIsNone(cache.obter("fazenda-a", "pergunta"))

    def test_ignora_resposta_com_tamanho_excedente_em_utf8(self):
        cache = CacheRespostas()
        cache.salvar("fazenda-a", "pergunta", {"resposta": "ã" * 8193})
        self.assertIsNone(cache.obter("fazenda-a", "pergunta"))
