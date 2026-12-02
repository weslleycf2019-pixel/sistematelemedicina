"""
Regras de negócio de funcionários, compartilhadas entre o Admin e o RH:
cadastro, edição, desligamento e importação de planilha (CSV/XLSX).
"""
import csv
import io

from fastapi import HTTPException
from openpyxl import Workbook, load_workbook
from sqlalchemy.orm import Session

from ..models import Department, Employee, EmployeeStatus, Position
from ..schemas import EmployeeIn, EmployeeUpdate
from .utils import format_cpf, is_valid_cpf, parse_date

TEMPLATE_COLUMNS = ["Nome", "CPF", "Data Nascimento", "Sexo", "Email", "Telefone",
                    "Departamento", "Cargo", "Data Admissão", "Matrícula eSocial"]


def _check_position(db: Session, company_id: int, position_id: int | None) -> None:
    if position_id is None:
        return
    pos = db.get(Position, position_id)
    if pos is None or pos.department.company_id != company_id:
        raise HTTPException(400, "Cargo inválido para esta empresa")


def _date(value: str | None):
    try:
        return parse_date(value)
    except ValueError as exc:
        raise HTTPException(400, str(exc))


def create_employee(db: Session, company_id: int, data: EmployeeIn) -> Employee:
    if db.query(Employee).filter(Employee.company_id == company_id, Employee.cpf == data.cpf).first():
        raise HTTPException(409, "Já existe um funcionário com este CPF nesta empresa")
    _check_position(db, company_id, data.position_id)
    emp = Employee(
        company_id=company_id, name=data.nome.strip(), cpf=data.cpf, rg=data.rg,
        matricula=(data.matricula or "").strip() or None,
        nascimento=_date(data.nascimento), sexo=_sexo(data.sexo),
        email=(data.email or "").strip().lower() or None, telefone=data.telefone,
        position_id=data.position_id, admissao=_date(data.admissao),
    )
    db.add(emp)
    db.flush()
    return emp


def update_employee(db: Session, emp: Employee, data: EmployeeUpdate) -> Employee:
    fields = data.model_dump(exclude_unset=True)
    if "cpf" in fields and fields["cpf"] != emp.cpf:
        dup = db.query(Employee).filter(Employee.company_id == emp.company_id, Employee.cpf == fields["cpf"],
                                        Employee.id != emp.id).first()
        if dup:
            raise HTTPException(409, "Já existe um funcionário com este CPF")
    if "position_id" in fields:
        _check_position(db, emp.company_id, fields["position_id"])
    mapping = {"nome": "name"}
    for key, value in fields.items():
        if key in ("nascimento", "admissao"):
            value = _date(value)
        elif key == "status":
            try:
                value = EmployeeStatus(value)
            except ValueError:
                raise HTTPException(400, "Status inválido")
        elif key == "sexo":
            value = _sexo(value)
        elif key == "email" and value:
            value = value.strip().lower()
        elif key == "matricula":
            value = (value or "").strip() or None
        setattr(emp, mapping.get(key, key), value)
    return emp


def _sexo(value: str | None) -> str | None:
    return {"M": "Masculino", "F": "Feminino"}.get(value or "", value or None)


# ---------------------------------------------------------------- Planilha
def template_xlsx() -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Funcionários"
    ws.append(TEMPLATE_COLUMNS)
    ws.append(["Ana Paula Ferreira", "529.982.247-25", "12/05/1988", "F", "ana@empresa.com",
               "(11) 98765-4321", "Produção", "Operador de Máquina", "01/03/2026", "000123"])
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def read_spreadsheet(filename: str, content: bytes) -> list[dict]:
    """Lê CSV ou XLSX e devolve uma lista de linhas {coluna: valor}."""
    if filename.lower().endswith(".csv"):
        text = content.decode("utf-8-sig", errors="replace")
        sample = text[:2048]
        delimiter = ";" if sample.count(";") > sample.count(",") else ","
        return [dict(row) for row in csv.DictReader(io.StringIO(text), delimiter=delimiter)]
    wb = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    ws = wb.active
    rows = list(ws.iter_rows(values_only=True))
    if not rows:
        return []
    header = [str(h or "").strip() for h in rows[0]]
    out = []
    for r in rows[1:]:
        if all(v in (None, "") for v in r):
            continue
        out.append({header[i]: ("" if v is None else (v.strftime("%d/%m/%Y") if hasattr(v, "strftime") else str(v)))
                    for i, v in enumerate(r) if i < len(header)})
    return out


def validate_rows(db: Session, company_id: int, rows: list[dict]) -> list[dict]:
    """Valida cada linha e indica o erro (como na tela 'Prévia da Importação')."""
    depts = {d.name.lower(): d for d in db.query(Department).filter(Department.company_id == company_id)}
    existing = {c for (c,) in db.query(Employee.cpf).filter(Employee.company_id == company_id)}
    seen: set[str] = set()
    result = []
    for row in rows:
        get = lambda k: str(row.get(k, "") or "").strip()  # noqa: E731
        item = {"nome": get("Nome"), "cpf": get("CPF"), "nascimento": get("Data Nascimento"),
                "sexo": get("Sexo"), "email": get("Email"), "telefone": get("Telefone"),
                "dept": get("Departamento"), "cargo": get("Cargo"), "admissao": get("Data Admissão"),
                "matricula": get("Matrícula eSocial") or get("Matrícula"),
                "valid": True, "error": None, "position_id": None}
        error = None
        if not item["nome"]:
            error = "Nome obrigatório"
        elif not is_valid_cpf(item["cpf"]):
            error = "CPF inválido"
        elif format_cpf(item["cpf"]) in existing or format_cpf(item["cpf"]) in seen:
            error = "CPF já cadastrado"
        else:
            try:
                parse_date(item["nascimento"])
                parse_date(item["admissao"])
            except ValueError:
                error = "Data inválida"
        if error is None and item["dept"]:
            dept = depts.get(item["dept"].lower())
            pos = next((p for p in dept.positions if p.name.lower() == item["cargo"].lower()), None) if dept else None
            if dept is None:
                error = "Departamento não encontrado"
            elif item["cargo"] and pos is None:
                error = "Cargo não encontrado"
            elif pos:
                item["position_id"] = pos.id
        if error:
            item.update(valid=False, error=error)
        else:
            item["cpf"] = format_cpf(item["cpf"])
            seen.add(item["cpf"])
        result.append(item)
    return result
