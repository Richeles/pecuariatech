from fastapi import FastAPI, HTTPException, UploadFile, File, Form, Header
from fastapi.responses import Response, JSONResponse
from dotenv import load_dotenv
import json
import logging
import os
import secrets
import pandas as pd
import io
import re
from datetime import datetime, timezone, timedelta
import uuid
import csv
import chardet
import time
import hashlib
import unicodedata
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from supabase_client import supabase

# =========================================================
# CARREGA VARIÁVEIS DE AMBIENTE
# =========================================================
load_dotenv()

# =========================================================
# LOGS
# =========================================================
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# =========================================================
# RESONÂNCIA FRACTAL – OBSERVABILIDADE TRANSVERSAL
# =========================================================
class TraceResonance:
    """
    Observabilidade transversal temporária.
    Não altera o fluxo funcional do sistema.
    """

    @staticmethod
    def fingerprint(data):
        raw = str(data).encode("utf-8", errors="ignore")
        return hashlib.sha256(raw).hexdigest()[:12]

    @staticmethod
    def emit(trace_id, stage, status, count=None, data=None, extra=None):
        payload = {
            "trace_id": trace_id,
            "stage": stage,
            "status": status,
            "count": count,
            "fingerprint": TraceResonance.fingerprint(data) if data is not None else None,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "extra": extra or {},
        }

        logger.info(
            f"[RESONANCE] "
            f"trace={trace_id} "
            f"stage={stage} "
            f"status={status} "
            f"count={count} "
            f"fingerprint={payload['fingerprint']} "
            f"extra={payload['extra']}"
        )

        return payload

# =========================================================
# DASHBOARD DTO - TRIÂNGULO 360 (ORIGINAL)
# =========================================================
from application.dashboard_application import gerar_dashboard_dto
from core.omega.kernel import OmegaKernel

# =========================================================
# RELATÓRIOS (ORIGINAL)
# =========================================================
try:
    from reporting.pdf_report import gerar_pdf
    from reporting.excel_report import gerar_excel
    from reporting.executive_report import gerar_executive_report
except ImportError:
    logger.warning("Módulos de relatório não encontrados. Usando fallback.")
    def gerar_pdf(dto): return b""
    def gerar_excel(dto): return b""
    def gerar_executive_report(dto): return "Relatório executivo não disponível."

# =========================================================
# HISTÓRICO ICBC (ORIGINAL)
# =========================================================
try:
    from equacao_y.icbc_historico_repository import obter_icbc_historico
except ImportError:
    logger.warning("icbc_historico_repository não encontrado.")
    async def obter_icbc_historico(user_id): return {"message": "Histórico ICBC não disponível"}

# =========================================================
# OPTIONAL ENGINES (ORIGINAL)
# =========================================================
try:
    from engine_risk import calcular_risco
except ImportError:
    def calcular_risco(payload): return {"status": "fallback"}

try:
    from engine_pastagem import analisar_pastagem
except ImportError:
    def analisar_pastagem(payload): return {"status": "fallback", "advisory": ["Pastagem runtime fallback."]}

try:
    from engine_clima import analisar_clima
except ImportError:
    def analisar_clima(payload): return {"status": "fallback", "advisory": ["Climate runtime fallback."]}

try:
    from engine_rebanho import correlacionar_rebanho
except ImportError:
    def correlacionar_rebanho(payload): return {"risco": "baixo", "advisory": ["Rebanho runtime fallback."]}

try:
    from engine_pai_ai import correlacionar_global
except ImportError:
    def correlacionar_global(payload):
        return {
            "governanca": "ESTAVEL",
            "score_pi": 88,
            "risco_global": "BAIXO",
            "decisao": "MANTER ESTABILIDADE OPERACIONAL",
            "executivo": "Runtime executivo estabilizado.",
            "tatico": "Operação sincronizada.",
            "estrategico": "Governança preservada.",
            "engines": {"cfo": "ONLINE", "rebanho": "FALLBACK", "pastagem": "FALLBACK"},
            "equacoes": {"Y": "ATIVA", "Z": "ATIVA"},
            "advisory": ["PAI AI operando em modo resiliente."]
        }

# =========================================================
# APP
# =========================================================
app = FastAPI(
    title="PecuariaTech Runtime",
    version="4.2 Ultra Cognitive Enterprise"
)

# ESR - router observacional financeiro
from api.esr import router as esr_router
app.include_router(esr_router)

# =========================================================
# UNIVERSAL IMPORTER – MULTI-TIPO (FINANCEIRO, REBANHO, PASTAGEM, ENGORDA)
# =========================================================
class UniversalImporter:
    MAX_FILE_SIZE = 50 * 1024 * 1024  # 50 MB

    @staticmethod
    def normalizar_extensao(nome_arquivo: str) -> str:
        return nome_arquivo.split('.')[-1].lower() if '.' in nome_arquivo else ''

    @staticmethod
    def assinatura(conteudo: bytes) -> str:
        if conteudo.startswith(b'%PDF'):
            return 'pdf'
        elif conteudo.startswith(b'PK\x03\x04'):
            return 'zip'
        elif conteudo.startswith(b'\xD0\xCF\x11\xE0'):
            return 'xls'
        elif conteudo.startswith(b'\xEF\xBB\xBF') or b',' in conteudo[:1024] or b';' in conteudo[:1024]:
            return 'csv'
        else:
            try:
                texto = conteudo[:1024].decode('utf-8', errors='ignore')
                if ',' in texto or ';' in texto or '\t' in texto:
                    return 'csv'
            except:
                pass
            return 'unknown'

    @staticmethod
    def detectar(nome_arquivo: str, conteudo: bytes) -> dict:
        ext = UniversalImporter.normalizar_extensao(nome_arquivo)
        assinatura = UniversalImporter.assinatura(conteudo)

        if assinatura == 'pdf':
            return {"formato": "pdf", "extensao": ext, "valido": True}
        elif assinatura == 'xls':
            if ext == 'xls':
                return {"formato": "excel", "extensao": ext, "valido": True, "engine": "xlrd"}
            else:
                return {"formato": "unknown", "extensao": ext, "valido": False, "erro": "Arquivo .xls esperado, mas extensão é ." + ext}
        elif assinatura == 'zip' and ext == 'docx':
            try:
                from docx import Document
                Document(io.BytesIO(conteudo))
                return {"formato": "docx", "extensao": ext, "valido": True}
            except ImportError:
                return {"formato": "unknown", "extensao": ext, "valido": False, "erro": "python-docx não instalado"}
            except Exception:
                return {"formato": "unknown", "extensao": ext, "valido": False, "erro": "Arquivo DOCX inválido"}
        elif assinatura == 'zip':
            try:
                import openpyxl
                openpyxl.load_workbook(io.BytesIO(conteudo))
                return {"formato": "excel", "extensao": ext, "valido": True, "engine": "openpyxl"}
            except ImportError:
                return {"formato": "unknown", "extensao": ext, "valido": False, "erro": "openpyxl não instalado"}
            except:
                return {"formato": "unknown", "extensao": ext, "valido": False, "erro": "Arquivo ZIP não é XLSX válido"}
        elif ext in ('txt', 'md'):
            # A extensão explícita prevalece sobre vírgulas/ponto e vírgula no texto.
            # O leitor tenta UTF-8, Latin-1 e CP-1252 antes da normalização.
            return {"formato": "text", "extensao": ext, "valido": True}
        elif assinatura == 'csv':
            return {"formato": "csv", "extensao": ext, "valido": True}
        else:
            if ext in ('xlsx', 'xls'):
                try:
                    import openpyxl
                    openpyxl.load_workbook(io.BytesIO(conteudo))
                    return {"formato": "excel", "extensao": ext, "valido": True, "engine": "openpyxl"}
                except:
                    pass
                if ext == 'xls':
                    return {"formato": "excel", "extensao": ext, "valido": True, "engine": "xlrd"}
            elif ext == 'pdf':
                return {"formato": "pdf", "extensao": ext, "valido": True}
            elif ext == 'csv':
                return {"formato": "csv", "extensao": ext, "valido": True}
            elif ext in ('txt', 'md'):
                try:
                    conteudo.decode('utf-8-sig')
                    return {"formato": "text", "extensao": ext, "valido": True}
                except UnicodeDecodeError:
                    return {"formato": "unknown", "extensao": ext, "valido": False, "erro": "Texto não está em UTF-8 válido"}
            return {"formato": "unknown", "extensao": ext, "valido": False, "erro": "Arquivo não reconhecido"}

    @staticmethod
    def ler(conteudo: bytes, formato: str, engine: str = None):
        if formato == "excel":
            if engine == "openpyxl":
                df = pd.read_excel(io.BytesIO(conteudo), engine='openpyxl')
                return df.to_dict(orient='records')
            elif engine == "xlrd":
                df = pd.read_excel(io.BytesIO(conteudo), engine='xlrd')
                return df.to_dict(orient='records')
            else:
                try:
                    df = pd.read_excel(io.BytesIO(conteudo), engine='openpyxl')
                except:
                    df = pd.read_excel(io.BytesIO(conteudo), engine='xlrd')
                return df.to_dict(orient='records')

        elif formato == "docx":
            try:
                from docx import Document
                document = Document(io.BytesIO(conteudo))
                registros = []
                for table in document.tables:
                    if len(table.rows) < 2:
                        continue
                    cabecalho = [cell.text.strip() for cell in table.rows[0].cells]
                    for row in table.rows[1:]:
                        values = [cell.text.strip() for cell in row.cells]
                        if any(values):
                            registros.append(dict(zip(cabecalho, values)))
                if registros:
                    return registros

                linhas = [p.text.strip() for p in document.paragraphs if p.text.strip()]
                return {
                    "texto": "\\n".join(linhas),
                    "linhas": linhas,
                    "tabelas": [],
                }
            except ImportError:
                raise Exception("python-docx não instalado")
            except Exception as error:
                raise Exception(f"Falha ao ler documento DOCX: {error}")

        elif formato == "text":
            encoding = chardet.detect(conteudo)['encoding'] or 'utf-8'
            texto = None
            for enc in [encoding, 'utf-8-sig', 'utf-8', 'latin1', 'cp1252']:
                try:
                    texto = conteudo.decode(enc)
                    break
                except UnicodeDecodeError:
                    continue
            if texto is None:
                raise Exception("Não foi possível decodificar o rascunho textual")
            linhas = [line.strip() for line in texto.splitlines() if line.strip()]
            return {"texto": texto, "linhas": linhas, "tabelas": []}

        # =========================================================
        # 🔥 Leitor PDF corrigido (extrai tabelas)
        # =========================================================
        elif formato == "pdf":
            try:
                import pdfplumber
                with pdfplumber.open(io.BytesIO(conteudo)) as pdf:
                    texto = "\n".join(page.extract_text() or "" for page in pdf.pages)
                    tabelas = []
                    for page in pdf.pages:
                        page_tables = page.extract_tables()
                        if page_tables:
                            tabelas.extend(page_tables)
                linhas = [l.strip() for l in texto.splitlines() if l.strip()]
                if not texto.strip():
                    logger.warning("PDF sem texto (provavelmente escaneado)")
                return {
                    "texto": texto,
                    "linhas": linhas,
                    "tabelas": tabelas,
                }
            except ImportError:
                raise Exception("pdfplumber não instalado")
            except Exception as e:
                try:
                    import PyPDF2
                    reader = PyPDF2.PdfReader(io.BytesIO(conteudo))
                    texto = "".join(page.extract_text() or "" for page in reader.pages)
                    linhas = [l.strip() for l in texto.split('\n') if l.strip()]
                    if not texto.strip():
                        logger.warning("PDF sem texto (provavelmente escaneado) – PyPDF2 também não extraiu texto")
                    return {"texto": texto, "linhas": linhas, "tabelas": []}
                except ImportError:
                    raise Exception(f"Falha ao ler PDF: {e} (PyPDF2 não instalado)")
                except:
                    raise Exception(f"Falha ao ler PDF: {e}")

        elif formato == "csv":
            encoding = chardet.detect(conteudo)['encoding'] or 'utf-8'
            for enc in [encoding, 'utf-8', 'latin1', 'cp1252']:
                try:
                    texto = conteudo.decode(enc)
                    linhas = texto.splitlines()
                    if len(linhas) > 1:
                        separador = ','
                        primeira_linha = linhas[0]
                        if ';' in primeira_linha and ',' not in primeira_linha:
                            separador = ';'
                        elif '\t' in primeira_linha:
                            separador = '\t'
                        elif '|' in primeira_linha:
                            separador = '|'
                        else:
                            try:
                                import csv
                                sniffer = csv.Sniffer()
                                separador = sniffer.sniff(texto).delimiter
                            except:
                                separador = ','
                        return {"linhas": linhas, "separador": separador, "encoding": enc}
                except:
                    continue
            raise Exception("Não foi possível decodificar o arquivo CSV")
        else:
            return []

    # ============================================================
    # NORMALIZADORES E PERSISTÊNCIAS POR TIPO
    # ============================================================

    # --- FINANCEIRO ---
    @staticmethod
    def _chave_financeira(value) -> str:
        text = unicodedata.normalize("NFKD", str(value or ""))
        text = text.encode("ascii", "ignore").decode("ascii").lower()
        return re.sub(r"[^a-z0-9]", "", text)

    @staticmethod
    def _valor_financeiro(value):
        if value is None:
            return None
        try:
            if pd.isna(value):
                return None
        except (TypeError, ValueError):
            pass

        if isinstance(value, (int, float, Decimal)):
            try:
                amount = Decimal(str(value))
                return amount if amount.is_finite() else None
            except InvalidOperation:
                return None

        raw = str(value).strip()
        if not raw:
            return None

        negative = (
            raw.startswith("(") and raw.endswith(")")
        ) or raw.endswith("-") or raw.startswith("-")
        raw = raw.replace("R$", "").replace("BRL", "").replace(" ", "")
        raw = re.sub(r"[^0-9,.-]", "", raw)
        raw = raw.strip("()")

        if not raw or raw in {"-", ".", ","}:
            return None

        if "," in raw and "." in raw:
            if raw.rfind(",") > raw.rfind("."):
                raw = raw.replace(".", "").replace(",", ".")
            else:
                raw = raw.replace(",", "")
        elif "," in raw:
            parts = raw.split(",")
            if len(parts) == 2 and len(parts[1]) in (1, 2):
                raw = parts[0].replace(".", "") + "." + parts[1]
            else:
                raw = raw.replace(",", "")
        elif "." in raw:
            parts = raw.split(".")
            if len(parts) > 2 or (len(parts) == 2 and len(parts[1]) == 3):
                raw = raw.replace(".", "")

        try:
            amount = Decimal(raw)
            if not amount.is_finite():
                return None
            return -abs(amount) if negative else amount
        except InvalidOperation:
            return None

    @staticmethod
    def _data_financeira(value):
        if value is None:
            return None
        try:
            if pd.isna(value):
                return None
        except (TypeError, ValueError):
            pass

        if hasattr(value, "to_pydatetime"):
            value = value.to_pydatetime()
        if isinstance(value, datetime):
            return value.strftime("%Y-%m-%d")
        if isinstance(value, (int, float)) and 1 <= float(value) <= 100000:
            try:
                return (datetime(1899, 12, 30) + timedelta(days=float(value))).strftime("%Y-%m-%d")
            except (OverflowError, ValueError):
                return None

        raw = str(value).strip()
        if not raw:
            return None
        if re.match(r"^\d{4}-\d{2}-\d{2}", raw):
            candidate = raw[:10]
            try:
                return datetime.strptime(candidate, "%Y-%m-%d").strftime("%Y-%m-%d")
            except ValueError:
                return None

        for fmt in (
            "%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y",
            "%d/%m/%y", "%d-%m-%y",
            "%Y/%m/%d", "%Y.%m.%d",
        ):
            try:
                return datetime.strptime(raw[:10], fmt).strftime("%Y-%m-%d")
            except ValueError:
                continue
        return None

    @staticmethod
    def _tipo_financeiro(tipo_raw, descricao, valor):
        texto = UniversalImporter._chave_financeira(tipo_raw)
        historico = UniversalImporter._chave_financeira(descricao)

        if texto in {"c", "credito", "credit"} or any(
            token in texto for token in ("receita", "entrada", "venda", "credito")
        ):
            return "receita"
        if texto in {"d", "debito", "debit"} or any(
            token in texto for token in ("despesa", "saida", "custo", "pagamento", "compra", "debito")
        ):
            return "despesa"

        if valor is not None and valor < 0:
            return "despesa"

        if any(token in historico for token in (
            "venda", "recebimento", "receita", "credito", "deposito"
        )):
            return "receita"
        if any(token in historico for token in (
            "compra", "pagamento", "despesa", "custo", "debito", "boleto", "combustivel"
        )):
            return "despesa"
        return None

    @staticmethod
    def _normalizar_linha_financeira(row, linha_numero):
        if not isinstance(row, dict):
            return None, f"Linha {linha_numero}: formato de linha inválido."

        valores = {
            UniversalImporter._chave_financeira(k): v
            for k, v in row.items()
            if k is not None
        }

        def pick(*aliases):
            for alias in aliases:
                value = valores.get(alias)
                if value is None:
                    continue
                try:
                    if pd.isna(value):
                        continue
                except (TypeError, ValueError):
                    pass
                if str(value).strip() not in {"", "nan", "NaT", "None"}:
                    return value
            return None

        descricao = pick(
            "descricao", "historico", "lancamento", "estabelecimento",
            "memo", "description", "fornecedor", "favorecido"
        )
        categoria = pick(
            "categoria", "categoriafinanceira", "conta", "planocontas",
            "grupo", "classificacao"
        )
        data = UniversalImporter._data_financeira(pick(
            "datalancamento", "data", "datamovimento", "date",
            "dt", "datacontabil", "datapagamento"
        ))

        debito = UniversalImporter._valor_financeiro(pick(
            "debito", "debitos", "valordebito", "saida", "saidas", "debit"
        ))
        credito = UniversalImporter._valor_financeiro(pick(
            "credito", "creditos", "valorcredito", "entrada", "entradas", "credit"
        ))

        tipo_raw = pick("tipo", "natureza", "movimento", "tipomovimento", "operacao", "debitocredito")
        amount = None
        if debito is not None and abs(debito) > 0 and credito is not None and abs(credito) > 0:
            return None, f"Linha {linha_numero}: débito e crédito preenchidos simultaneamente."
        if debito is not None and abs(debito) > 0:
            amount = abs(debito)
            tipo_raw = tipo_raw or "despesa"
        elif credito is not None and abs(credito) > 0:
            amount = abs(credito)
            tipo_raw = tipo_raw or "receita"
        else:
            amount = UniversalImporter._valor_financeiro(pick(
                "valor", "valortotal", "total", "amount", "montante",
                "valorr", "valorrs", "valorbrl", "valorreais"
            ))

        if not descricao and categoria:
            descricao = categoria
        descricao = str(descricao or "").strip()
        if not descricao:
            return None, f"Linha {linha_numero}: descrição ausente."
        if amount is None or amount == 0:
            return None, f"Linha {linha_numero}: valor ausente ou inválido."
        if not data:
            return None, f"Linha {linha_numero}: data ausente ou inválida."

        tipo = UniversalImporter._tipo_financeiro(tipo_raw, descricao, amount)
        if not tipo:
            return None, f"Linha {linha_numero}: não foi possível distinguir receita de despesa."
        if tipo == "receita" and amount < 0:
            return None, f"Linha {linha_numero}: receita com valor negativo; revisar classificação."

        return {
            "descricao": descricao[:500],
            "tipo": tipo,
            "valor": float(abs(amount)),
            "categoria": str(categoria or "").strip()[:150],
            "data_lancamento": data,
        }, None

    @staticmethod
    def normalizar_financeiro(dados_brutos, formato: str) -> tuple:
        resultados = []
        avisos = []

        linhas_brutas = []
        if formato == "excel":
            if isinstance(dados_brutos, list):
                linhas_brutas = dados_brutos
            else:
                return [], ["Planilha Excel sem registros tabulares."]
        elif formato == "csv":
            linhas = dados_brutos.get("linhas", []) if isinstance(dados_brutos, dict) else []
            separador = dados_brutos.get("separador", ",") if isinstance(dados_brutos, dict) else ","
            if not linhas:
                return [], ["CSV sem cabeçalho ou linhas."]
            try:
                reader = csv.reader(linhas, delimiter=separador)
                cabecalho = [str(c or "").strip() for c in next(reader)]
                linhas_brutas = [
                    dict(zip(cabecalho, row))
                    for row in reader
                    if row and any(str(value).strip() for value in row)
                ]
            except (csv.Error, StopIteration, TypeError) as error:
                return [], [f"CSV inválido: {error}."]
        elif formato in ("pdf", "text", "docx"):
            if isinstance(dados_brutos, list):
                # DOCX tabular: as linhas já chegam como dicionários.
                linhas_brutas = dados_brutos
            else:
                tabelas = dados_brutos.get("tabelas", []) if isinstance(dados_brutos, dict) else []
                for tabela in tabelas:
                    if not tabela or len(tabela) < 2:
                        continue
                    cabecalho = [str(c or "").strip() for c in tabela[0]]
                    for row in tabela[1:]:
                        if row and any(str(value or "").strip() for value in row):
                            linhas_brutas.append(dict(zip(cabecalho, row)))

                if not linhas_brutas and isinstance(dados_brutos, dict):
                    # Fallback textual conservador: exige data, valor e tipo inferível
                    # no histórico. Não transforma automaticamente todo valor positivo em receita.
                    for linha in dados_brutos.get("linhas", []):
                        texto = str(linha or "").strip()
                        valor_match = re.search(r"(?:R\$\s*)?\(?-?\d[\d.,]*\)?-?\s*$", texto)
                        data_match = re.search(
                            r"(?<!\d)(\d{2}[/-]\d{2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2})(?!\d)",
                            texto,
                        )
                        if not valor_match or not data_match:
                            avisos.append("Linha documental ignorada: data ou valor não identificados.")
                            continue
                        descricao = texto[:valor_match.start()].strip()
                        valor = UniversalImporter._valor_financeiro(valor_match.group(0))
                        data = UniversalImporter._data_financeira(data_match.group(1))
                        tipo = UniversalImporter._tipo_financeiro(None, descricao, valor)
                        if not descricao or valor is None or not data or not tipo:
                            avisos.append("Linha documental ignorada: classificação financeira ambígua.")
                            continue
                        if tipo == "receita" and valor < 0:
                            avisos.append("Linha documental ignorada: receita com valor negativo.")
                            continue
                        linhas_brutas.append({
                            "descricao": descricao,
                            "tipo": tipo,
                            "valor": abs(valor),
                            "data_lancamento": data,
                            "categoria": "",
                        })
        else:
            return [], [f"Formato financeiro não suportado: {formato}."]

        for idx, row in enumerate(linhas_brutas, start=2):
            registro, aviso = UniversalImporter._normalizar_linha_financeira(row, idx)
            if registro:
                resultados.append(registro)
            elif aviso:
                avisos.append(aviso)

        if not resultados and not avisos:
            avisos.append("Nenhum lançamento financeiro válido foi reconhecido.")

        logger.info(
            "[Financeiro] Normalização concluída: %s válidos, %s avisos.",
            len(resultados),
            len(avisos),
        )
        return resultados, avisos

    @staticmethod
    def validar_financeiro(movimentacoes: list) -> tuple:
        validas = []
        erros = []
        for idx, item in enumerate(movimentacoes):
            if not item.get('descricao'):
                erros.append(f"Linha {idx+1}: descrição ausente")
                continue
            if item.get('valor', 0) <= 0:
                erros.append(f"Linha {idx+1}: valor inválido ({item.get('valor')})")
                continue
            if item.get('tipo') not in ('receita', 'despesa'):
                erros.append(f"Linha {idx+1}: tipo inválido ({item.get('tipo')})")
                continue
            validas.append(item)
        return validas, erros

    @staticmethod
    def persistir_financeiro(user_id: str, movimentacoes: list) -> dict:
        if not movimentacoes:
            return {"inseridos": 0, "erros": 0}
        try:
            registros = []
            for item in movimentacoes:
                registros.append({
                    "user_id": user_id,
                    "descricao": item["descricao"],
                    "tipo": item["tipo"],
                    "valor": item["valor"],
                    "categoria": item.get("categoria", ""),
                    "data_lancamento": item.get("data_lancamento", datetime.now().strftime("%Y-%m-%d")),
                    "criado_em": datetime.now().isoformat()
                })
            result = supabase.table("movimentacoes").insert(registros).execute()
            if result.data:
                return {"inseridos": len(result.data), "erros": 0}
            else:
                inseridos = 0
                erros = 0
                for item in registros:
                    try:
                        r = supabase.table("movimentacoes").insert(item).execute()
                        if r.data:
                            inseridos += 1
                        else:
                            erros += 1
                    except:
                        erros += 1
                return {"inseridos": inseridos, "erros": erros}
        except Exception as e:
            logger.exception(f"[Financeiro] Erro em lote: {e}")
            inseridos = 0
            erros = 0
            for idx, item in enumerate(movimentacoes):
                try:
                    result = supabase.table("movimentacoes").insert({
                        "user_id": user_id,
                        "descricao": item["descricao"],
                        "tipo": item["tipo"],
                        "valor": item["valor"],
                        "categoria": item.get("categoria", ""),
                        "data_lancamento": item.get("data_lancamento", datetime.now().strftime("%Y-%m-%d")),
                        "criado_em": datetime.now().isoformat()
                    }).execute()
                    if result.data:
                        inseridos += 1
                    else:
                        erros += 1
                        logger.error(f"[Financeiro] Falha ao inserir linha {idx+1}: {item}")
                except Exception as e2:
                    logger.exception(f"[Financeiro] Erro na linha {idx+1}: {item} | Erro: {e2}")
                    erros += 1
            return {"inseridos": inseridos, "erros": erros}

    @staticmethod
    def gerar_auditoria_financeiro(arquivo: str, formato: str, movimentacoes: list, inseridos: int, erros: int) -> dict:
        total_receitas = sum(m['valor'] for m in movimentacoes if m['tipo'] == 'receita')
        total_despesas = sum(m['valor'] for m in movimentacoes if m['tipo'] == 'despesa')
        lucro = total_receitas - total_despesas
        roi = (lucro / total_receitas * 100) if total_receitas > 0 else 0

        return {
            "mensagem": "✅ Dados financeiros importados com sucesso!",
            "arquivo": arquivo,
            "formato": formato.upper(),
            "tamanho": "0 KB",
            "lancamentos_estimados": len(movimentacoes),
            "periodo_inicio": "2026-01-01",
            "periodo_fim": "2026-06-30",
            "documento_tipo": "Planilha Financeira",
            "confianca_documento": 95,
            "indice_implantacao": 85,
            "confiabilidade": 90,
            "qualidade_documento": 88,
            "cobertura_financeira": 80,
            "tempo_processamento": "2s",
            "receitas": sum(1 for m in movimentacoes if m['tipo'] == 'receita'),
            "despesas": sum(1 for m in movimentacoes if m['tipo'] == 'despesa'),
            "categorias": len(set(m.get('categoria', '') for m in movimentacoes)),
            "duplicidades": 0,
            "inconsistencias": erros,
            "confianca_ia": 0,
            "auditoria": {
                "receita_total": total_receitas,
                "despesa_total": total_despesas,
                "lucro": lucro,
                "roi": roi
            },
            "risco": "Baixo" if lucro > 0 else "Alto",
            "oportunidade": "Aumentar margem" if lucro > 0 else "Reduzir custos",
            "centro_custo": "Alimentação",
            "fonte_receita": "Venda de bovinos",
            "recomendacao": "Otimizar custos operacionais.",
            "modulos": {"financeiro": True, "dashboard": True, "views": True, "motor_pi": True},
            "especialistas": ["CFO Inteligente", "Veterinário Digital"],
            "proximas_acoes": ["Abrir Dashboard Financeiro", "Ver recomendações do CFO"],
            "ia_usada": False,
            "inseridos": inseridos,
            "erros": erros
        }

    # --- REBANHO: normalização tabular com valores/datas brasileiros ---
    @staticmethod
    def _numero_operacional(valor):
        if valor is None or str(valor).strip() == "":
            return None
        parsed = UniversalImporter._valor_financeiro(valor)
        return float(parsed) if parsed is not None else None

    @staticmethod
    def normalizar_rebanho(dados_brutos, formato: str) -> tuple:
        resultados = []
        avisos = []
        linhas_brutas = []

        if formato == "csv" and isinstance(dados_brutos, dict):
            linhas = dados_brutos.get("linhas", [])
            separador = dados_brutos.get("separador", ",")
            if not linhas:
                return [], ["CSV do Rebanho sem cabeçalho ou linhas."]
            try:
                reader = csv.reader(linhas, delimiter=separador)
                cabecalho = [str(c or "").strip() for c in next(reader)]
                linhas_brutas = [
                    dict(zip(cabecalho, row))
                    for row in reader
                    if row and any(str(value).strip() for value in row)
                ]
            except (csv.Error, StopIteration, TypeError) as error:
                return [], [f"CSV do Rebanho inválido: {error}."]

        elif formato == "pdf" and isinstance(dados_brutos, dict):
            tabelas = dados_brutos.get("tabelas", [])
            tabela_encontrada = False
            for tabela in tabelas:
                if not tabela or len(tabela) < 2:
                    continue
                cabecalho = [str(c or "").strip() for c in tabela[0]]
                cabecalho_norm = {
                    UniversalImporter._chave_financeira(c)
                    for c in cabecalho
                }
                if not {"brinco", "pesoentrada"}.issubset(cabecalho_norm):
                    continue
                tabela_encontrada = True
                for row in tabela[1:]:
                    if row and any(str(value or "").strip() for value in row):
                        linhas_brutas.append(dict(zip(cabecalho, row)))
            if not tabela_encontrada:
                return [], ["PDF não contém tabela estruturada compatível com Rebanho."]

        elif formato == "docx" and isinstance(dados_brutos, list):
            linhas_brutas = dados_brutos

        elif formato == "excel" and isinstance(dados_brutos, list):
            linhas_brutas = dados_brutos

        else:
            return [], [f"Formato {formato} não possui adaptador de leitura para Rebanho."]

        aliases = {
            "brinco": ("brinco", "tag", "identificacao", "identificador"),
            "lote": ("lote", "loteanimal", "identificacaolote"),
            "sexo": ("sexo", "sex"),
            "raca": ("raca", "racabovina", "breed"),
            "peso_entrada": ("pesoentrada", "pesoinicial", "pesoentradakg", "pesoinicialkg"),
            "peso_atual": ("pesoatual", "pesoatualkg", "peso"),
            "gmd": ("gmd", "ganhomediario", "ganhomediariodiario"),
            "data_vacina": ("datavacina", "ultimavacina", "dataultimavacina"),
            "piquete_atual": ("piqueteatual", "piquete", "pastagematual"),
        }

        def limpar_texto(valor):
            if valor is None:
                return ""
            try:
                if pd.isna(valor):
                    return ""
            except (TypeError, ValueError):
                pass
            return str(valor).strip()

        def obter(campos, nome):
            for alias in aliases[nome]:
                value = campos.get(alias)
                if value is not None and limpar_texto(value) != "":
                    return value
            return None

        for idx, row in enumerate(linhas_brutas, start=2):
            if not isinstance(row, dict):
                avisos.append(f"Linha {idx}: registro do Rebanho em formato inválido.")
                continue

            campos = {
                UniversalImporter._chave_financeira(key): value
                for key, value in row.items()
                if key is not None
            }

            brinco = limpar_texto(obter(campos, "brinco"))
            if not brinco:
                avisos.append(f"Linha {idx}: brinco ausente.")
                continue

            peso_entrada_raw = obter(campos, "peso_entrada")
            peso_entrada = UniversalImporter._numero_operacional(peso_entrada_raw)
            if peso_entrada is None or peso_entrada <= 0:
                avisos.append(f"Linha {idx}: peso de entrada ausente ou inválido para o brinco {brinco}.")
                continue

            peso_atual_raw = obter(campos, "peso_atual")
            peso_atual = UniversalImporter._numero_operacional(peso_atual_raw)
            if peso_atual_raw is not None and peso_atual is None:
                avisos.append(f"Linha {idx}: peso atual inválido para o brinco {brinco}.")
                continue

            gmd_raw = obter(campos, "gmd")
            gmd = UniversalImporter._numero_operacional(gmd_raw)
            if gmd_raw is not None and gmd is None:
                avisos.append(f"Linha {idx}: GMD inválido para o brinco {brinco}.")
                continue

            data_vacina_raw = obter(campos, "data_vacina")
            data_vacina = None
            if limpar_texto(data_vacina_raw):
                data_vacina = UniversalImporter._data_financeira(data_vacina_raw)
                if not data_vacina:
                    avisos.append(f"Linha {idx}: data da vacina inválida para o brinco {brinco}.")
                    continue

            resultados.append({
                "brinco": brinco[:120],
                "lote": limpar_texto(obter(campos, "lote"))[:120],
                "sexo": limpar_texto(obter(campos, "sexo"))[:30],
                "raca": limpar_texto(obter(campos, "raca"))[:120],
                "peso_entrada": peso_entrada,
                "peso_atual": peso_atual,
                "gmd": gmd,
                "data_vacina": data_vacina,
                "piquete_atual": limpar_texto(obter(campos, "piquete_atual"))[:120],
            })

        if not resultados and not avisos:
            avisos.append("Nenhum animal válido foi reconhecido no documento.")

        logger.info(
            "[Rebanho] Normalização concluída: %s animais válidos, %s avisos.",
            len(resultados),
            len(avisos),
        )
        return resultados, avisos

    @staticmethod
    def validar_rebanho(animais: list) -> tuple:
        validos = []
        erros = []
        for idx, animal in enumerate(animais):
            if not animal.get("brinco"):
                erros.append(f"Linha {idx+1}: brinco ausente")
                continue
            if animal.get("peso_entrada", 0) <= 0:
                erros.append(f"Linha {idx+1}: peso_entrada inválido")
                continue
            validos.append(animal)
        return validos, erros

    # 🔥 CORREÇÃO APLICADA AQUI – função persistir_rebanho instrumentada e com .select("*")
    @staticmethod
    def persistir_rebanho(user_id: str, animais: list, trace_id: str = None) -> dict:
        """
        Persiste animais no Supabase e emite ressonâncias do INSERT real.
        Retorna dicionário com 'inseridos', 'erros' e 'detalhes'.
        """
        if not animais:
            return {"inseridos": 0, "erros": 0, "detalhes": []}

        inseridos = 0
        erros = 0
        detalhes = []

        for idx, animal in enumerate(animais):
            if trace_id:
                TraceResonance.emit(
                    trace_id=trace_id,
                    stage="INSERT_INICIO",
                    status="RESONANDO",
                    count=1,
                    data=animal,
                    extra={"index": idx},
                )

            try:
                # 🔥 Correção: usar .select("*") para obter o registro inserido
                result = supabase.table("animais").insert({
                    "user_id": user_id,
                    **animal,
                    "criado_em": datetime.now(timezone.utc).isoformat()
                }).select("*").execute()

                # Se chegou aqui, o INSERT foi aceito (sem exceção)
                inseridos += 1

                if trace_id:
                    TraceResonance.emit(
                        trace_id=trace_id,
                        stage="INSERT_SUCESSO",
                        status="RESONANDO",
                        count=1,
                        data=result.data[0] if result.data else animal,
                        extra={"index": idx, "retorno_supabase": bool(result.data)},
                    )

                detalhes.append({
                    "status": "ok",
                    "animal": animal.get("brinco"),
                    "dados": result.data,
                })

            except Exception as e:
                erros += 1

                if trace_id:
                    TraceResonance.emit(
                        trace_id=trace_id,
                        stage="INSERT_EXCECAO",
                        status="PERSISTENCIA_FALHOU",
                        count=0,
                        data=animal,
                        extra={"index": idx, "erro": str(e)},
                    )

                detalhes.append({
                    "status": "erro",
                    "animal": animal.get("brinco"),
                    "motivo": str(e),
                })

        return {"inseridos": inseridos, "erros": erros, "detalhes": detalhes}

    @staticmethod
    def gerar_auditoria_rebanho(arquivo: str, animais: list, inseridos: int, erros: int) -> dict:
        return {
            "mensagem": "✅ Dados de rebanho importados com sucesso!",
            "arquivo": arquivo,
            "animais_importados": len(animais),
            "inseridos": inseridos,
            "erros": erros,
            "modulos": {"rebanho": True, "dashboard": True, "views": True}
        }

    # --- PASTAGEM (com logs detalhados) ---
    @staticmethod
    def normalizar_pastagem(dados_brutos, formato: str) -> list:
        resultados = []
        if formato == "csv" and isinstance(dados_brutos, dict):
            linhas = dados_brutos.get('linhas', [])
            separador = dados_brutos.get('separador', ',')
            logger.info(f"[Pastagem] CSV recebido: {len(linhas)} linhas, separador='{separador}'")
            if not linhas:
                logger.warning("[Pastagem] CSV vazio")
                return []
            try:
                for i, linha in enumerate(linhas[:3]):
                    logger.info(f"[Pastagem] Linha {i}: {linha}")
                reader = csv.reader(linhas, delimiter=separador)
                cabecalho = [c.strip().lower() for c in next(reader)]
                logger.info(f"[Pastagem] Cabeçalho: {cabecalho}")
                for idx, row in enumerate(reader):
                    if len(row) < len(cabecalho):
                        logger.warning(f"[Pastagem] Linha {idx} ignorada (colunas insuficientes): {row}")
                        continue
                    try:
                        piquete = row[cabecalho.index("piquete")].strip() if "piquete" in cabecalho else ""
                        area_ha = float(row[cabecalho.index("area_ha")].strip() or 0) if "area_ha" in cabecalho else 0
                        if piquete and area_ha > 0:
                            resultados.append({
                                "piquete": piquete,
                                "area_ha": area_ha,
                                "lotacao_ua": float(row[cabecalho.index("lotacao_ua")].strip() or 0) if "lotacao_ua" in cabecalho else 0,
                                "forragem": float(row[cabecalho.index("forragem")].strip() or 0) if "forragem" in cabecalho else 0,
                                "ultimo_manejo": row[cabecalho.index("ultimo_manejo")].strip() if "ultimo_manejo" in cabecalho else ""
                            })
                        else:
                            logger.debug(f"[Pastagem] Linha {idx} ignorada (piquete ou área inválida): {row}")
                    except ValueError as ve:
                        logger.warning(f"[Pastagem] Linha {idx} valor inválido: {row} | Erro: {ve}")
                    except Exception as e:
                        logger.exception(f"[Pastagem] Linha {idx} erro: {row} | Erro: {e}")
                logger.info(f"[Pastagem] Extraídos {len(resultados)} pastagens válidas")
            except Exception as e:
                logger.exception(f"[Pastagem] Erro ao processar CSV: {e}")
        else:
            for row in dados_brutos:
                try:
                    piquete = str(row.get("piquete") or "").strip()
                    area_ha = float(row.get("area_ha") or 0)
                    if piquete and area_ha > 0:
                        resultados.append({
                            "piquete": piquete,
                            "area_ha": area_ha,
                            "lotacao_ua": float(row.get("lotacao_ua") or 0),
                            "forragem": float(row.get("forragem") or 0),
                            "ultimo_manejo": str(row.get("ultimo_manejo") or "")
                        })
                except Exception as e:
                    logger.exception(f"[Pastagem] Erro na linha: {e}")
            logger.info(f"[Pastagem] Extraídos {len(resultados)} pastagens (Excel/PDF)")
        return resultados

    @staticmethod
    def validar_pastagem(pastagens: list) -> tuple:
        validos = []
        erros = []
        for idx, p in enumerate(pastagens):
            if not p.get("piquete"):
                erros.append(f"Linha {idx+1}: piquete ausente")
                continue
            if p.get("area_ha", 0) <= 0:
                erros.append(f"Linha {idx+1}: area_ha inválido")
                continue
            validos.append(p)
        return validos, erros

    @staticmethod
    def persistir_pastagem(user_id: str, pastagens: list) -> dict:
        if not pastagens:
            return {"inseridos": 0, "erros": 0}
        inseridos = 0
        for p in pastagens:
            try:
                supabase.table("pastagens").insert({
                    "user_id": user_id,
                    **p,
                    "criado_em": datetime.now().isoformat()
                }).execute()
                inseridos += 1
            except Exception as e:
                logger.exception(f"[Pastagem] Erro ao inserir pastagem: {e}")
        return {"inseridos": inseridos, "erros": len(pastagens) - inseridos}

    @staticmethod
    def gerar_auditoria_pastagem(arquivo: str, pastagens: list, inseridos: int, erros: int) -> dict:
        return {
            "mensagem": "✅ Dados de pastagem importados com sucesso!",
            "arquivo": arquivo,
            "pastagens_importadas": len(pastagens),
            "inseridos": inseridos,
            "erros": erros,
            "modulos": {"pastagem": True, "dashboard": True, "views": True}
        }

    # --- ENGORDA (com logs detalhados) ---
    @staticmethod
    def normalizar_engorda(dados_brutos, formato: str) -> list:
        resultados = []
        if formato == "csv" and isinstance(dados_brutos, dict):
            linhas = dados_brutos.get('linhas', [])
            separador = dados_brutos.get('separador', ',')
            logger.info(f"[Engorda] CSV recebido: {len(linhas)} linhas, separador='{separador}'")
            if not linhas:
                logger.warning("[Engorda] CSV vazio")
                return []
            try:
                for i, linha in enumerate(linhas[:3]):
                    logger.info(f"[Engorda] Linha {i}: {linha}")
                reader = csv.reader(linhas, delimiter=separador)
                cabecalho = [c.strip().lower() for c in next(reader)]
                logger.info(f"[Engorda] Cabeçalho: {cabecalho}")
                for idx, row in enumerate(reader):
                    if len(row) < len(cabecalho):
                        logger.warning(f"[Engorda] Linha {idx} ignorada (colunas insuficientes): {row}")
                        continue
                    try:
                        lote = row[cabecalho.index("lote")].strip() if "lote" in cabecalho else ""
                        peso_inicial = float(row[cabecalho.index("peso_inicial")].strip() or 0) if "peso_inicial" in cabecalho else 0
                        if lote and peso_inicial > 0:
                            resultados.append({
                                "lote": lote,
                                "peso_inicial": peso_inicial,
                                "peso_atual": float(row[cabecalho.index("peso_atual")].strip() or 0) if "peso_atual" in cabecalho else 0,
                                "gmd": float(row[cabecalho.index("gmd")].strip() or 0) if "gmd" in cabecalho else 0,
                                "dias_cocho": int(row[cabecalho.index("dias_cocho")].strip() or 0) if "dias_cocho" in cabecalho else 0,
                                "conversao": float(row[cabecalho.index("conversao")].strip() or 0) if "conversao" in cabecalho else 0,
                                "status": row[cabecalho.index("status")].strip() if "status" in cabecalho else "ativo"
                            })
                        else:
                            logger.debug(f"[Engorda] Linha {idx} ignorada (lote ou peso inicial inválido): {row}")
                    except ValueError as ve:
                        logger.warning(f"[Engorda] Linha {idx} valor inválido: {row} | Erro: {ve}")
                    except Exception as e:
                        logger.exception(f"[Engorda] Linha {idx} erro: {row} | Erro: {e}")
                logger.info(f"[Engorda] Extraídos {len(resultados)} lotes válidos")
            except Exception as e:
                logger.exception(f"[Engorda] Erro ao processar CSV: {e}")
        else:
            for row in dados_brutos:
                try:
                    lote = str(row.get("lote") or "").strip()
                    peso_inicial = float(row.get("peso_inicial") or 0)
                    if lote and peso_inicial > 0:
                        resultados.append({
                            "lote": lote,
                            "peso_inicial": peso_inicial,
                            "peso_atual": float(row.get("peso_atual") or 0),
                            "gmd": float(row.get("gmd") or 0),
                            "dias_cocho": int(row.get("dias_cocho") or 0),
                            "conversao": float(row.get("conversao") or 0),
                            "status": str(row.get("status") or "ativo").strip()
                        })
                except Exception as e:
                    logger.exception(f"[Engorda] Erro na linha: {e}")
            logger.info(f"[Engorda] Extraídos {len(resultados)} lotes (Excel/PDF)")
        return resultados

    @staticmethod
    def validar_engorda(lotes: list) -> tuple:
        validos = []
        erros = []
        for idx, l in enumerate(lotes):
            if not l.get("lote"):
                erros.append(f"Linha {idx+1}: lote ausente")
                continue
            if l.get("peso_inicial", 0) <= 0:
                erros.append(f"Linha {idx+1}: peso_inicial inválido")
                continue
            validos.append(l)
        return validos, erros

    @staticmethod
    def persistir_engorda(user_id: str, lotes: list) -> dict:
        if not lotes:
            return {"inseridos": 0, "erros": 0}
        inseridos = 0
        for l in lotes:
            try:
                supabase.table("lotes_engorda").insert({
                    "user_id": user_id,
                    **l,
                    "criado_em": datetime.now().isoformat()
                }).execute()
                inseridos += 1
            except Exception as e:
                logger.exception(f"[Engorda] Erro ao inserir lote: {e}")
        return {"inseridos": inseridos, "erros": len(lotes) - inseridos}

    @staticmethod
    def gerar_auditoria_engorda(arquivo: str, lotes: list, inseridos: int, erros: int) -> dict:
        return {
            "mensagem": "✅ Dados de engorda importados com sucesso!",
            "arquivo": arquivo,
            "lotes_importados": len(lotes),
            "inseridos": inseridos,
            "erros": erros,
            "modulos": {"engorda": True, "dashboard": True, "views": True}
        }

    # ============================================================
    # 🧠 INFERÊNCIA AUTOMÁTICA DE TIPO
    # ============================================================
    @staticmethod
    def inferir_tipo(dados_brutos, formato: str) -> str:
        """
        Analisa o cabeçalho do arquivo e infere o módulo correto.
        Retorna: 'financeiro', 'rebanho', 'pastagem' ou 'engorda'.
        """
        cabecalho = []
        if formato == "csv":
            if isinstance(dados_brutos, dict) and dados_brutos.get("linhas"):
                linhas = dados_brutos["linhas"]
                separador = dados_brutos.get("separador", ",")
                cabecalho = [c.strip().lower() for c in linhas[0].split(separador)]
        elif formato == "excel":
            if isinstance(dados_brutos, list) and dados_brutos:
                cabecalho = [c.lower() for c in dados_brutos[0].keys()]
        else:
            return "financeiro"

        colunas = set(cabecalho)

        # Ordem de verificação evita sobreposição
        if {"brinco", "lote", "sexo", "raca", "peso_entrada"}.issubset(colunas):
            return "rebanho"
        if {"piquete", "area_ha", "lotacao_ua", "forragem"}.issubset(colunas):
            return "pastagem"
        if {"lote", "peso_inicial", "peso_atual", "gmd"}.issubset(colunas):
            return "engorda"
        return "financeiro"

# =========================================================
# ENDPOINT DE IMPORTAÇÃO – MULTI-TIPO (COM INFERÊNCIA AUTOMÁTICA)
# =========================================================
@app.post("/api/importar/arquivo")
async def importar_arquivo(
    file: UploadFile = File(...),
    user_id: str = Form(...),
    tipo: str = Form("auto"),
    plano: str = Form("starter"),
    beneficios: str = Form(...),
    nivel: int = Form(1),
    x_pi_internal_token: str | None = Header(default=None),
):
    expected_token = (
        os.getenv("MOTOR_PI_INTERNAL_TOKEN")
        or os.getenv("ESR_INTERNAL_TOKEN")
    )

    if not expected_token:
        return JSONResponse(
            {"error": "Autenticação interna do Motor π não configurada."},
            status_code=503,
        )

    if not x_pi_internal_token or not secrets.compare_digest(
        x_pi_internal_token,
        expected_token,
    ):
        return JSONResponse(
            {"error": "Autenticação interna inválida."},
            status_code=401,
        )

    try:
        user_id = str(uuid.UUID(user_id))
    except (ValueError, TypeError, AttributeError):
        return JSONResponse(
            {"error": "Identidade de usuário inválida."},
            status_code=400,
        )

    tipo = (tipo or "auto").strip().lower()
    if tipo not in {"auto", "financeiro", "rebanho", "pastagem", "engorda"}:
        return JSONResponse(
            {"error": "Tipo de importação inválido."},
            status_code=400,
        )

    try:
        beneficios_data = json.loads(beneficios)
    except (json.JSONDecodeError, TypeError):
        return JSONResponse(
            {"error": "Benefícios de acesso inválidos."},
            status_code=400,
        )

    if not isinstance(beneficios_data, dict) or nivel < 1:
        return JSONResponse(
            {"error": "Contexto de autorização inválido."},
            status_code=400,
        )

    # === RESONÂNCIA: trace_id único para este upload ===
    trace_id = f"TRACE-{tipo.upper()}-{uuid.uuid4().hex[:8]}"
    request_id = uuid.uuid4().hex[:8]
    start_time = time.time()

    logger.info("=" * 60)
    logger.info(f"[{request_id}] 🚀 INÍCIO – Importador Universal com Ω")
    logger.info(f"[{request_id}] 📁 Arquivo: {file.filename}")
    logger.info(f"[{request_id}] 👤 User: {user_id}")
    logger.info(f"[{request_id}] 🏷️ Tipo recebido: {tipo}")
    logger.info(f"[{request_id}] 🔬 Trace: {trace_id}")
    logger.info("=" * 60)

    # RESONÂNCIA: UPLOAD
    TraceResonance.emit(
        trace_id=trace_id,
        stage="UPLOAD",
        status="RESONANDO",
        count=1,
        extra={
            "arquivo": file.filename,
            "tipo": tipo,
            "user_id": user_id,
        },
    )

    try:
        conteudo = await file.read()
        tamanho = len(conteudo)
        if tamanho == 0:
            return JSONResponse({"error": "Arquivo vazio", "request_id": request_id}, status_code=400)
        if tamanho > UniversalImporter.MAX_FILE_SIZE:
            return JSONResponse({"error": "Arquivo excede limite de 50MB", "request_id": request_id}, status_code=413)

        info = UniversalImporter.detectar(file.filename, conteudo)
        if info["formato"] == "unknown" or not info.get("valido"):
            return JSONResponse({"error": "Formato não reconhecido", "request_id": request_id}, status_code=400)

        # Mantém a restrição já exibida no componente: PDF a partir do Profissional.
        if info["formato"] == "pdf" and nivel < 2:
            return JSONResponse(
                {"error": "Importação de PDF não disponível neste nível."},
                status_code=403,
            )

        engine = info.get("engine")
        dados_brutos = UniversalImporter.ler(conteudo, info["formato"], engine=engine)
        if not dados_brutos:
            return JSONResponse({"error": "Nenhum dado encontrado.", "request_id": request_id}, status_code=400)

        # RESONÂNCIA: EXTRAÇÃO – conta registros reais
        quantidade_extraida = 0
        if isinstance(dados_brutos, list):
            quantidade_extraida = len(dados_brutos)
        elif isinstance(dados_brutos, dict) and info["formato"] in ("pdf", "docx"):
            tabelas = dados_brutos.get("tabelas", [])
            for tabela in tabelas:
                if tabela and len(tabela) > 1:
                    quantidade_extraida += len(tabela) - 1  # exclui cabeçalho
            if quantidade_extraida == 0 and info["formato"] == "docx":
                quantidade_extraida = len(dados_brutos.get("linhas", []))
        elif isinstance(dados_brutos, dict):
            linhas = dados_brutos.get("linhas", [])
            quantidade_extraida = (
                max(0, len(linhas) - 1)
                if info["formato"] == "csv"
                else len(linhas)
            )

        TraceResonance.emit(
            trace_id=trace_id,
            stage="EXTRACAO",
            status="RESONANDO",
            count=quantidade_extraida,
            data=dados_brutos,
        )

        # ========== CAMADA Ω ==========
        kernel = OmegaKernel()
        kernel.boot()
        resultado_omega = kernel.processar(
            user_id=user_id,
            conteudo=conteudo,
            formato=info["formato"],
            filename=file.filename,
            dados_brutos=dados_brutos,
            tipo=tipo,  # "auto" continua acionando o TypeInferenceMotor existente
            beneficios=beneficios_data,
        )

        # PersistenceMotor bloqueia o INSERT se o módulo identificado
        # não estiver incluído nos benefícios autenticados pelo gateway.
        if kernel.center.read("persistence.status") == "blocked":
            tipo_bloqueado = kernel.center.read("tipo", "desconhecido")
            return JSONResponse(
                {
                    "error": "O plano não inclui importação para o módulo identificado.",
                    "module": tipo_bloqueado,
                },
                status_code=403,
            )

        facts = resultado_omega["facts"]
        tipo_final = facts.get("tipo", {}).get("value", "unknown")
        inseridos = facts.get("inseridos", {}).get("value", 0)
        erros = facts.get("erros", {}).get("value", 0)
        proj = resultado_omega["projection"]

        if tipo_final == "unknown":
            return JSONResponse(
                {
                    "ok": False,
                    "status": "type_unresolved",
                    "error": "O formato foi lido, mas o módulo de destino não pôde ser identificado com segurança. Selecione Financeiro ou Rebanho manualmente e confira os cabeçalhos.",
                    "arquivo": file.filename,
                    "formato": info["formato"].upper(),
                    "avisos_normalizacao": kernel.center.read("normalization.errors", []) or [],
                    "trace_id": trace_id,
                },
                status_code=422,
            )

        # O retorno só é considerado concluído depois de confirmar
        # canonicalização e persistência efetiva.
        canonical = kernel.center.read("canonical_model") or []
        persistence_status = kernel.center.read("persistence.status", "pending")
        normalization_warnings = kernel.center.read("normalization.errors", []) or []
        validation_errors = kernel.center.read("validation.errors", []) or []
        persistence_errors = kernel.center.read("persistence.errors", []) or []
        novos_confirmados = int(kernel.center.read("persistence.novos_confirmados", 0) or 0)
        ja_existiam = int(kernel.center.read("persistence.reutilizados", 0) or 0)

        if persistence_status == "adapter_required":
            return JSONResponse(
                {
                    "ok": False,
                    "status": "adapter_required",
                    "module": tipo_final,
                    "error": kernel.center.read(
                        "persistence.block_reason",
                        "O módulo exige um adaptador oficial ainda não homologado. Nenhum dado foi gravado.",
                    ),
                    "inseridos": 0,
                    "erros": len(canonical),
                    "trace_id": trace_id,
                },
                status_code=409,
            )

        if persistence_status == "unknown":
            return JSONResponse(
                {
                    "ok": False,
                    "status": "unknown",
                    "error": "O Motor π não conseguiu confirmar o resultado completo no Supabase. Parte ou todo o lote pode ter sido gravado; consulte o módulo antes de reenviar o arquivo.",
                    "possibly_persisted": True,
                    "reenvio_automatico": False,
                    "inseridos": inseridos,
                    "novos_confirmados": novos_confirmados,
                    "ja_existiam": ja_existiam,
                    "erros": erros,
                    "erros_validacao": validation_errors + persistence_errors,
                    "trace_id": trace_id,
                },
                status_code=503,
            )

        if not canonical:
            return JSONResponse(
                {
                    "ok": False,
                    "status": "not_normalized",
                    "error": "Nenhum lançamento válido foi reconhecido. Revise datas, valores, descrições e a classificação de receitas/despesas.",
                    "arquivo": file.filename,
                    "formato": info["formato"].upper(),
                    "linhas_extraidas": quantidade_extraida,
                    "avisos_normalizacao": normalization_warnings,
                    "trace_id": trace_id,
                },
                status_code=422,
            )

        if persistence_status not in {"done", "partial"} or inseridos <= 0:
            return JSONResponse(
                {
                    "ok": False,
                    "status": "not_persisted",
                    "error": "A persistência não foi confirmada pelo Supabase. Nenhuma importação foi declarada como concluída.",
                    "inseridos": inseridos,
                    "erros": erros,
                    "total_validado": len(canonical),
                    "persistence_status": persistence_status,
                    "trace_id": trace_id,
                },
                status_code=422,
            )

        if erros > 0 or inseridos != len(canonical):
            return JSONResponse(
                {
                    "ok": False,
                    "status": "partial",
                    "error": f"Importação parcial: {inseridos} de {len(canonical)} registros confirmados. Não reenvie o arquivo sem revisar os registros já gravados.",
                    "module": tipo_final,
                    "inseridos": inseridos,
                    "novos_confirmados": novos_confirmados,
                    "ja_existiam": ja_existiam,
                    "erros": erros,
                    "total_validado": len(canonical),
                    "persistence_status": persistence_status,
                    "avisos_normalizacao": normalization_warnings,
                    "erros_validacao": validation_errors + persistence_errors,
                    "trace_id": trace_id,
                },
                status_code=207,
            )

        # RESONÂNCIA: NORMALIZAÇÃO
        TraceResonance.emit(
            trace_id=trace_id,
            stage="NORMALIZACAO",
            status="RESONANDO",
            count=len(canonical),
            data=canonical,
        )

        # RESONÂNCIA: CANONICAL MODEL
        TraceResonance.emit(
            trace_id=trace_id,
            stage="CANONICAL_MODEL",
            status="RESONANDO",
            count=len(canonical),
            data=canonical,
        )

        # RESONÂNCIA: PERSISTÊNCIA RESULTADO
        TraceResonance.emit(
            trace_id=trace_id,
            stage="PERSISTENCIA_RESULTADO",
            status="PERSISTENCIA_OK",
            count=inseridos,
            extra={"erros": erros, "total_enviado": len(canonical)},
        )

        elapsed = round(time.time() - start_time, 2)
        validation_score = float(kernel.center.read("validation.score", 0.0) or 0.0)
        validation_percent = round(max(0.0, min(1.0, validation_score)) * 100, 2)
        persisted_percent = round((inseridos / len(canonical)) * 100, 2) if canonical else 0

        datas = sorted(
            str(row.get("data_lancamento"))
            for row in canonical
            if row.get("data_lancamento")
        )

        centavo = Decimal("0.01")
        zero = Decimal("0.00")

        def decimal_financeiro(value):
            try:
                amount = Decimal(str(value if value is not None else "0"))
                if not amount.is_finite():
                    return zero
                return amount.quantize(centavo, rounding=ROUND_HALF_UP)
            except (InvalidOperation, TypeError, ValueError):
                return zero

        def decimal_operacional(value, permitir_negativo=False):
            if value is None or str(value).strip() == "":
                return None
            try:
                amount = Decimal(str(value))
                if not amount.is_finite() or (amount < 0 and not permitir_negativo):
                    return None
                return amount
            except (InvalidOperation, TypeError, ValueError):
                return None

        def numero_json(value, casas=2):
            if value is None:
                return None
            quant = Decimal("1").scaleb(-casas)
            return float(value.quantize(quant, rounding=ROUND_HALF_UP))

        total_receitas_decimal = sum(
            (
                decimal_financeiro(row.get("valor"))
                for row in canonical
                if row.get("tipo") == "receita"
            ),
            zero,
        ) if tipo_final == "financeiro" else zero

        total_despesas_decimal = sum(
            (
                decimal_financeiro(row.get("valor"))
                for row in canonical
                if row.get("tipo") == "despesa"
            ),
            zero,
        ) if tipo_final == "financeiro" else zero

        resultado_decimal = total_receitas_decimal - total_despesas_decimal
        margem_decimal = (
            (resultado_decimal / total_receitas_decimal * Decimal("100")).quantize(
                centavo, rounding=ROUND_HALF_UP
            )
            if total_receitas_decimal > 0 else None
        )
        resultado_sobre_despesas_decimal = (
            (resultado_decimal / total_despesas_decimal * Decimal("100")).quantize(
                centavo, rounding=ROUND_HALF_UP
            )
            if total_despesas_decimal > 0 else None
        )

        # Mantém os campos numéricos já consumidos pela interface.
        total_receitas = float(total_receitas_decimal)
        total_despesas = float(total_despesas_decimal)
        resultado_financeiro = float(resultado_decimal)
        roi = numero_json(resultado_sobre_despesas_decimal)

        categorias = {}
        despesas_por_categoria = {}
        receitas_por_categoria = {}
        analise_operacional = None

        if tipo_final == "financeiro":
            monthly = {}
            category_totals = {}

            for row in canonical:
                tipo_lancamento = row.get("tipo")
                valor_decimal = decimal_financeiro(row.get("valor"))
                categoria = str(row.get("categoria") or "").strip()

                if categoria:
                    categorias[categoria] = categorias.get(categoria, zero) + valor_decimal
                    if tipo_lancamento == "despesa":
                        despesas_por_categoria[categoria] = (
                            despesas_por_categoria.get(categoria, zero) + valor_decimal
                        )
                    elif tipo_lancamento == "receita":
                        receitas_por_categoria[categoria] = (
                            receitas_por_categoria.get(categoria, zero) + valor_decimal
                        )

                if tipo_lancamento in ("receita", "despesa") and categoria:
                    key = (tipo_lancamento, categoria)
                    category_totals[key] = category_totals.get(key, {"valor": zero, "quantidade": 0})
                    category_totals[key]["valor"] += valor_decimal
                    category_totals[key]["quantidade"] += 1

                data_lancamento = str(row.get("data_lancamento") or "")
                if re.match(r"^\d{4}-\d{2}-\d{2}$", data_lancamento):
                    mes = data_lancamento[:7]
                    item_mes = monthly.setdefault(
                        mes,
                        {"receitas": zero, "despesas": zero, "quantidade": 0},
                    )
                    if tipo_lancamento == "receita":
                        item_mes["receitas"] += valor_decimal
                    elif tipo_lancamento == "despesa":
                        item_mes["despesas"] += valor_decimal
                    item_mes["quantidade"] += 1

            mensal = []
            acumulado = zero
            for mes, valores_mes in sorted(monthly.items()):
                resultado_mes = valores_mes["receitas"] - valores_mes["despesas"]
                acumulado += resultado_mes
                mensal.append({
                    "mes": mes,
                    "receitas": numero_json(valores_mes["receitas"]),
                    "despesas": numero_json(valores_mes["despesas"]),
                    "resultado": numero_json(resultado_mes),
                    "acumulado": numero_json(acumulado),
                    "lancamentos": valores_mes["quantidade"],
                })

            categorias_analiticas = []
            for (natureza, nome_categoria), valores_categoria in sorted(
                category_totals.items(),
                key=lambda item: (item[0][0], -item[1]["valor"]),
            ):
                base = (
                    total_receitas_decimal
                    if natureza == "receita"
                    else total_despesas_decimal
                )
                percentual = (
                    (valores_categoria["valor"] / base * Decimal("100")).quantize(
                        centavo, rounding=ROUND_HALF_UP
                    )
                    if base > 0 else None
                )
                categorias_analiticas.append({
                    "tipo": natureza,
                    "categoria": nome_categoria,
                    "valor": numero_json(valores_categoria["valor"]),
                    "percentual_do_tipo": numero_json(percentual),
                    "lancamentos": valores_categoria["quantidade"],
                })

            analise_operacional = {
                "tipo": "financeiro",
                "metodo_precisao": "Decimal com arredondamento HALF_UP a centavos",
                "metricas": {
                    "receita_total": numero_json(total_receitas_decimal),
                    "despesa_total": numero_json(total_despesas_decimal),
                    "resultado": numero_json(resultado_decimal),
                    "margem_percentual": numero_json(margem_decimal),
                    "resultado_sobre_despesas_percentual": numero_json(
                        resultado_sobre_despesas_decimal
                    ),
                    "quantidade_lancamentos": len(canonical),
                    "quantidade_receitas": sum(1 for row in canonical if row.get("tipo") == "receita"),
                    "quantidade_despesas": sum(1 for row in canonical if row.get("tipo") == "despesa"),
                },
                "mensal": mensal,
                "categorias": categorias_analiticas,
                "cobertura_categoria_percentual": (
                    round(
                        sum(1 for row in canonical if str(row.get("categoria") or "").strip())
                        / len(canonical) * 100,
                        2,
                    )
                    if canonical else 0
                ),
            }

        elif tipo_final == "rebanho":
            pesos_entrada = [
                value for value in
                (decimal_operacional(row.get("peso_entrada")) for row in canonical)
                if value is not None
            ]
            pesos_atuais = [
                value for value in
                (decimal_operacional(row.get("peso_atual")) for row in canonical)
                if value is not None
            ]
            # GMD negativo é válido: representa perda média diária de peso.
            gmd_informados = [
                value for value in
                (decimal_operacional(row.get("gmd"), permitir_negativo=True) for row in canonical)
                if value is not None
            ]

            def media_decimal(values, casas=2):
                if not values:
                    return None
                quant = Decimal("1").scaleb(-casas)
                return (sum(values, Decimal("0")) / Decimal(len(values))).quantize(
                    quant, rounding=ROUND_HALF_UP
                )

            def distribuicao(campo):
                grupos = {}
                for row in canonical:
                    chave = str(row.get(campo) or "(Não informado)").strip()
                    grupos[chave] = grupos.get(chave, 0) + 1
                return [
                    {"categoria": chave, "quantidade": quantidade}
                    for chave, quantidade in sorted(
                        grupos.items(), key=lambda item: (-item[1], item[0])
                    )
                ]

            analise_operacional = {
                "tipo": "rebanho",
                "resumo": {
                    "animais": len(canonical),
                    "com_peso_entrada": len(pesos_entrada),
                    "peso_entrada_medio_kg": numero_json(media_decimal(pesos_entrada)),
                    "com_peso_atual": len(pesos_atuais),
                    "peso_atual_medio_kg": numero_json(media_decimal(pesos_atuais)),
                    "peso_atual_total_informado_kg": numero_json(sum(pesos_atuais, Decimal("0"))),
                    "com_gmd_informado": len(gmd_informados),
                    "gmd_medio_informado_kg_dia": numero_json(media_decimal(gmd_informados, casas=3), casas=3),
                    "gmd_calculado": False,
                },
                "distribuicao": {
                    "lote": distribuicao("lote"),
                    "raca": distribuicao("raca"),
                    "sexo": distribuicao("sexo"),
                },
                "criterio": "Médias calculadas somente sobre campos existentes; GMD não é inferido sem datas de pesagem.",
            }

        centro_custo = "Não identificado"
        fonte_receita = "Não identificada"
        if tipo_final == "financeiro":
            if despesas_por_categoria:
                centro_custo = max(despesas_por_categoria, key=despesas_por_categoria.get)
            if receitas_por_categoria:
                fonte_receita = max(receitas_por_categoria, key=receitas_por_categoria.get)

        qualidade_extracao = (
            round(min(100.0, (len(canonical) / quantidade_extraida) * 100), 2)
            if quantidade_extraida > 0 else None
        )
        cobertura_categoria = (
            round(sum(1 for row in canonical if str(row.get("categoria") or "").strip()) / len(canonical) * 100, 2)
            if canonical and tipo_final == "financeiro" else None
        )

        if tipo_final == "financeiro":
            if resultado_financeiro < 0:
                risco = "Resultado negativo nos registros importados"
                recomendacao = "Revisar despesas e confirmar a classificação dos lançamentos antes de tomar decisões."
            elif margem_decimal is not None and margem_decimal < Decimal("10.00"):
                risco = "Margem inferior a 10% nos registros importados"
                recomendacao = "Revisar a composição de receitas e custos; o cálculo considera somente os registros deste arquivo."
            else:
                risco = "Resultado positivo nos registros importados"
                recomendacao = "Conferir a conciliação com extratos e documentos de origem antes de usar os indicadores."
        else:
            risco = "Não avaliado para este módulo"
            recomendacao = "Revise os registros importados no dashboard do módulo."

        modulo_destino = {
            "financeiro": "financeiro",
            "rebanho": "rebanho",
            "pastagem": "pastagem",
            "engorda": "engorda",
        }.get(tipo_final, "desconhecido")

        relatorio = {
            "ok": True,
            "status": "completed",
            "mensagem": f"✅ {inseridos} registros de {tipo_final} persistidos e confirmados.",
            "arquivo": file.filename,
            "formato": info["formato"].upper(),
            "tamanho": f"{tamanho} bytes",
            "planilhas_encontradas": 1 if info["formato"] == "excel" else 0,
            "lancamentos_estimados": len(canonical),
            "periodo_inicio": datas[0] if datas else "Não informado",
            "periodo_fim": datas[-1] if datas else "Não informado",
            "documento_tipo": f"Dados de {tipo_final}",
            "modulo_importado": tipo_final,
            "confianca_documento": validation_percent,
            "indice_implantacao": persisted_percent,
            "confiabilidade": validation_percent,
            "qualidade_documento": qualidade_extracao if qualidade_extracao is not None else 0,
            "cobertura_financeira": cobertura_categoria if cobertura_categoria is not None else 0,
            "tempo_processamento": f"{elapsed}s",
            "receitas": sum(1 for row in canonical if row.get("tipo") == "receita") if tipo_final == "financeiro" else 0,
            "despesas": sum(1 for row in canonical if row.get("tipo") == "despesa") if tipo_final == "financeiro" else 0,
            "categorias": len(categorias),
            "duplicidades": None,
            "duplicidades_verificadas": False,
            "inconsistencia": len(normalization_warnings) + len(validation_errors),
            "avisos_normalizacao": normalization_warnings,
            "erros_validacao": validation_errors,
            "confianca_ia": 0,
            "auditoria": {
                "receita_total": round(total_receitas, 2),
                "despesa_total": round(total_despesas, 2),
                "lucro": round(resultado_financeiro, 2),
                "roi": roi,
                "margem": numero_json(margem_decimal),
                "resultado_sobre_despesas_percentual": roi,
            },
            "analise_operacional": analise_operacional,
            "risco": risco,
            "oportunidade": "Não calculada por este importador",
            "centro_custo": centro_custo,
            "fonte_receita": fonte_receita,
            "recomendacao": recomendacao,
            "modulos": {
                "financeiro": tipo_final == "financeiro",
                "dashboard": tipo_final == "financeiro",
                "views": tipo_final == "financeiro",
                "motor_pi": True,
                "linha_tempo": False,
                "planilha_operacional": False,
                "especialistas": False,
            },
            "especialistas": [],
            "proximas_acoes": [
                {
                    "financeiro": "Abrir Dashboard Financeiro",
                    "rebanho": "Abrir Dashboard Rebanho",
                    "pastagem": "Abrir Dashboard Pastagem",
                    "engorda": "Abrir Dashboard Engorda",
                }.get(tipo_final, "Revisar registros importados")
            ],
            "ia_usada": False,
            "inseridos": inseridos,
            "novos_confirmados": novos_confirmados,
            "ja_existiam": ja_existiam,
            "idempotencia_verificada": True,
            "erros": erros,
            "erros_validacao": validation_errors + persistence_errors,
            "persistence_status": persistence_status,
            "projection": proj,
            "trace_id": trace_id,
            "ressonancia": {
                "upload": 1,
                "extracao": quantidade_extraida,
                "normalizacao": len(canonical),
                "canonical_model": len(canonical),
                "persistencia_real": inseridos,
                "erros": erros,
            },
        }

        logger.info(f"[{request_id}] ✅ Processamento Ω concluído em {elapsed}s")
        return JSONResponse(relatorio)

    except Exception as e:
        logger.exception(f"[{request_id}] 💥 ERRO: {e}")
        return JSONResponse({"error": "Falha interna no processamento", "request_id": request_id}, status_code=500)


# =========================================================
# ROTAS ORIGINAIS – DASHBOARD DTO
# =========================================================
@app.get("/api/pi/dashboard/{user_id}")
async def get_dashboard(user_id: str):
    try:
        dto = await gerar_dashboard_dto(user_id)
        return dto
    except Exception as e:
        logger.error(f"Dashboard DTO error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# =========================================================
# ROTAS ORIGINAIS – CFO, PASTAGEM, CLIMA, REBANHO, PAI AI
# =========================================================
@app.post("/cfo/analisar")
def analisar_cfo(payload: dict):
    try:
        receitas = payload.get("receitas", [])
        despesas = payload.get("despesas", [])
        if receitas or despesas:
            receita_total = sum(receitas)
            despesa_total = sum(despesas)
            lucro = receita_total - despesa_total
            risco = "baixo" if lucro >= 0 else "alto"
            advisory = ["Operação estabilizada.", "Fluxo estrutural positivo."]
            diagnostico = {"receita": receita_total, "despesa": despesa_total, "lucro": lucro, "risco": risco, "advisory": advisory}
        else:
            diagnostico = calcular_risco(payload)
        return {"ok": True, "runtime": "CFO_RUNTIME_AI", "diagnostico": diagnostico, "advisory": diagnostico.get("advisory", [])}
    except Exception as e:
        return {"ok": False, "runtime": "CFO_RUNTIME_AI", "runtime_status": "ERROR"}

@app.post("/pastagem/analisar")
def analisar_pastagem_ai(payload: dict):
    diagnostico = analisar_pastagem(payload)
    return {"runtime": "PASTAGEM_COGNITIVE_ENGINE", "diagnostico": diagnostico, "advisory": diagnostico.get("advisory", [])}

@app.post("/clima/analisar")
def analisar_clima_ai(payload: dict):
    diagnostico = analisar_clima(payload)
    return {"runtime": "CLIMATE_RUNTIME_ENGINE", "diagnostico": diagnostico, "advisory": diagnostico.get("advisory", [])}

@app.post("/rebanho/analisar")
def analisar_rebanho_ai(payload: dict):
    diagnostico = correlacionar_rebanho(payload)
    return {"runtime": "REBANHO_COGNITIVE_ENGINE", "diagnostico": diagnostico, "advisory": diagnostico.get("advisory", [])}

@app.post("/pai-ai/analisar")
def analisar_pai_ai(payload: dict):
    diagnostico = correlacionar_global(payload)
    return {
        "runtime": "PAI_AI_CORE",
        "governanca": diagnostico.get("governanca", "ESTAVEL"),
        "score_pi": diagnostico.get("score_pi", 0),
        "risco_global": diagnostico.get("risco_global", "BAIXO"),
        "decisao": diagnostico.get("decisao", ""),
        "advisory": diagnostico.get("advisory", []),
        "master_runtime": "ATIVO"
    }

# =========================================================
# ROTAS ORIGINAIS – RELATÓRIOS
# =========================================================
@app.get("/api/reports/pdf/{user_id}")
async def download_pdf(user_id: str):
    try:
        dto = await gerar_dashboard_dto(user_id)
        pdf_bytes = gerar_pdf(dto)
        return Response(content=pdf_bytes, media_type="application/pdf",
                        headers={"Content-Disposition": f"attachment; filename=dashboard_{user_id}.pdf"})
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/reports/excel/{user_id}")
async def download_excel(user_id: str):
    try:
        dto = await gerar_dashboard_dto(user_id)
        excel_bytes = gerar_excel(dto)
        return Response(content=excel_bytes, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                        headers={"Content-Disposition": f"attachment; filename=dashboard_{user_id}.xlsx"})
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/reports/executive/{user_id}")
async def get_executive_report(user_id: str):
    try:
        dto = await gerar_dashboard_dto(user_id)
        texto = gerar_executive_report(dto)
        return {"texto": texto}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# =========================================================
# ROTAS ORIGINAIS – ICBC HISTÓRICO
# =========================================================
@app.get("/api/icbc/historico/{user_id}")
async def historico_icbc(user_id: str):
    try:
        dados = await obter_icbc_historico(user_id)
        return dados
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# =========================================================
# ROTAS ORIGINAIS – HEALTH E ROOT
# =========================================================
@app.get("/health")
def health():
    return {"status": "healthy", "runtime": "online", "multi_ai": True, "governanca": "ok", "pai_ai": "ONLINE"}

@app.get("/")
def root():
    return {
        "runtime": "PecuariaTech Python Runtime",
        "status": "online",
        "engine": "Ultra Biological Cognitive Runtime",
        "governanca": "Triângulo 360 ativo",
        "equacao": "Equação Y sincronizada",
        "equacao_z": "ATIVA",
        "equacao_x": "ATIVA",
        "multi_ai": True,
        "domains": ["CFO AI", "Rebanho AI", "Pastagem AI", "Climate AI", "PAI AI CORE"],
        "cognitive_status": "OPERACIONAL",
        "biological_runtime": "ATIVO",
        "telemetria": "ONLINE",
        "enterprise_mode": "ATIVO",
        "pai_ai": "ONLINE"
    }