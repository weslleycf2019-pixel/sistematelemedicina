"""
Funções utilitárias: formatação no padrão brasileiro, validação de CPF
e a regra de negócio do exame periódico.
"""
import re
from datetime import date, datetime, timedelta

MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]
MESES_CAP = [m.capitalize() for m in MESES]

# Periodicidade padrão do exame periódico (em meses). Na prática, ela é
# definida no PCMSO de cada empresa; aqui usamos 12 meses como padrão.
PERIODICIDADE_MESES = 12
ALERTA_DIAS = 30  # a partir de quantos dias antes do vencimento mostramos "Vence em Xd"


def fmt_date(d: date | datetime | None) -> str:
    return d.strftime("%d/%m/%Y") if d else "—"


def fmt_datetime(d: datetime | None) -> str:
    return d.strftime("%d/%m/%Y %H:%M") if d else "—"


def fmt_month_year(d: date | datetime | None) -> str:
    return f"{MESES_CAP[d.month - 1]} {d.year}" if d else "—"


def parse_date(value: str | None) -> date | None:
    """Aceita 'AAAA-MM-DD' (input type=date) ou 'DD/MM/AAAA'."""
    if not value:
        return None
    value = value.strip()
    for fmt in ("%Y-%m-%d", "%d/%m/%Y"):
        try:
            return datetime.strptime(value, fmt).date()
        except ValueError:
            continue
    raise ValueError(f"Data inválida: {value}")


def initials(name: str) -> str:
    parts = [p for p in name.replace("Dr.", "").replace("Dra.", "").split() if p]
    return "".join(p[0] for p in parts[:2]).upper()


def age(born: date | None) -> str:
    if not born:
        return "—"
    today = date.today()
    years = today.year - born.year - ((today.month, today.day) < (born.month, born.day))
    return f"{years} anos"


def duration_label(start: datetime | None, end: datetime | None) -> str:
    if not start or not end:
        return "—"
    return f"{max(1, round((end - start).total_seconds() / 60))} min"


def time_ago(d: datetime) -> str:
    diff = datetime.now() - d
    minutes = int(diff.total_seconds() // 60)
    if minutes < 1:
        return "Agora"
    if minutes < 60:
        return f"{minutes} min atrás"
    hours = minutes // 60
    if hours < 24:
        return f"{hours}h atrás"
    return fmt_date(d)


# ---------------------------------------------------------------- CPF
def only_digits(value: str) -> str:
    return re.sub(r"\D", "", value or "")


def is_valid_cpf(cpf: str) -> bool:
    """Valida os dígitos verificadores do CPF."""
    digits = only_digits(cpf)
    if len(digits) != 11 or digits == digits[0] * 11:
        return False
    for size in (9, 10):
        total = sum(int(digits[i]) * (size + 1 - i) for i in range(size))
        check = (total * 10) % 11 % 10
        if check != int(digits[size]):
            return False
    return True


def format_cpf(cpf: str) -> str:
    d = only_digits(cpf)
    return f"{d[:3]}.{d[3:6]}.{d[6:9]}-{d[9:]}" if len(d) == 11 else cpf


def mask_email(email: str) -> str:
    user, _, domain = email.partition("@")
    return f"{user[:1]}***@{domain}" if domain else email


# ---------------------------------------------------------------- Periódico
def add_months(d: date, months: int) -> date:
    month = d.month - 1 + months
    year = d.year + month // 12
    month = month % 12 + 1
    day = min(d.day, [31, 29 if year % 4 == 0 and (year % 100 != 0 or year % 400 == 0) else 28,
                      31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1])
    return date(year, month, day)


def periodic_status(last_exam: date | None, employee_status: str, today: date | None = None) -> tuple[str, date | None]:
    """
    Regra do exame periódico. Devolve (texto do status, data de vencimento).
      "Em dia" | "Vence em Xd" | "Vencido" | "—" (desligado) | "Sem exame"
    """
    if employee_status == "Desligado":
        return "—", None
    if last_exam is None:
        return "Sem exame", None
    today = today or date.today()
    due = add_months(last_exam, PERIODICIDADE_MESES)
    days = (due - today).days
    if days < 0:
        return "Vencido", due
    if days <= ALERTA_DIAS:
        return f"Vence em {days}d", due
    return "Em dia", due


def periodic_variant(status: str) -> str:
    if status == "Em dia":
        return "success"
    if status.startswith("Vence"):
        return "warning"
    if status in ("Vencido", "Sem exame"):
        return "danger"
    return "gray"


def next_slot_label(d: datetime) -> str:
    return f"{d.day} {MESES[d.month - 1]} {d.year} · {d.strftime('%H:%M')}"


def start_of_week(d: date) -> date:
    return d - timedelta(days=d.weekday())
