"""
Geração do PDF do ASO (Atestado de Saúde Ocupacional, conforme NR-7)
usando a biblioteca ReportLab. O PDF é montado em memória e devolvido
direto na resposta HTTP — não precisa ficar salvo em disco.
"""
from io import BytesIO

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from ..models import Aso
from .serializers import EXAM_LABELS
from .utils import fmt_date, fmt_datetime

PRIMARY = colors.HexColor("#0f766e")


def build_aso_pdf(aso: Aso, signer_subject: str | None = None, signed_at=None) -> bytes:
    """Monta o PDF. Com `signer_subject`, o rodapé informa a assinatura digital
    (o PDF é então assinado por services/signing.py); sem ele, deixa claro que não há assinatura."""
    c = aso.consultation
    e, company, doctor = c.employee, c.company, c.doctor
    buffer = BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=A4, leftMargin=2 * cm, rightMargin=2 * cm,
                            topMargin=2 * cm, bottomMargin=2 * cm, title=f"ASO - {e.name}")
    styles = getSampleStyleSheet()
    title = ParagraphStyle("t", parent=styles["Title"], textColor=PRIMARY, fontSize=16)
    small = ParagraphStyle("s", parent=styles["Normal"], fontSize=8, textColor=colors.grey, alignment=1)
    normal = styles["Normal"]

    def table(rows: list[list[str]]) -> Table:
        t = Table(rows, colWidths=[5 * cm, 12 * cm])
        t.setStyle(TableStyle([
            ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 9),
            ("LINEBELOW", (0, 0), (-1, -1), 0.25, colors.HexColor("#e2e8f0")),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ]))
        return t

    pos = e.position
    riscos = ", ".join(r.name for r in pos.risks) if pos else "—"
    result = c.resultado.value.upper().replace("C/", "COM") if c.resultado else "—"

    story = [
        Paragraph("TeleConsult", ParagraphStyle("b", parent=normal, textColor=PRIMARY, fontSize=11)),
        Spacer(1, 6),
        Paragraph("ATESTADO DE SAÚDE OCUPACIONAL", title),
        Paragraph("Conforme NR-7 do MTE", small),
        Spacer(1, 16),
        Paragraph("<b>Empresa</b>", normal),
        table([["Razão Social", company.razao], ["CNPJ", company.cnpj],
               ["Endereço", f"{company.endereco or '—'} — {company.cidade or ''}/{company.estado or ''}"]]),
        Spacer(1, 12),
        Paragraph("<b>Funcionário</b>", normal),
        table([["Nome", e.name], ["CPF", e.cpf], ["Data de nascimento", fmt_date(e.nascimento)],
               ["Cargo / Departamento", f"{pos.name if pos else '—'} / {pos.department.name if pos else '—'}"],
               ["Riscos ocupacionais", riscos]]),
        Spacer(1, 12),
        Paragraph("<b>Exame</b>", normal),
        table([["Tipo de exame", EXAM_LABELS[c.tipo]], ["Data do exame", fmt_datetime(c.scheduled_at)],
               ["Exames complementares", ", ".join(f"{x.name} ({fmt_date(x.performed_at)})" for x in e.exams) or "—"],
               ["Resultado", result], ["Restrições", c.restricoes or "—"]]),
        Spacer(1, 12),
        Paragraph("<b>Médicos</b>", normal),
        table([["Médico examinador", f"{doctor.user.name} — {doctor.crm_label}"],
               ["Coordenador do PCMSO", f"{aso.coordinator_name or '—'} — {aso.coordinator_crm or ''}"]]),
        Spacer(1, 40),
        Paragraph("_______________________________________", ParagraphStyle("c", parent=normal, alignment=1)),
        Paragraph(f"{doctor.user.name} — {doctor.crm_label}", ParagraphStyle("c2", parent=normal, alignment=1, fontSize=9)),
        Paragraph(
            f"Assinado digitalmente com certificado ICP-Brasil por {signer_subject} em {fmt_datetime(signed_at)} · ASO nº {aso.id:06d}"
            if signer_subject else
            f"Emitido em {fmt_datetime(aso.issued_at)} · ASO nº {aso.id:06d} · <b>Documento SEM assinatura digital ICP-Brasil</b>",
            small),
        Spacer(1, 6),
        Paragraph("Atendimento realizado por telemedicina conforme Resolução CFM nº 2.314/2022.", small),
    ]
    doc.build(story)
    return buffer.getvalue()
