"""
Painel Administrativo — eSocial, Documentos SST, CAT e Financeiro (/api/admin/...).

Somente perfil "admin". A ConsultService gera e acompanha os eventos do eSocial
(S-2220 a partir dos ASOs, S-2210 a partir das CATs registradas pelo RH),
guarda os documentos de SST de cada empresa e controla as faturas mensais.
"""
import io
import zipfile
from datetime import date, datetime, time

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import require_role
from ..models import Aso, Cat, Company, Consultation, Invoice, Role, Setting, SstDocument, User
from ..services.esocial import EsocialError, build_s2220
from ..services.esocial import filename as esocial_filename
from ..services.events import log_activity, notify_company
from ..services.serializers import DONE
from ..services.sst import (
    SST_TIPOS, brl, cat_out, competencia_label, invoice_out, invoice_status, remove_upload, save_upload, sst_out,
)
from ..services.utils import add_months, fmt_date, fmt_datetime

router = APIRouter(prefix="/api/admin", tags=["Admin — eSocial, SST e Financeiro"])
Admin = Depends(require_role(Role.admin))


def _company(db: Session, company_id: int) -> Company:
    c = db.get(Company, company_id)
    if c is None:
        raise HTTPException(404, "Empresa não encontrada")
    return c


def _company_filter(company_id: str) -> int | None:
    company_id = company_id.strip()
    if not company_id:
        return None
    if not company_id.isdigit():
        raise HTTPException(400, "Empresa inválida")
    return int(company_id)


# ================================================================ eSocial
class EsocialMarkIn(BaseModel):
    sent: bool
    receipt: str | None = Field(None, max_length=60)


def _aso_row(a: Aso) -> dict:
    c, e = a.consultation, a.consultation.employee
    problems = []
    if not e.matricula:
        problems.append("Sem matrícula eSocial")
    if c.resultado is None:
        problems.append("ASO sem resultado")
    return {"id": a.id, "evento": "S-2220", "ref": f"ASO nº {a.id:06d}", "func": e.name, "cpf": e.cpf,
            "empresa": c.company.fantasia, "company_id": c.company_id, "tipo": c.tipo.value,
            "data": fmt_date(a.issued_at), "sent": a.esocial_sent, "receipt": a.esocial_receipt or "",
            "sent_at": fmt_datetime(a.esocial_sent_at) if a.esocial_sent_at else "—",
            "problems": problems, "signed": a.signed_at is not None}


@router.get("/esocial")
def esocial_overview(company_id: str = "", _: User = Admin, db: Session = Depends(get_db)):
    cid = _company_filter(company_id)
    asos_q = db.query(Aso).join(Consultation)
    cats_q = db.query(Cat)
    if cid:
        asos_q = asos_q.filter(Consultation.company_id == cid)
        cats_q = cats_q.filter(Cat.company_id == cid)
    asos = [_aso_row(a) for a in asos_q.order_by(Aso.issued_at.desc()).all()]
    cats = [cat_out(c) for c in cats_q.order_by(Cat.data_acidente.desc()).all()]
    month_start = datetime.combine(date.today().replace(day=1), time.min)
    return {
        "stats": {
            "s2220_pendentes": sum(1 for a in asos if not a["sent"]),
            "s2220_bloqueados": sum(1 for a in asos if not a["sent"] and a["problems"]),
            "s2210_pendentes": sum(1 for c in cats if not c["esocial_sent"]),
            "s2210_atrasadas": sum(1 for c in cats if c["status"] == "Fora do prazo"),
            "transmitidos_mes": db.query(Aso).filter(Aso.esocial_sent_at >= month_start).count()
                                + db.query(Cat).filter(Cat.esocial_sent_at >= month_start).count(),
        },
        "s2220": asos, "s2210": cats,
    }


@router.get("/asos/{aso_id}/esocial")
def admin_esocial_xml(aso_id: int, _: User = Admin, db: Session = Depends(get_db)):
    aso = db.get(Aso, aso_id)
    if aso is None:
        raise HTTPException(404, "ASO não encontrado")
    try:
        xml = build_s2220(aso)
    except EsocialError as e:
        raise HTTPException(400, f"Não foi possível gerar o S-2220: {e}")
    return Response(xml, media_type="application/xml",
                    headers={"Content-Disposition": f'attachment; filename="{esocial_filename(aso)}"'})


@router.get("/esocial/pending.zip")
def admin_esocial_zip(company_id: str = "", _: User = Admin, db: Session = Depends(get_db)):
    cid = _company_filter(company_id)
    q = db.query(Aso).join(Consultation).filter(Aso.esocial_sent.is_(False))
    if cid:
        q = q.filter(Consultation.company_id == cid)
    pending = q.all()
    if not pending:
        raise HTTPException(404, "Nenhum ASO pendente de envio ao eSocial")
    buf, errors = io.BytesIO(), []
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for aso in pending:
            folder = aso.consultation.company.fantasia.replace("/", "_")
            try:
                z.writestr(f"{folder}/{esocial_filename(aso)}", build_s2220(aso))
            except EsocialError as e:
                errors.append(f"ASO nº {aso.id:06d} ({aso.consultation.employee.name}, {folder}): {e}")
        if errors:
            z.writestr("LEIA-ME_pendencias.txt", "Estes ASOs não foram incluídos:\n\n" + "\n".join(errors))
    return Response(buf.getvalue(), media_type="application/zip",
                    headers={"Content-Disposition": f'attachment; filename="S-2220_pendentes_{date.today():%Y%m%d}.zip"'})


def _mark(obj, body: EsocialMarkIn) -> None:
    obj.esocial_sent = body.sent
    obj.esocial_sent_at = datetime.now() if body.sent else None
    obj.esocial_receipt = ((body.receipt or "").strip() or None) if body.sent else None


@router.post("/asos/{aso_id}/esocial-sent")
def admin_mark_aso(aso_id: int, body: EsocialMarkIn, user: User = Admin, db: Session = Depends(get_db)):
    aso = db.get(Aso, aso_id)
    if aso is None:
        raise HTTPException(404, "ASO não encontrado")
    _mark(aso, body)
    c = aso.consultation
    log_activity(db, "ASO", f"S-2220 do ASO nº {aso.id:06d} ({c.employee.name}) marcado como "
                 f"{'transmitido' if body.sent else 'pendente'} no eSocial", user.name, c.company)
    db.commit()
    return _aso_row(aso)


@router.post("/cats/{cat_id}/esocial-sent")
def admin_mark_cat(cat_id: int, body: EsocialMarkIn, user: User = Admin, db: Session = Depends(get_db)):
    cat = _cat(db, cat_id)
    _mark(cat, body)
    log_activity(db, "CAT", f"S-2210 da CAT-{cat.id:05d} ({cat.employee.name}) marcado como "
                 f"{'transmitido' if body.sent else 'pendente'} no eSocial", user.name, cat.company)
    if body.sent:
        notify_company(db, cat.company_id, f"CAT-{cat.id:05d} de {cat.employee.name} transmitida ao eSocial")
    db.commit()
    return cat_out(cat, full=True)


# ================================================================ CAT
def _cat(db: Session, cat_id: int) -> Cat:
    c = db.get(Cat, cat_id)
    if c is None:
        raise HTTPException(404, "CAT não encontrada")
    return c


@router.get("/cats")
def admin_cats(company_id: str = "", _: User = Admin, db: Session = Depends(get_db)):
    q = db.query(Cat)
    cid = _company_filter(company_id)
    if cid:
        q = q.filter(Cat.company_id == cid)
    return [cat_out(c) for c in q.order_by(Cat.data_acidente.desc()).all()]


@router.get("/cats/{cat_id}")
def admin_cat(cat_id: int, _: User = Admin, db: Session = Depends(get_db)):
    return cat_out(_cat(db, cat_id), full=True)


# ================================================================ Documentos SST
@router.get("/sst-documents")
def list_sst(company_id: str = "", _: User = Admin, db: Session = Depends(get_db)):
    q = db.query(SstDocument)
    cid = _company_filter(company_id)
    if cid:
        q = q.filter(SstDocument.company_id == cid)
    return {"tipos": list(SST_TIPOS),
            "items": [sst_out(d) for d in q.order_by(SstDocument.created_at.desc()).all()]}


def _valid_date(value: str | None) -> date | None:
    if not value:
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        raise HTTPException(422, "Data de validade inválida")


@router.post("/sst-documents", status_code=201)
async def upload_sst(company_id: int = Form(...), tipo: str = Form(...), valid_until: str = Form(""),
                     notes: str = Form(""), file: UploadFile = File(...), user: User = Admin,
                     db: Session = Depends(get_db)):
    company = _company(db, company_id)
    if tipo not in SST_TIPOS:
        raise HTTPException(422, "Tipo de documento inválido")
    name, stored, size = await save_upload(file, (".pdf", ".docx", ".xlsx", ".doc", ".xls"))
    d = SstDocument(company_id=company.id, tipo=tipo, name=name, path=stored, size=size,
                    valid_until=_valid_date(valid_until), notes=notes.strip()[:300] or None, uploaded_by=user.name)
    db.add(d)
    log_activity(db, "Empresas", f"Documento {tipo} enviado para {company.fantasia}", user.name, company)
    notify_company(db, company.id, f"Novo documento de SST disponível: {tipo}")
    db.commit()
    return sst_out(d)


class SstUpdateIn(BaseModel):
    tipo: str
    valid_until: str | None = None
    notes: str | None = Field(None, max_length=300)


@router.put("/sst-documents/{doc_id}")
def update_sst(doc_id: int, body: SstUpdateIn, user: User = Admin, db: Session = Depends(get_db)):
    d = db.get(SstDocument, doc_id)
    if d is None:
        raise HTTPException(404, "Documento não encontrado")
    if body.tipo not in SST_TIPOS:
        raise HTTPException(422, "Tipo de documento inválido")
    d.tipo, d.valid_until, d.notes = body.tipo, _valid_date(body.valid_until), (body.notes or "").strip() or None
    db.commit()
    return sst_out(d)


@router.delete("/sst-documents/{doc_id}")
def delete_sst(doc_id: int, user: User = Admin, db: Session = Depends(get_db)):
    d = db.get(SstDocument, doc_id)
    if d is None:
        raise HTTPException(404, "Documento não encontrado")
    log_activity(db, "Empresas", f"Documento {d.tipo} ({d.name}) de {d.company.fantasia} excluído", user.name, d.company)
    remove_upload(d.path)
    db.delete(d)
    db.commit()
    return {"ok": True}


# ================================================================ Financeiro
def _price_centavos(db: Session) -> int:
    s = db.get(Setting, "price_per_exam")
    try:
        return round(float((s.value if s else "150").replace(",", ".")) * 100)
    except ValueError:
        return 15000


def _month_range(comp: str) -> tuple[datetime, datetime]:
    try:
        start = date.fromisoformat(f"{comp}-01")
    except ValueError:
        raise HTTPException(422, "Competência inválida (use AAAA-MM)")
    return datetime.combine(start, time.min), datetime.combine(add_months(start, 1), time.min)


def _done_count(db: Session, company_id: int, comp: str) -> int:
    d0, d1 = _month_range(comp)
    return db.query(Consultation).filter(Consultation.company_id == company_id, Consultation.status.in_(DONE),
                                         Consultation.scheduled_at >= d0, Consultation.scheduled_at < d1).count()


@router.get("/invoices")
def list_invoices(competencia: str = "", company_id: str = "", _: User = Admin, db: Session = Depends(get_db)):
    q = db.query(Invoice)
    if competencia:
        q = q.filter(Invoice.competencia == competencia)
    cid = _company_filter(company_id)
    if cid:
        q = q.filter(Invoice.company_id == cid)
    items = q.order_by(Invoice.competencia.desc(), Invoice.id).all()
    every = db.query(Invoice).all()
    today = date.today()
    this_month = f"{today:%Y-%m}"
    receber = [i for i in every if invoice_status(i)[0] in ("Pendente", "Vencida")]
    # Prévia do mês corrente (ainda não faturado): exames concluídos × preço por exame
    price = _price_centavos(db)
    preview = []
    for comp in db.query(Company).filter(Company.active.is_(True)).order_by(Company.fantasia):
        n = _done_count(db, comp.id, this_month)
        if n:
            preview.append({"empresa": comp.fantasia, "exames": n, "valor": brl(n * price)})
    competencias = sorted({i.competencia for i in every} | {this_month}, reverse=True)
    return {
        "stats": {
            "faturado_mes": brl(sum(i.valor_centavos for i in every if i.competencia == f"{add_months(today.replace(day=1), -1):%Y-%m}"
                                    and i.status != "Cancelada")),
            "recebido_ano": brl(sum(i.valor_centavos for i in every if i.status == "Paga" and i.paga_em
                                    and i.paga_em.year == today.year)),
            "a_receber": brl(sum(i.valor_centavos for i in receber)),
            "vencidas": sum(1 for i in receber if invoice_status(i)[0] == "Vencida"),
            "previa_mes": brl(sum(int(p["exames"]) * price for p in preview)),
        },
        "price": brl(price), "this_month": this_month, "this_month_label": competencia_label(this_month),
        "competencias": [{"value": c, "label": competencia_label(c)} for c in competencias],
        "preview": preview,
        "items": [invoice_out(i) for i in items],
    }


class GenerateIn(BaseModel):
    competencia: str = Field(pattern=r"^\d{4}-\d{2}$")


@router.post("/invoices/generate")
def generate_invoices(body: GenerateIn, user: User = Admin, db: Session = Depends(get_db)):
    """Cria as faturas da competência: exames concluídos no mês × preço por exame (Configurações)."""
    d0, d1 = _month_range(body.competencia)
    if d0.date() > date.today():
        raise HTTPException(422, "Não é possível faturar um mês que ainda não começou")
    price = _price_centavos(db)
    vencimento = d1.date().replace(day=10)
    created, skipped = 0, 0
    for comp in db.query(Company).order_by(Company.fantasia):
        if db.query(Invoice).filter_by(company_id=comp.id, competencia=body.competencia).first():
            skipped += 1
            continue
        n = _done_count(db, comp.id, body.competencia)
        if n == 0:
            continue
        db.add(Invoice(company_id=comp.id, competencia=body.competencia, exames=n, valor_centavos=n * price,
                       vencimento=max(vencimento, date.today())))
        created += 1
    log_activity(db, "Financeiro", f"Faturas de {competencia_label(body.competencia)} geradas ({created})", user.name)
    db.commit()
    return {"created": created, "skipped": skipped}


def _invoice(db: Session, invoice_id: int) -> Invoice:
    i = db.get(Invoice, invoice_id)
    if i is None:
        raise HTTPException(404, "Fatura não encontrada")
    return i


class InvoiceUpdateIn(BaseModel):
    status: str = Field(pattern="^(Pendente|Paga|Cancelada)$")
    paga_em: str | None = None
    vencimento: str
    numero_nf: str | None = Field(None, max_length=30)
    nf_emitida_em: str | None = None
    valor_centavos: int = Field(ge=0)


@router.put("/invoices/{invoice_id}")
def update_invoice(invoice_id: int, body: InvoiceUpdateIn, user: User = Admin, db: Session = Depends(get_db)):
    i = _invoice(db, invoice_id)
    i.status = body.status
    i.vencimento = _valid_date(body.vencimento) or i.vencimento
    i.paga_em = (_valid_date(body.paga_em) or date.today()) if body.status == "Paga" else None
    i.numero_nf = (body.numero_nf or "").strip() or None
    i.nf_emitida_em = _valid_date(body.nf_emitida_em)
    i.valor_centavos = body.valor_centavos
    log_activity(db, "Financeiro", f"Fatura {competencia_label(i.competencia)} de {i.company.fantasia} atualizada "
                 f"({i.status})", user.name, i.company)
    db.commit()
    return invoice_out(i)


@router.post("/invoices/{invoice_id}/nf")
async def upload_nf(invoice_id: int, file: UploadFile = File(...), user: User = Admin, db: Session = Depends(get_db)):
    i = _invoice(db, invoice_id)
    name, stored, _ = await save_upload(file, (".pdf", ".xml"))
    remove_upload(i.nf_path)
    i.nf_path, i.nf_name = stored, name
    db.commit()
    return invoice_out(i)


@router.delete("/invoices/{invoice_id}")
def delete_invoice(invoice_id: int, user: User = Admin, db: Session = Depends(get_db)):
    i = _invoice(db, invoice_id)
    if i.status == "Paga":
        raise HTTPException(409, "Fatura paga não pode ser excluída. Altere o status antes, se for o caso.")
    log_activity(db, "Financeiro", f"Fatura {competencia_label(i.competencia)} de {i.company.fantasia} excluída",
                 user.name, i.company)
    remove_upload(i.nf_path)
    db.delete(i)
    db.commit()
    return {"ok": True}
