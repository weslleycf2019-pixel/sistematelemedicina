"""
CAT (S-2210), documentos de SST, cadastro eSocial do funcionário e faturas:
serialização e regras compartilhadas entre o Painel Administrativo e o Portal da Empresa.
"""
import re
import uuid
from datetime import date, datetime, timedelta

from fastapi import HTTPException, UploadFile
from pydantic import BaseModel, Field

from ..config import settings
from ..models import Cat, Employee, Invoice, SstDocument
from . import utils as u

# ------------------------------------------------------------------ Uploads
MAX_UPLOAD = 15 * 1024 * 1024


async def save_upload(file: UploadFile, allowed: tuple[str, ...] = (".pdf",)) -> tuple[str, str, int]:
    """Grava o arquivo na pasta de uploads. Retorna (nome original seguro, nome guardado, tamanho)."""
    content = await file.read()
    if len(content) > MAX_UPLOAD:
        raise HTTPException(413, "Arquivo maior que 15MB")
    safe_name = re.sub(r"[\\/:*?\"<>|]", "_", file.filename or "documento")[:180]
    if allowed and not safe_name.lower().endswith(allowed):
        raise HTTPException(400, f"Formato não aceito. Envie: {', '.join(allowed)}")
    stored = f"{uuid.uuid4().hex}_{safe_name}"
    (settings.upload_dir / stored).write_bytes(content)
    return safe_name, stored, len(content)


def remove_upload(stored: str | None) -> None:
    if stored:
        (settings.upload_dir / stored).unlink(missing_ok=True)


def size_label(n: int) -> str:
    return f"{n / 1024 / 1024:.1f} MB" if n >= 1024 * 1024 else f"{max(1, round(n / 1024))} KB"


# ------------------------------------------------------------------ CAT
CAT_TIPOS = ("Inicial", "Reabertura", "Óbito")
ACIDENTE_TIPOS = ("Típico", "Trajeto", "Doença ocupacional")


class CatIn(BaseModel):
    employee_id: int
    tipo_cat: str = Field("Inicial", pattern="^(Inicial|Reabertura|Óbito)$")
    tipo_acidente: str = Field("Típico", pattern="^(Típico|Trajeto|Doença ocupacional)$")
    data_acidente: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}")   # AAAA-MM-DDTHH:MM
    horas_trabalhadas: str | None = Field(None, pattern=r"^(\d{2}:\d{2})?$")
    local: str = Field(min_length=2, max_length=200)
    parte_corpo: str = Field(min_length=2, max_length=120)
    lateralidade: str | None = Field(None, max_length=20)
    agente_causador: str = Field(min_length=2, max_length=200)
    descricao: str = Field(min_length=10, max_length=4000)
    houve_afastamento: bool = False
    registro_policial: bool = False
    atendimento_em: str | None = None
    medico_nome: str | None = Field(None, max_length=160)
    medico_crm: str | None = Field(None, max_length=30)
    cid: str | None = Field(None, max_length=10)
    diagnostico: str | None = Field(None, max_length=2000)


def _dt(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value[:16])
    except ValueError:
        raise HTTPException(422, f"Data inválida: {value}")


def apply_cat(c: Cat, body: CatIn) -> None:
    when = _dt(body.data_acidente)
    if when > datetime.now():
        raise HTTPException(422, "A data do acidente não pode estar no futuro")
    c.employee_id = body.employee_id
    c.tipo_cat, c.tipo_acidente, c.data_acidente = body.tipo_cat, body.tipo_acidente, when
    c.horas_trabalhadas = body.horas_trabalhadas or None
    c.local, c.parte_corpo = body.local.strip(), body.parte_corpo.strip()
    c.lateralidade = (body.lateralidade or "").strip() or None
    c.agente_causador, c.descricao = body.agente_causador.strip(), body.descricao.strip()
    c.houve_afastamento, c.registro_policial = body.houve_afastamento, body.registro_policial
    c.obito = body.tipo_cat == "Óbito"
    c.atendimento_em = _dt(body.atendimento_em)
    c.medico_nome = (body.medico_nome or "").strip() or None
    c.medico_crm = (body.medico_crm or "").strip() or None
    c.cid = (body.cid or "").strip().upper() or None
    c.diagnostico = (body.diagnostico or "").strip() or None


def next_business_day(d: date) -> date:
    d += timedelta(days=1)
    while d.weekday() > 4:
        d += timedelta(days=1)
    return d


def cat_deadline(c: Cat) -> date:
    """Prazo legal (Lei 8.213, art. 22): 1º dia útil seguinte ao acidente; em caso de óbito, imediato."""
    return c.data_acidente.date() if c.obito else next_business_day(c.data_acidente.date())


def cat_status(c: Cat) -> tuple[str, str]:
    if c.esocial_sent:
        return "Transmitida", "success"
    if date.today() > cat_deadline(c):
        return "Fora do prazo", "danger"
    return "Pendente", "warning"


def cat_out(c: Cat, full: bool = False) -> dict:
    e = c.employee
    status, variant = cat_status(c)
    data = {
        "id": c.id, "code": f"CAT-{c.id:05d}", "employee_id": e.id, "func": e.name, "cpf": e.cpf,
        "cargo": e.position.name if e.position else "—", "empresa": c.company.fantasia, "company_id": c.company_id,
        "tipo_cat": c.tipo_cat, "tipo_acidente": c.tipo_acidente,
        "data": u.fmt_datetime(c.data_acidente), "data_iso": c.data_acidente.isoformat(timespec="minutes"),
        "parte_corpo": c.parte_corpo, "afastamento": c.houve_afastamento, "obito": c.obito,
        "prazo": u.fmt_date(cat_deadline(c)), "status": status, "status_variant": variant,
        "esocial_sent": c.esocial_sent, "esocial_receipt": c.esocial_receipt or "",
        "esocial_sent_at": u.fmt_datetime(c.esocial_sent_at) if c.esocial_sent_at else "—",
        "registrada_por": c.created_by, "registrada_em": u.fmt_datetime(c.created_at),
    }
    if full:
        data.update(
            horas_trabalhadas=c.horas_trabalhadas or "—", local=c.local, lateralidade=c.lateralidade or "—",
            agente_causador=c.agente_causador, descricao=c.descricao, registro_policial=c.registro_policial,
            atendimento_em=u.fmt_datetime(c.atendimento_em) if c.atendimento_em else "—",
            medico_nome=c.medico_nome or "—", medico_crm=c.medico_crm or "—", cid=c.cid or "—",
            diagnostico=c.diagnostico or "—",
        )
    return data


# ------------------------------------------------------------------ Documentos SST
SST_TIPOS = ("PGR", "PCMSO", "LTCAT", "Laudo de Insalubridade", "Laudo de Periculosidade",
             "Relatório Analítico do PCMSO", "Ordem de Serviço", "Outro")


def sst_status(d: SstDocument) -> tuple[str, str]:
    if d.valid_until is None:
        return "Sem validade", "gray"
    days = (d.valid_until - date.today()).days
    if days < 0:
        return "Vencido", "danger"
    if days <= 60:
        return f"Vence em {days} dia{'s' if days != 1 else ''}", "warning"
    return "Vigente", "success"


def sst_out(d: SstDocument) -> dict:
    status, variant = sst_status(d)
    return {"id": d.id, "company_id": d.company_id, "empresa": d.company.fantasia, "tipo": d.tipo, "name": d.name,
            "size": size_label(d.size), "valid_until": u.fmt_date(d.valid_until),
            "valid_until_iso": d.valid_until.isoformat() if d.valid_until else "", "notes": d.notes or "",
            "status": status, "status_variant": variant, "uploaded_by": d.uploaded_by,
            "uploaded_at": u.fmt_date(d.created_at)}


# ------------------------------------------------------------------ Cadastro eSocial do funcionário
def esocial_profile(e: Employee) -> dict:
    """O que a ConsultService usa do funcionário nos eventos S-2210, S-2220 e S-2240."""
    cbo = e.position.cbo if e.position else None
    pendencias = []
    if not u.is_valid_cpf(e.cpf):
        pendencias.append("CPF inválido")
    if not e.matricula:
        pendencias.append("Matrícula eSocial (a mesma do S-2200)")
    if not e.position:
        pendencias.append("Cargo")
    elif not cbo:
        pendencias.append("CBO do cargo")
    asos = [c.aso for c in e.consultations if c.aso is not None]
    return {
        "situacao": "Cadastro completo" if not pendencias else "Cadastro incompleto",
        "situacao_variant": "success" if not pendencias else "warning",
        "pendencias": pendencias, "matricula": e.matricula or "—", "categoria": "101 · Empregado geral",
        "cbo": cbo or "—",
        "s2220_transmitidos": sum(1 for a in asos if a.esocial_sent),
        "s2220_pendentes": sum(1 for a in asos if not a.esocial_sent),
    }


# ------------------------------------------------------------------ Faturas
def brl(centavos: int) -> str:
    v = f"{centavos / 100:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"R$ {v}"


def invoice_status(i: Invoice) -> tuple[str, str]:
    if i.status == "Paga":
        return "Paga", "success"
    if i.status == "Cancelada":
        return "Cancelada", "gray"
    if i.vencimento < date.today():
        return "Vencida", "danger"
    return "Pendente", "warning"


def competencia_label(comp: str) -> str:
    y, m = comp.split("-")
    return f"{u.MESES_CAP[int(m) - 1]}/{y}"


def invoice_out(i: Invoice) -> dict:
    status, variant = invoice_status(i)
    return {"id": i.id, "company_id": i.company_id, "empresa": i.company.fantasia, "razao": i.company.razao,
            "cnpj": i.company.cnpj, "competencia": i.competencia, "competencia_label": competencia_label(i.competencia),
            "exames": i.exames, "valor": brl(i.valor_centavos), "valor_centavos": i.valor_centavos,
            "vencimento": u.fmt_date(i.vencimento), "vencimento_iso": i.vencimento.isoformat(),
            "status": status, "status_variant": variant, "status_raw": i.status,
            "paga_em": u.fmt_date(i.paga_em) if i.paga_em else "—", "paga_em_iso": i.paga_em.isoformat() if i.paga_em else "",
            "numero_nf": i.numero_nf or "", "nf_emitida_em": u.fmt_date(i.nf_emitida_em) if i.nf_emitida_em else "—",
            "nf_emitida_em_iso": i.nf_emitida_em.isoformat() if i.nf_emitida_em else "",
            "nf_file": i.nf_name or ""}
