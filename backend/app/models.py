"""
ETAPA 3 — Modelos (tabelas do banco).

Cada classe abaixo vira uma tabela. Elas foram derivadas das telas do front-end:

  Usuários e acesso ......... User, VerificationCode
  Cadastros ................. Company, Doctor, CompanyDoctor, Department, Position,
                              Risk (+ tabela N:N position_risks), Employee
  Atendimento ............... Consultation (agenda + prontuário + resultado),
                              Aso, Document, ComplementaryExam, Cat
  SST e financeiro .......... SstDocument, Invoice
  Agenda do médico .......... DoctorAvailability, DoctorException
  Apoio ..................... ActivityLog, Notification, Setting
"""
from __future__ import annotations

import enum
from datetime import date, datetime, time

from sqlalchemy import (
    Boolean, Column, Date, DateTime, Enum, ForeignKey, Integer, LargeBinary, String, Table, Text, Time,
    UniqueConstraint, func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


# ----------------------------------------------------------------------------
# Enumerações (valores fixos). Os textos são exatamente os exibidos no front.
# ----------------------------------------------------------------------------
class Role(str, enum.Enum):
    admin = "admin"          # equipe TeleConsult
    company = "company"      # RH da empresa cliente
    doctor = "doctor"        # médico do trabalho
    employee = "employee"    # funcionário (paciente)


class ExamType(str, enum.Enum):
    admissional = "Admissional"
    periodico = "Periódico"
    retorno = "Retorno"
    mudanca = "Mudança"
    demissional = "Demissional"


class ConsultationStatus(str, enum.Enum):
    agendada = "Agendada"
    em_espera = "Em espera"
    em_andamento = "Em andamento"
    aso_pendente = "ASO Pendente"   # consulta concluída, falta emitir o ASO
    aso_emitido = "ASO Emitido"
    cancelada = "Cancelada"
    no_show = "No-show"


class ExamResult(str, enum.Enum):
    apto = "Apto"
    inapto = "Inapto"
    restricoes = "Apto c/ Restrições"


class EmployeeStatus(str, enum.Enum):
    ativo = "Ativo"
    afastado = "Afastado"
    desligado = "Desligado"


def _enum(e: type[enum.Enum]) -> Enum:
    # Guarda o *valor* ("Periódico") e não o nome ("periodico") no banco.
    return Enum(e, values_callable=lambda x: [m.value for m in x], native_enum=False, length=40)


# ----------------------------------------------------------------------------
# Usuários
# ----------------------------------------------------------------------------
class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(160))
    password_hash: Mapped[str | None] = mapped_column(String(255))
    role: Mapped[Role] = mapped_column(_enum(Role))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    # Só para usuários do portal da empresa:
    company_id: Mapped[int | None] = mapped_column(ForeignKey("companies.id"))
    company_role: Mapped[str | None] = mapped_column(String(30))  # Admin / Operador / Visualizador
    last_login: Mapped[datetime | None] = mapped_column(DateTime)
    # Última troca/redefinição de senha: logins emitidos antes disso deixam de valer.
    password_changed_at: Mapped[datetime | None] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    company: Mapped[Company | None] = relationship(back_populates="users")
    doctor: Mapped[Doctor | None] = relationship(back_populates="user", uselist=False)


class PasswordResetToken(Base):
    """Link de "esqueci minha senha" (guardamos só o hash do token, que vale 1 hora e 1 uso)."""
    __tablename__ = "password_reset_tokens"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    used_at: Mapped[datetime | None] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now)


class VerificationCode(Base):
    """Código de 6 dígitos enviado ao funcionário para acessar a Área do Funcionário."""
    __tablename__ = "verification_codes"

    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"))
    code_hash: Mapped[str] = mapped_column(String(255))
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    used: Mapped[bool] = mapped_column(Boolean, default=False)


# ----------------------------------------------------------------------------
# Empresas, médicos e estrutura organizacional
# ----------------------------------------------------------------------------
class Company(Base):
    __tablename__ = "companies"

    id: Mapped[int] = mapped_column(primary_key=True)
    razao: Mapped[str] = mapped_column(String(200))
    fantasia: Mapped[str] = mapped_column(String(120))
    cnpj: Mapped[str] = mapped_column(String(20), unique=True)
    cnae: Mapped[str | None] = mapped_column(String(20))
    risco: Mapped[int] = mapped_column(Integer, default=1)  # grau de risco NR-4 (1 a 4)
    endereco: Mapped[str | None] = mapped_column(String(200))
    cidade: Mapped[str | None] = mapped_column(String(100))
    estado: Mapped[str | None] = mapped_column(String(2))
    telefone: Mapped[str | None] = mapped_column(String(30))
    email: Mapped[str | None] = mapped_column(String(255))
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    users: Mapped[list[User]] = relationship(back_populates="company")
    employees: Mapped[list[Employee]] = relationship(back_populates="company")
    departments: Mapped[list[Department]] = relationship(back_populates="company", cascade="all, delete-orphan")
    doctor_links: Mapped[list[CompanyDoctor]] = relationship(back_populates="company", cascade="all, delete-orphan")


class Doctor(Base):
    __tablename__ = "doctors"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), unique=True)
    crm: Mapped[str] = mapped_column(String(20))
    uf: Mapped[str] = mapped_column(String(2))
    especialidade: Mapped[str] = mapped_column(String(100), default="Medicina do Trabalho")
    telefone: Mapped[str | None] = mapped_column(String(30))
    cidade: Mapped[str | None] = mapped_column(String(100))
    bio: Mapped[str | None] = mapped_column(Text)
    certificacoes: Mapped[str | None] = mapped_column(Text)  # JSON simples: [{name, issuer, expiry}]
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    # Certificado digital ICP-Brasil A1 (.pfx) para assinar o ASO. O arquivo já é
    # protegido pela senha do médico, que NUNCA é guardada (ele digita ao assinar).
    cert_pfx: Mapped[bytes | None] = mapped_column(LargeBinary, deferred=True)
    cert_subject: Mapped[str | None] = mapped_column(String(300))
    cert_valid_until: Mapped[datetime | None] = mapped_column(DateTime)

    user: Mapped[User] = relationship(back_populates="doctor")
    company_links: Mapped[list[CompanyDoctor]] = relationship(back_populates="doctor", cascade="all, delete-orphan")
    availability: Mapped[list[DoctorAvailability]] = relationship(cascade="all, delete-orphan")
    exceptions: Mapped[list[DoctorException]] = relationship(cascade="all, delete-orphan")

    @property
    def name(self) -> str:
        return self.user.name

    @property
    def crm_label(self) -> str:
        return f"CRM/{self.uf} {self.crm}"


class CompanyDoctor(Base):
    """Vínculo médico ↔ empresa (e se ele é o Coordenador do PCMSO)."""
    __tablename__ = "company_doctors"
    __table_args__ = (UniqueConstraint("company_id", "doctor_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"))
    doctor_id: Mapped[int] = mapped_column(ForeignKey("doctors.id"))
    coordenador: Mapped[bool] = mapped_column(Boolean, default=False)
    since: Mapped[date] = mapped_column(Date, default=date.today)

    company: Mapped[Company] = relationship(back_populates="doctor_links")
    doctor: Mapped[Doctor] = relationship(back_populates="company_links")


class Department(Base):
    __tablename__ = "departments"

    id: Mapped[int] = mapped_column(primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"))
    name: Mapped[str] = mapped_column(String(120))

    company: Mapped[Company] = relationship(back_populates="departments")
    positions: Mapped[list[Position]] = relationship(back_populates="department", cascade="all, delete-orphan")


# Tabela de associação N:N entre cargo e risco ocupacional.
position_risks = Table(
    "position_risks",
    Base.metadata,
    Column("position_id", ForeignKey("positions.id"), primary_key=True),
    Column("risk_id", ForeignKey("risks.id"), primary_key=True),
)


class Position(Base):
    """Cargo (com CBO). Os riscos ocupacionais são definidos pelo cargo."""
    __tablename__ = "positions"

    id: Mapped[int] = mapped_column(primary_key=True)
    department_id: Mapped[int] = mapped_column(ForeignKey("departments.id"))
    name: Mapped[str] = mapped_column(String(120))
    cbo: Mapped[str | None] = mapped_column(String(20))

    department: Mapped[Department] = relationship(back_populates="positions")
    risks: Mapped[list[Risk]] = relationship(secondary=position_risks)
    employees: Mapped[list[Employee]] = relationship(back_populates="position")


class Risk(Base):
    __tablename__ = "risks"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True)
    tipo: Mapped[str] = mapped_column(String(40))  # Físico, Químico, Ergonômico, Acidente, Biológico
    codigo_esocial: Mapped[str | None] = mapped_column(String(20))
    exames: Mapped[str | None] = mapped_column(String(200))
    color: Mapped[str] = mapped_column(String(20), default="gray")  # variante do badge no front


class Employee(Base):
    __tablename__ = "employees"
    __table_args__ = (UniqueConstraint("company_id", "cpf"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"))
    position_id: Mapped[int | None] = mapped_column(ForeignKey("positions.id"))
    name: Mapped[str] = mapped_column(String(160))
    cpf: Mapped[str] = mapped_column(String(14), index=True)
    matricula: Mapped[str | None] = mapped_column(String(30))  # matrícula do vínculo no eSocial (S-2200)
    rg: Mapped[str | None] = mapped_column(String(20))
    nascimento: Mapped[date | None] = mapped_column(Date)
    sexo: Mapped[str | None] = mapped_column(String(20))
    email: Mapped[str | None] = mapped_column(String(255), index=True)
    telefone: Mapped[str | None] = mapped_column(String(30))
    admissao: Mapped[date | None] = mapped_column(Date)
    status: Mapped[EmployeeStatus] = mapped_column(_enum(EmployeeStatus), default=EmployeeStatus.ativo)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    company: Mapped[Company] = relationship(back_populates="employees")
    position: Mapped[Position | None] = relationship(back_populates="employees")
    consultations: Mapped[list[Consultation]] = relationship(back_populates="employee")
    exams: Mapped[list[ComplementaryExam]] = relationship(cascade="all, delete-orphan")


# ----------------------------------------------------------------------------
# Atendimento
# ----------------------------------------------------------------------------
class Consultation(Base):
    """
    Uma teleconsulta. Concentra: agendamento, magic link, consentimento,
    prontuário (preenchido pelo médico durante a chamada) e resultado.
    """
    __tablename__ = "consultations"

    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"))
    doctor_id: Mapped[int] = mapped_column(ForeignKey("doctors.id"))
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"))
    tipo: Mapped[ExamType] = mapped_column(_enum(ExamType))
    scheduled_at: Mapped[datetime] = mapped_column(DateTime, index=True)
    duration_min: Mapped[int] = mapped_column(Integer, default=30)
    status: Mapped[ConsultationStatus] = mapped_column(_enum(ConsultationStatus), default=ConsultationStatus.agendada)

    # Magic link: o funcionário entra na consulta por /consultation/<token>
    token: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    token_expires_at: Mapped[datetime] = mapped_column(DateTime)
    consent_at: Mapped[datetime | None] = mapped_column(DateTime)
    waiting_since: Mapped[datetime | None] = mapped_column(DateTime)
    started_at: Mapped[datetime | None] = mapped_column(DateTime)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime)

    # Prontuário
    queixa: Mapped[str | None] = mapped_column(Text)
    historia: Mapped[str | None] = mapped_column(Text)
    antecedentes: Mapped[str | None] = mapped_column(Text)
    exame_fisico: Mapped[str | None] = mapped_column(Text)
    pa: Mapped[str | None] = mapped_column(String(20))
    fc: Mapped[str | None] = mapped_column(String(10))
    altura: Mapped[str | None] = mapped_column(String(10))
    peso: Mapped[str | None] = mapped_column(String(10))
    cid: Mapped[str | None] = mapped_column(String(60))
    conduta: Mapped[str | None] = mapped_column(Text)

    # Resultado
    resultado: Mapped[ExamResult | None] = mapped_column(_enum(ExamResult))
    restricoes: Mapped[str | None] = mapped_column(Text)
    observacoes: Mapped[str | None] = mapped_column(Text)
    notify_email: Mapped[bool] = mapped_column(Boolean, default=True)
    notify_sms: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    # Lembretes automáticos já enviados (evita mandar duas vezes)
    reminder_24h_at: Mapped[datetime | None] = mapped_column(DateTime)
    reminder_1h_at: Mapped[datetime | None] = mapped_column(DateTime)
    doctor_reminder_at: Mapped[datetime | None] = mapped_column(DateTime)

    employee: Mapped[Employee] = relationship(back_populates="consultations")
    doctor: Mapped[Doctor] = relationship()
    company: Mapped[Company] = relationship()
    aso: Mapped[Aso | None] = relationship(back_populates="consultation", uselist=False)
    documents: Mapped[list[Document]] = relationship(back_populates="consultation")


class Aso(Base):
    """Atestado de Saúde Ocupacional (NR-7). O PDF é gerado sob demanda."""
    __tablename__ = "asos"

    id: Mapped[int] = mapped_column(primary_key=True)
    consultation_id: Mapped[int] = mapped_column(ForeignKey("consultations.id"), unique=True)
    issued_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    coordinator_name: Mapped[str | None] = mapped_column(String(160))
    coordinator_crm: Mapped[str | None] = mapped_column(String(30))
    esocial_sent: Mapped[bool] = mapped_column(Boolean, default=False)
    esocial_sent_at: Mapped[datetime | None] = mapped_column(DateTime)
    esocial_receipt: Mapped[str | None] = mapped_column(String(60))  # nº do recibo devolvido pelo eSocial
    # PDF assinado digitalmente (PAdES/ICP-Brasil). Depois de assinado, o arquivo
    # não pode ser regerado (mudaria os bytes e invalidaria a assinatura).
    signed_pdf: Mapped[bytes | None] = mapped_column(LargeBinary, deferred=True)
    signed_at: Mapped[datetime | None] = mapped_column(DateTime)
    signer_subject: Mapped[str | None] = mapped_column(String(300))

    consultation: Mapped[Consultation] = relationship(back_populates="aso")


class Document(Base):
    """Arquivos enviados pelo médico (receitas, laudos) durante/após a consulta."""
    __tablename__ = "documents"

    id: Mapped[int] = mapped_column(primary_key=True)
    consultation_id: Mapped[int | None] = mapped_column(ForeignKey("consultations.id"))
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"))
    name: Mapped[str] = mapped_column(String(200))
    kind: Mapped[str] = mapped_column(String(20))  # Receitas | Laudos
    path: Mapped[str] = mapped_column(String(400))
    size: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    consultation: Mapped[Consultation | None] = relationship(back_populates="documents")


class ComplementaryExam(Base):
    """Exames complementares (audiometria, hemograma...) com validade."""
    __tablename__ = "complementary_exams"

    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"))
    name: Mapped[str] = mapped_column(String(120))
    performed_at: Mapped[date | None] = mapped_column(Date)
    result: Mapped[str | None] = mapped_column(String(120))
    valid_until: Mapped[date | None] = mapped_column(Date)


class Cat(Base):
    """Comunicação de Acidente de Trabalho (evento S-2210 do eSocial). Registrada pelo RH."""
    __tablename__ = "cats"

    id: Mapped[int] = mapped_column(primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), index=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"))
    tipo_cat: Mapped[str] = mapped_column(String(30), default="Inicial")          # Inicial | Reabertura | Óbito
    tipo_acidente: Mapped[str] = mapped_column(String(30), default="Típico")     # Típico | Trajeto | Doença
    data_acidente: Mapped[datetime] = mapped_column(DateTime)
    horas_trabalhadas: Mapped[str | None] = mapped_column(String(5))             # HH:MM antes do acidente
    local: Mapped[str] = mapped_column(String(200))
    parte_corpo: Mapped[str] = mapped_column(String(120))
    lateralidade: Mapped[str | None] = mapped_column(String(20))
    agente_causador: Mapped[str] = mapped_column(String(200))
    descricao: Mapped[str] = mapped_column(Text)
    houve_afastamento: Mapped[bool] = mapped_column(Boolean, default=False)
    obito: Mapped[bool] = mapped_column(Boolean, default=False)
    registro_policial: Mapped[bool] = mapped_column(Boolean, default=False)
    # Atestado médico do atendimento
    atendimento_em: Mapped[datetime | None] = mapped_column(DateTime)
    medico_nome: Mapped[str | None] = mapped_column(String(160))
    medico_crm: Mapped[str | None] = mapped_column(String(30))
    cid: Mapped[str | None] = mapped_column(String(10))
    diagnostico: Mapped[str | None] = mapped_column(Text)
    # eSocial
    esocial_sent: Mapped[bool] = mapped_column(Boolean, default=False)
    esocial_sent_at: Mapped[datetime | None] = mapped_column(DateTime)
    esocial_receipt: Mapped[str | None] = mapped_column(String(60))
    created_by: Mapped[str] = mapped_column(String(160), default="Sistema")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now)

    company: Mapped[Company] = relationship()
    employee: Mapped[Employee] = relationship()


class SstDocument(Base):
    """Documentos de SST da empresa (PGR, PCMSO, LTCAT...), enviados pela equipe administrativa."""
    __tablename__ = "sst_documents"

    id: Mapped[int] = mapped_column(primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), index=True)
    tipo: Mapped[str] = mapped_column(String(40))
    name: Mapped[str] = mapped_column(String(200))
    path: Mapped[str] = mapped_column(String(400))
    size: Mapped[int] = mapped_column(Integer, default=0)
    valid_until: Mapped[date | None] = mapped_column(Date)
    notes: Mapped[str | None] = mapped_column(String(300))
    uploaded_by: Mapped[str] = mapped_column(String(160), default="Sistema")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now)

    company: Mapped[Company] = relationship()


class Invoice(Base):
    """Fatura mensal de uma empresa (aba Financeiro, só para a equipe administrativa)."""
    __tablename__ = "invoices"
    __table_args__ = (UniqueConstraint("company_id", "competencia"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id"), index=True)
    competencia: Mapped[str] = mapped_column(String(7))          # AAAA-MM
    exames: Mapped[int] = mapped_column(Integer, default=0)
    valor_centavos: Mapped[int] = mapped_column(Integer, default=0)
    vencimento: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(20), default="Pendente")  # Pendente | Paga | Cancelada
    paga_em: Mapped[date | None] = mapped_column(Date)
    numero_nf: Mapped[str | None] = mapped_column(String(30))
    nf_emitida_em: Mapped[date | None] = mapped_column(Date)
    nf_path: Mapped[str | None] = mapped_column(String(400))
    nf_name: Mapped[str | None] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now)

    company: Mapped[Company] = relationship()


# ----------------------------------------------------------------------------
# Agenda do médico
# ----------------------------------------------------------------------------
class DoctorAvailability(Base):
    """Bloco de disponibilidade semanal. weekday: 0=Seg ... 6=Dom."""
    __tablename__ = "doctor_availability"

    id: Mapped[int] = mapped_column(primary_key=True)
    doctor_id: Mapped[int] = mapped_column(ForeignKey("doctors.id"))
    weekday: Mapped[int] = mapped_column(Integer)
    start: Mapped[time] = mapped_column(Time)
    end: Mapped[time] = mapped_column(Time)


class DoctorException(Base):
    """Bloqueio pontual na agenda (congresso, consulta pessoal...)."""
    __tablename__ = "doctor_exceptions"

    id: Mapped[int] = mapped_column(primary_key=True)
    doctor_id: Mapped[int] = mapped_column(ForeignKey("doctors.id"))
    day: Mapped[date] = mapped_column(Date)
    reason: Mapped[str] = mapped_column(String(200))
    all_day: Mapped[bool] = mapped_column(Boolean, default=True)
    start: Mapped[time | None] = mapped_column(Time)
    end: Mapped[time | None] = mapped_column(Time)


# ----------------------------------------------------------------------------
# Apoio
# ----------------------------------------------------------------------------
class ActivityLog(Base):
    __tablename__ = "activity_log"

    id: Mapped[int] = mapped_column(primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now, index=True)
    type: Mapped[str] = mapped_column(String(30))  # Consultas | ASO | Funcionários | Empresas | Auth
    description: Mapped[str] = mapped_column(String(300))
    user_name: Mapped[str] = mapped_column(String(160), default="Sistema")
    company_name: Mapped[str] = mapped_column(String(160), default="—")
    company_id: Mapped[int | None] = mapped_column(ForeignKey("companies.id"))


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    text: Mapped[str] = mapped_column(String(300))
    read: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now)


class Setting(Base):
    """Configurações da plataforma (chave → valor)."""
    __tablename__ = "settings"

    key: Mapped[str] = mapped_column(String(60), primary_key=True)
    value: Mapped[str] = mapped_column(String(500))
