"""
ETAPA 6 — Schemas (Pydantic).

Definem o formato dos dados que CHEGAM na API. O FastAPI valida
automaticamente: se faltar um campo obrigatório ou vier um tipo errado,
ele responde 422 com a explicação — antes mesmo do nosso código rodar.
"""
from pydantic import BaseModel, Field, field_validator

from .services.utils import format_cpf, is_valid_cpf


# ------------------------------------------------------------------ Auth
class LoginIn(BaseModel):
    email: str
    password: str
    portal: str = Field(pattern="^(admin|company|doctor)$")


class ChangePasswordIn(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class ForgotPasswordIn(BaseModel):
    email: str = Field(min_length=3, max_length=255)


class ResetPasswordIn(BaseModel):
    token: str = Field(min_length=20, max_length=200)
    new_password: str = Field(min_length=8, max_length=128)


class SignIn(BaseModel):
    password: str = Field(min_length=1, max_length=200)  # senha do certificado A1 (não é guardada)


class ChangeEmailIn(BaseModel):
    email: str = Field(min_length=3, max_length=255)

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        v = v.strip().lower()
        if "@" not in v or "." not in v.split("@")[-1] or " " in v:
            raise ValueError("Email inválido")
        return v


class EmployeeCodeRequest(BaseModel):
    identifier: str  # email ou CPF


class EmployeeCodeVerify(BaseModel):
    identifier: str
    code: str = Field(min_length=6, max_length=6)


# ------------------------------------------------------------------ Empresa
class CompanyIn(BaseModel):
    razao: str = Field(min_length=2)
    fantasia: str | None = None
    cnpj: str = Field(min_length=14)
    cnae: str | None = None
    risco: int = Field(default=1, ge=1, le=4)
    endereco: str | None = None
    cidade: str | None = None
    estado: str | None = None
    telefone: str | None = None
    email: str | None = None
    # Primeiro usuário (Gestor de RH) — só no cadastro
    gestor_nome: str | None = None
    gestor_email: str | None = None


class CompanyStatusIn(BaseModel):
    active: bool


COMPANY_ROLES = "^(Admin|Operador|Visualizador)$"


class InviteUserIn(BaseModel):
    name: str
    email: str
    company_role: str = Field(default="Operador", pattern=COMPANY_ROLES)


class UserStatusIn(BaseModel):
    active: bool


class CompanyRoleIn(BaseModel):
    company_role: str = Field(pattern=COMPANY_ROLES)


# ------------------------------------------------------------------ Médico
class HorariosIn(BaseModel):
    """Horário semanal do médico definido pelo admin: os mesmos início/fim em cada dia marcado."""
    days: list[int] = Field(min_length=1)  # 0=Seg ... 6=Dom
    start: str = Field(pattern=r"^\d{2}:\d{2}$")
    end: str = Field(pattern=r"^\d{2}:\d{2}$")


class DoctorIn(BaseModel):
    name: str = Field(min_length=3)
    email: str
    crm: str
    uf: str = Field(min_length=2, max_length=2)
    especialidade: str | None = None  # sem valor: mantém a atual (ou "Medicina do Trabalho" no cadastro)
    telefone: str | None = None
    horarios: HorariosIn | None = None  # sem valor: a agenda do médico não é alterada


class DoctorStatusIn(BaseModel):
    active: bool


class LinkDoctorIn(BaseModel):
    doctor_id: int
    coordenador: bool = False


class DoctorProfileIn(BaseModel):
    name: str
    email: str
    telefone: str | None = None
    cidade: str | None = None
    bio: str | None = None


class AvailabilityBlock(BaseModel):
    start: str = Field(pattern=r"^\d{2}:\d{2}$")
    end: str = Field(pattern=r"^\d{2}:\d{2}$")


class WeeklyAvailabilityIn(BaseModel):
    # chave: "Seg", "Ter", ... "Dom"
    days: dict[str, list[AvailabilityBlock]]


class ExceptionIn(BaseModel):
    date: str  # DD/MM/AAAA
    reason: str = Field(min_length=2)
    all_day: bool = True
    start: str | None = None
    end: str | None = None


# ------------------------------------------------------------------ Funcionário
class EmployeeIn(BaseModel):
    nome: str = Field(min_length=3)
    cpf: str
    matricula: str | None = Field(default=None, max_length=30)
    rg: str | None = None
    nascimento: str | None = None
    sexo: str | None = None
    email: str | None = None
    telefone: str | None = None
    position_id: int | None = None
    admissao: str | None = None
    status: str | None = None
    company_id: int | None = None  # usado só pelo admin

    @field_validator("cpf")
    @classmethod
    def validate_cpf(cls, v: str) -> str:
        if not is_valid_cpf(v):
            raise ValueError("CPF inválido")
        return format_cpf(v)


class EmployeeUpdate(BaseModel):
    nome: str | None = None
    cpf: str | None = None
    matricula: str | None = Field(default=None, max_length=30)
    rg: str | None = None
    nascimento: str | None = None
    sexo: str | None = None
    email: str | None = None
    telefone: str | None = None
    position_id: int | None = None
    admissao: str | None = None
    status: str | None = None

    @field_validator("cpf")
    @classmethod
    def validate_cpf(cls, v: str | None) -> str | None:
        if v is None:
            return v
        if not is_valid_cpf(v):
            raise ValueError("CPF inválido")
        return format_cpf(v)


# ------------------------------------------------------------------ Departamentos
class DepartmentIn(BaseModel):
    name: str = Field(min_length=2)


class PositionIn(BaseModel):
    name: str = Field(min_length=2)
    cbo: str | None = None


class PositionUpdate(BaseModel):
    name: str = Field(min_length=2)
    cbo: str | None = None
    department_id: int | None = None  # mover o cargo para outro departamento da mesma empresa


class PositionRisksIn(BaseModel):
    risk_ids: list[int]


class RiskIn(BaseModel):
    name: str = Field(min_length=2)
    tipo: str = Field(pattern="^(Físico|Químico|Biológico|Ergonômico|Acidente)$")
    codigo_esocial: str | None = None
    exames: str | None = None


# ------------------------------------------------------------------ Exames complementares
class ExamIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    performed_at: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")   # AAAA-MM-DD
    result: str | None = Field(default=None, max_length=120)
    valid_until: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")


# ------------------------------------------------------------------ Agendamento
class ScheduleIn(BaseModel):
    employee_id: int
    tipo: str  # admissional | periodico | retorno | mudanca | demissional
    doctor_id: int
    date: str  # AAAA-MM-DD
    time: str = Field(pattern=r"^\d{2}:\d{2}$")
    notify_email: bool = True
    notify_sms: bool = False


class RescheduleIn(BaseModel):
    doctor_id: int
    date: str  # AAAA-MM-DD
    time: str = Field(pattern=r"^\d{2}:\d{2}$")
    notify_email: bool = True
    notify_sms: bool = False


class CancelIn(BaseModel):
    reason: str | None = Field(default=None, max_length=300)


# ------------------------------------------------------------------ Consulta (médico)
class RecordIn(BaseModel):
    queixa: str | None = None
    historia: str | None = None
    antecedentes: str | None = None
    exame_fisico: str | None = None
    pa: str | None = None
    fc: str | None = None
    altura: str | None = None
    peso: str | None = None
    cid: str | None = None
    conduta: str | None = None


class ResultIn(BaseModel):
    resultado: str = Field(pattern="^(apto|inapto|restricoes)$")
    restricoes: str | None = None
    observacoes: str | None = None


# ------------------------------------------------------------------ Configurações
class SettingsIn(BaseModel):
    values: dict[str, str]
