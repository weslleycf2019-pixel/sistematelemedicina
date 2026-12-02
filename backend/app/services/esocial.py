"""
eSocial — evento S-2220 (Monitoramento da Saúde do Trabalhador), gerado a partir do ASO.

O sistema GERA o XML; quem transmite é a empresa (ou a contabilidade) pelo
software de eSocial que já usa, que assina com o certificado da empresa e envia.

Pontos para conferir com quem transmite (dependem do cadastro de cada empresa):
  - Versão do leiaute: configurável em ESOCIAL_LAYOUT (padrão S-1.3).
  - Ambiente (tpAmb): 1 = produção, 2 = produção restrita (testes). Em ESOCIAL_TP_AMB.
  - procRealizado do exame clínico: Tabela 27 do eSocial, código 0295.
  - matrícula: a mesma informada no S-2200 (admissão) do trabalhador.
"""
import os
import re
import xml.etree.ElementTree as ET
from datetime import datetime

from ..models import Aso, ExamResult, ExamType

TP_EXAME = {ExamType.admissional: "0", ExamType.periodico: "1", ExamType.retorno: "2",
            ExamType.mudanca: "3", ExamType.demissional: "9"}
PROC_EXAME_CLINICO = "0295"


class EsocialError(Exception):
    """Falta algum dado obrigatório para gerar o evento."""


def _digits(value: str | None) -> str:
    return re.sub(r"\D", "", value or "")


def _crm(label: str | None) -> tuple[str, str]:
    """'CRM/SP 123456' → ('123456', 'SP')."""
    m = re.search(r"CRM\s*/?\s*([A-Z]{2})\s*(\d+)", label or "")
    if not m:
        raise EsocialError(f"CRM do coordenador inválido: {label!r}")
    return m.group(2), m.group(1)


def event_id(cnpj: str, when: datetime, seq: int) -> str:
    """Id do evento: 'ID' + tpInsc(1) + CNPJ raiz com 8 dígitos + 6 zeros + AAAAMMDDHHMMSS + sequencial (5)."""
    return f"ID1{_digits(cnpj)[:8]}000000{when:%Y%m%d%H%M%S}{seq % 100000:05d}"


def build_s2220(aso: Aso, now: datetime | None = None) -> bytes:
    c = aso.consultation
    e, company, doctor = c.employee, c.company, c.doctor
    problems = []
    if len(_digits(company.cnpj)) != 14:
        problems.append("CNPJ da empresa inválido")
    if len(_digits(e.cpf)) != 11:
        problems.append("CPF do funcionário inválido")
    if not e.matricula:
        problems.append(f"matrícula eSocial de {e.name} não cadastrada (edite o funcionário)")
    if c.resultado is None:
        problems.append("ASO sem resultado")
    if problems:
        raise EsocialError("; ".join(problems))

    layout = os.getenv("ESOCIAL_LAYOUT", "v_S_01_03_00")
    ns = f"http://www.esocial.gov.br/schema/evt/evtMonit/{layout}"
    ET.register_namespace("", ns)
    q = lambda tag: f"{{{ns}}}{tag}"  # noqa: E731

    def sub(parent, tag, text=None):
        el = ET.SubElement(parent, q(tag))
        if text is not None:
            el.text = str(text)
        return el

    root = ET.Element(q("eSocial"))
    evt = sub(root, "evtMonit")
    evt.set("Id", event_id(company.cnpj, now or datetime.now(), aso.id))

    ide = sub(evt, "ideEvento")
    sub(ide, "indRetif", "1")
    sub(ide, "tpAmb", os.getenv("ESOCIAL_TP_AMB", "1"))
    sub(ide, "procEmi", "1")  # aplicativo do empregador
    sub(ide, "verProc", "TeleConsult 1.0")

    emp = sub(evt, "ideEmpregador")
    sub(emp, "tpInsc", "1")
    sub(emp, "nrInsc", _digits(company.cnpj)[:8])

    vinc = sub(evt, "ideVinculo")
    sub(vinc, "cpfTrab", _digits(e.cpf))
    sub(vinc, "matricula", e.matricula)

    ex = sub(evt, "exMedOcup")
    sub(ex, "tpExameOcup", TP_EXAME[c.tipo])
    a = sub(ex, "aso")
    sub(a, "dtAso", f"{aso.issued_at:%Y-%m-%d}")
    sub(a, "resAso", "2" if c.resultado == ExamResult.inapto else "1")  # "Apto com restrições" conta como apto
    exame = sub(a, "exame")
    sub(exame, "dtExm", f"{c.scheduled_at:%Y-%m-%d}")
    sub(exame, "procRealizado", PROC_EXAME_CLINICO)
    med = sub(a, "medico")
    sub(med, "nmMed", doctor.user.name[:70])
    sub(med, "nrCRM", _digits(doctor.crm)[:10])
    sub(med, "ufCRM", doctor.uf.upper())

    resp_crm, resp_uf = _crm(aso.coordinator_crm or doctor.crm_label)
    resp = sub(ex, "respMonit")
    sub(resp, "nmResp", (aso.coordinator_name or doctor.user.name)[:70])
    sub(resp, "nrCRM", resp_crm[:10])
    sub(resp, "ufCRM", resp_uf)

    ET.indent(root)
    return b'<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(root, encoding="utf-8")


def filename(aso: Aso) -> str:
    e = aso.consultation.employee
    return f"S-2220_{_digits(e.cpf)}_{aso.issued_at:%Y%m%d}_ASO{aso.id:06d}.xml"
