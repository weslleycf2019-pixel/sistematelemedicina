"""
ETAPA 13 — Dados de demonstração.

Popula o banco com os mesmos dados de exemplo do protótipo do Figma
(TechCorp, Dr. Carlos Silva, Maria Santos...), com datas relativas a hoje
para que dashboards e agendas fiquem "vivos".

Executa apenas se o banco estiver vazio. Para recriar do zero:
    apagar o arquivo teleconsult.db e reinicie o servidor.

LOGINS DE DEMONSTRAÇÃO
    Admin ........ admin@teleconsult.com          / admin123
    Empresa (RH) . rh@techcorp.com                / empresa123
    Médico ....... carlos.silva@teleconsult.com   / medico123
    Funcionário .. maria.santos@techcorp.com      (código aparece na tela em modo DEV)
    Teleconsulta . /consultation/demo-token
"""
import json
from datetime import date, datetime, time, timedelta

from sqlalchemy.orm import Session

from .models import (
    ActivityLog, Aso, Cat, Company, CompanyDoctor, ComplementaryExam, Consultation, ConsultationStatus,
    Department, Doctor, DoctorAvailability, Employee, EmployeeStatus, ExamResult, ExamType, Notification,
    Invoice, Position, Risk, Role, Setting, User,
)
from .security import hash_password, new_magic_token
from .services.utils import add_months


def make_cpf(base9: str) -> str:
    """Gera um CPF VÁLIDO a partir de 9 dígitos (calcula os verificadores)."""
    d = [int(x) for x in base9]
    for size in (9, 10):
        total = sum(d[i] * (size + 1 - i) for i in range(size))
        d.append((total * 10) % 11 % 10)
    s = "".join(map(str, d))
    return f"{s[:3]}.{s[3:6]}.{s[6:9]}-{s[9:]}"


def _slot(dt: datetime) -> datetime:
    """Arredonda para o slot de 30 min anterior."""
    return dt.replace(minute=0 if dt.minute < 30 else 30, second=0, microsecond=0)


def refresh_demo(db: Session) -> None:
    """Mantém o link /consultation/demo-token sempre utilizável: se a consulta
    de demonstração ainda não foi atendida, ela é remarcada para agora."""
    c = db.query(Consultation).filter(Consultation.token == "demo-token").first()
    if c and c.status in (ConsultationStatus.agendada, ConsultationStatus.em_espera):
        c.scheduled_at = _slot(datetime.now())
        c.token_expires_at = c.scheduled_at + timedelta(hours=24)
        c.status = ConsultationStatus.agendada
        db.commit()


def seed(db: Session) -> None:
    if db.query(User).first():
        refresh_demo(db)
        return
    now = datetime.now()
    today = date.today()
    ago = lambda days: today - timedelta(days=days)  # noqa: E731

    # ----------------------------------------------------------- Configurações
    for k, v in {"platform_name": "TeleConsult", "primary_color": "#0F766E", "slot_minutes": "30",
                 "link_validity_hours": "24", "download_validity_days": "30", "noshow_timeout_min": "15",
                 "price_per_exam": "150"}.items():
        db.add(Setting(key=k, value=v))

    # ----------------------------------------------------------- Admins
    admin = User(name="Admin Principal", email="admin@teleconsult.com", role=Role.admin,
                 password_hash=hash_password("admin123"), last_login=now)
    db.add_all([admin, User(name="Admin 2", email="admin2@teleconsult.com", role=Role.admin,
                            password_hash=hash_password("admin123"))])

    # ----------------------------------------------------------- Riscos
    risk_data = [
        ("Ruído", "Físico", "09.01.001", "Audiometria", "info"), ("Poeira", "Químico", "02.01.014", "Espirometria, RX Tórax", "purple"),
        ("Ergonômico", "Ergonômico", "04.01.001", "—", "warning"), ("Fumos Metálicos", "Químico", "02.01.020", "Espirometria", "purple"),
        ("Queimadura", "Acidente", "05.01.010", "—", "danger"), ("Eletricidade", "Acidente", "05.01.001", "ECG", "danger"),
        ("Queda", "Acidente", "05.01.003", "ECG, Glicemia", "danger"), ("Acidente", "Acidente", "05.01.099", "—", "danger"),
        ("Vibração", "Físico", "09.01.002", "—", "info"), ("Calor", "Físico", "09.01.003", "—", "warning"),
        ("Químico", "Químico", "02.01.001", "Hemograma", "purple"), ("Biológico", "Biológico", "03.01.001", "Hemograma", "danger"),
    ]
    risks = {}
    for name, tipo, cod, ex, color in risk_data:
        risks[name] = Risk(name=name, tipo=tipo, codigo_esocial=cod, exames=ex, color=color)
        db.add(risks[name])

    # ----------------------------------------------------------- Empresas
    comp_data = [
        ("TechCorp Ltda", "TechCorp", "12.345.678/0001-90", 2, True, "6201-5/01", "Av. Paulista, 1234 - Bela Vista", "São Paulo", "SP", "(11) 3456-7890", "contato@techcorp.com"),
        ("IndústMet S.A.", "IndústMet", "23.456.789/0001-01", 4, True, "2511-0/00", "Rod. Anhanguera, km 20", "Osasco", "SP", "(11) 3333-1000", "contato@industmet.com"),
        ("LogiTrans Transportes", "LogiTrans", "34.567.890/0001-12", 3, True, "4930-2/02", "Av. Brasil, 500", "Rio de Janeiro", "RJ", "(21) 3222-4000", "rh@logitrans.com"),
        ("FarmaBem Dist.", "FarmaBem", "45.678.901/0001-23", 2, True, "4644-3/01", "Rua das Flores, 90", "Belo Horizonte", "MG", "(31) 3111-2000", "rh@farmabem.com"),
        ("ConstMax Engenharia", "ConstMax", "56.789.012/0001-34", 4, True, "4120-4/00", "Av. das Nações, 77", "São Paulo", "SP", "(11) 3777-8000", "rh@constmax.com"),
        ("Alimentos Sabor", "Sabor", "67.890.123/0001-45", 3, True, "1091-1/01", "Rua do Comércio, 12", "Campinas", "SP", "(19) 3555-6000", "rh@sabor.com"),
        ("CleanTech Serviços", "CleanTech", "78.901.234/0001-56", 2, False, "8121-4/00", "Rua Limpa, 3", "Curitiba", "PR", "(41) 3444-5000", "rh@cleantech.com"),
        ("AutoPeças Brasil", "AutoPeças", "89.012.345/0001-67", 3, True, "4530-7/03", "Av. Motor, 1000", "São Bernardo", "SP", "(11) 3999-0000", "rh@autopecas.com"),
    ]
    companies = {}
    for razao, fantasia, cnpj, risco, active, cnae, end, cid, uf, tel, email in comp_data:
        companies[fantasia] = Company(razao=razao, fantasia=fantasia, cnpj=cnpj, risco=risco, active=active, cnae=cnae,
                                      endereco=end, cidade=cid, estado=uf, telefone=tel, email=email,
                                      created_at=datetime(2025, 1, 14))
        db.add(companies[fantasia])
    db.flush()
    tc = companies["TechCorp"]

    # Usuários do portal da TechCorp
    rh = User(name="Renata Silva", email="rh@techcorp.com", role=Role.company, company_id=tc.id,
              company_role="Admin", password_hash=hash_password("empresa123"), last_login=now)
    db.add_all([rh,
                User(name="Ana Oliveira", email="ana@techcorp.com", role=Role.company, company_id=tc.id,
                     company_role="Operador", password_hash=hash_password("empresa123"), last_login=now - timedelta(days=1)),
                User(name="Carlos Santos", email="carlos@techcorp.com", role=Role.company, company_id=tc.id,
                     company_role="Visualizador", password_hash=hash_password("empresa123"))])
    for f, c in companies.items():  # um gestor de RH para cada outra empresa
        if f != "TechCorp":
            db.add(User(name=f"RH {f}", email=c.email, role=Role.company, company_id=c.id, company_role="Admin",
                        password_hash=hash_password("empresa123")))

    # ----------------------------------------------------------- Médicos
    doc_data = [
        ("Dr. Carlos Silva", "carlos.silva@teleconsult.com", "123456", "SP", "(11) 99876-5432", True, date(2025, 1, 10),
         ["TechCorp", "IndústMet", "ConstMax", "LogiTrans", "FarmaBem"], [(0, 4, "08:00", "12:00"), (0, 4, "14:00", "18:00")]),
        ("Dra. Ana Costa", "ana.costa@teleconsult.com", "234567", "RJ", "(21) 98765-4321", True, date(2025, 3, 5),
         ["TechCorp", "IndústMet", "FarmaBem"], [(0, 3, "09:00", "18:00")]),
        ("Dr. Pedro Alves", "pedro.alves@teleconsult.com", "345678", "SP", "(11) 97654-3210", True, date(2025, 6, 2),
         ["TechCorp", "ConstMax", "LogiTrans", "AutoPeças"], [(1, 4, "08:00", "16:00")]),
        ("Dra. Beatriz Mendes", "beatriz.mendes@teleconsult.com", "456789", "MG", "(31) 96543-2109", True, date(2025, 9, 1),
         ["Sabor", "CleanTech"], [(0, 4, "10:00", "18:00")]),
        ("Dr. Lucas Rocha", "lucas.rocha@teleconsult.com", "567890", "SP", "(11) 95432-1098", False, date(2025, 11, 3),
         ["AutoPeças"], []),
    ]
    doctors = {}
    for name, email, crm, uf, tel, active, since, comps, avail in doc_data:
        u = User(name=name, email=email, role=Role.doctor, password_hash=hash_password("medico123"), is_active=active)
        db.add(u)
        db.flush()
        d = Doctor(user_id=u.id, crm=crm, uf=uf, telefone=tel, cidade="São Paulo, SP", created_at=datetime.combine(since, time()))
        db.add(d)
        db.flush()
        for i, f in enumerate(comps):
            db.add(CompanyDoctor(company_id=companies[f].id, doctor_id=d.id, since=since,
                                 coordenador=(name == "Dr. Carlos Silva" and f == "TechCorp")))
        for first, last, s, e in avail:
            for wd in range(first, last + 1):
                db.add(DoctorAvailability(doctor_id=d.id, weekday=wd, start=time.fromisoformat(s), end=time.fromisoformat(e)))
        doctors[name] = d
    carlos = doctors["Dr. Carlos Silva"]
    carlos.bio = ("Especialista em Medicina do Trabalho com 12 anos de experiência em saúde ocupacional. Formado pela USP "
                  "com residência no Hospital das Clínicas. Certificações em Audiometria Ocupacional e Espirometria.")
    carlos.certificacoes = json.dumps([
        {"name": "Medicina do Trabalho", "issuer": "AMB / ANAMT", "expiry": "12/2027"},
        {"name": "Audiometria Ocupacional", "issuer": "SBAO", "expiry": "06/2026"},
        {"name": "Espirometria Ocupacional", "issuer": "SBPT", "expiry": "09/2026"}], ensure_ascii=False)

    # ----------------------------------------------------------- Departamentos e cargos (TechCorp)
    dept_data = {
        "Produção": [("Operador de Máquina", "7211-10", ["Ruído", "Poeira"]), ("Auxiliar de Produção", "7841-05", ["Ergonômico"]),
                     ("Supervisor", "7201-05", ["Ruído"]), ("Operadora", "7211-15", ["Ruído", "Ergonômico"])],
        "Manutenção": [("Soldador", "7243-05", ["Fumos Metálicos", "Ruído", "Queimadura"]), ("Mecânico", "9113-05", ["Ergonômico", "Ruído"])],
        "Elétrica": [("Eletricista", "7321-05", ["Eletricidade", "Queda"])],
        "Logística": [("Motorista", "7823-05", ["Ergonômico", "Acidente"]), ("Estoquista", "4141-05", ["Ergonômico"])],
        "TI": [("Desenvolvedora", "2124-05", ["Ergonômico"]), ("Analista", "2124-10", ["Ergonômico"])],
        "Farmácia": [("Farmacêutica", "2234-05", ["Químico", "Biológico"])],
    }
    positions = {}
    for dname, plist in dept_data.items():
        dept = Department(company_id=tc.id, name=dname)
        db.add(dept)
        db.flush()
        for pname, cbo, rnames in plist:
            p = Position(department_id=dept.id, name=pname, cbo=cbo, risks=[risks[r] for r in rnames])
            db.add(p)
            positions[pname] = p
    db.flush()

    # ----------------------------------------------------------- Funcionários
    # (nome, base do CPF, cargo, status, nascimento, sexo, admissão, meses desde o último periódico)
    emp_data = [
        ("Maria Santos", "123456789", "Operadora", "Ativo", date(1990, 3, 15), "Feminino", date(2025, 1, 14), 2),
        ("João Pereira", "234567890", "Soldador", "Ativo", date(1987, 7, 2), "Masculino", ago(1), None),
        ("Roberto Dias", "345678901", "Motorista", "Ativo", date(1979, 11, 20), "Masculino", date(2022, 4, 1), 17),
        ("Fernanda Lima", "456789012", "Analista", "Afastado", date(1992, 5, 8), "Feminino", date(2024, 3, 15), 11.5),
        ("Carlos Mendes", "567890123", "Eletricista", "Ativo", date(1985, 1, 30), "Masculino", date(2021, 8, 10), 13),
        ("Patricia Nunes", "678901234", "Farmacêutica", "Ativo", date(1994, 9, 12), "Feminino", date(2023, 2, 1), 11.7),
        ("Lucas Rocha", "789012345", "Supervisor", "Desligado", date(1983, 6, 6), "Masculino", date(2020, 1, 5), 14),
        ("Ana Oliveira", "890123456", "Desenvolvedora", "Ativo", date(1996, 12, 1), "Feminino", date(2024, 7, 18), 4),
    ]
    emps = {}
    for name, base, cargo, status, born, sexo, adm, _ in emp_data:
        slug = name.lower().replace(" ", ".").replace("ã", "a").replace("ç", "c").replace("é", "e")
        e = Employee(company_id=tc.id, position_id=positions[cargo].id, name=name, cpf=make_cpf(base),
                     rg="12.345.678-9" if name == "Maria Santos" else None, nascimento=born, sexo=sexo,
                     email=f"{slug}@techcorp.com", telefone="(11) 98765-4321", admissao=adm,
                     status=EmployeeStatus(status))
        db.add(e)
        emps[name] = e
    # Alguns funcionários em outras empresas (para os dashboards do Admin)
    other = [("Paulo Lima", "901234567", "LogiTrans"), ("Carla Mendes", "112233445", "ConstMax"),
             ("Ricardo Souza", "223344556", "IndústMet"), ("Juliana Reis", "334455667", "FarmaBem")]
    for name, base, f in other:
        e = Employee(company_id=companies[f].id, name=name, cpf=make_cpf(base), admissao=ago(200), sexo="—",
                     email=f"{name.split()[0].lower()}@{f.lower()}.com")
        db.add(e)
        emps[name] = e
    db.flush()

    # ----------------------------------------------------------- Histórico de consultas
    def consult(emp: Employee, doctor: Doctor, tipo: ExamType, when: datetime, status: ConsultationStatus,
                result: ExamResult | None = None, minutes: int = 25, token: str | None = None, aso: bool = False,
                **record) -> Consultation:
        started = when + timedelta(minutes=2) if status not in (ConsultationStatus.agendada, ConsultationStatus.cancelada) else None
        c = Consultation(
            employee_id=emp.id, doctor_id=doctor.id, company_id=emp.company_id, tipo=tipo, scheduled_at=when,
            status=status, resultado=result, token=token or new_magic_token(),
            token_expires_at=when + timedelta(hours=24), started_at=started,
            ended_at=started + timedelta(minutes=minutes) if started and status not in (ConsultationStatus.em_andamento,) else None,
            consent_at=started,
            # Os contatos fictícios podem existir de verdade (ex.: @techcorp.com, (11) 98765-4321):
            # lembretes automáticos de consultas de demonstração nunca são enviados.
            notify_email=False, notify_sms=False, **record)
        db.add(c)
        db.flush()
        if aso:
            db.add(Aso(consultation_id=c.id, issued_at=c.ended_at or when, coordinator_name="Dr. Carlos Silva",
                       coordinator_crm="CRM/SP 123456", esocial_sent=bool(c.id % 3)))
        return c

    S, R, T = ConsultationStatus, ExamResult, ExamType
    ana_c, pedro = doctors["Dra. Ana Costa"], doctors["Dr. Pedro Alves"]

    def months_ago(m: float, hour: int = 10) -> datetime:
        d = add_months(today, -int(m)) - timedelta(days=int((m - int(m)) * 30))
        return datetime.combine(d, time(hour, 0))

    # Último periódico de cada funcionário da TechCorp (gera Em dia / Vence em Xd / Vencido)
    for name, *_rest, months in emp_data:
        if months is None:
            continue
        doctor = carlos if name in ("Maria Santos", "Roberto Dias", "Lucas Rocha") else ana_c
        consult(emps[name], doctor, T.periodico, months_ago(months), S.aso_emitido,
                R.inapto if name == "Carlos Mendes" else R.apto, aso=True,
                queixa="Sem queixas.", pa="120/80", fc="72", altura="170", peso="70", cid="Z00.0 — Exame geral",
                conduta="Apto para função. Manter acompanhamento periódico.",
                restricoes="PA elevada. Encaminhamento cardiologista." if name == "Carlos Mendes" else None)
    # Histórico extra da Maria (prontuário com 3 registros)
    consult(emps["Maria Santos"], ana_c, T.periodico, months_ago(8, 10), S.aso_emitido, R.restricoes, 35, aso=True,
            queixa="Dor lombar intermitente há 2 meses, piora ao final do dia.",
            exame_fisico="BEG, corado. PA 118/76mmHg. FC 68bpm. Coluna lombar: dor à palpação em L4-L5, Lasègue negativo bilateral.",
            cid="M54.5 — Lombalgia", conduta="Apto com restrições. Evitar carregar peso acima de 10kg. Encaminhamento para fisioterapia.",
            restricoes="Evitar carregar peso acima de 10kg", pa="118/76", fc="68", altura="165", peso="63")
    consult(emps["Maria Santos"], carlos, T.admissional, datetime.combine(date(2025, 1, 14), time(9)), S.aso_emitido, R.apto, 22,
            aso=True, queixa="Sem queixas. Nega patologias prévias.",
            exame_fisico="BEG, corado, hidratado. PA 116/74mmHg. FC 70bpm. Sem alterações ao exame físico.",
            cid="Z00.0 — Exame geral de rotina", conduta="Apto sem restrições.", pa="116/74", fc="70", altura="165", peso="60")
    consult(emps["Fernanda Lima"], carlos, T.admissional, datetime.combine(date(2024, 3, 15), time(9)), S.aso_emitido, R.apto, aso=True,
            queixa="Sem queixas.", conduta="Apto sem restrições.")

    # ----------------------------------------------------------- Agenda de hoje do Dr. Carlos
    base = _slot(now)
    # Já realizadas hoje
    consult(emps["João Pereira"], carlos, T.admissional, base - timedelta(hours=3), S.aso_pendente, R.apto, 22,
            queixa="Sem queixas.", conduta="Apto sem restrições. Início autorizado.")
    consult(emps["Roberto Dias"], carlos, T.periodico, base - timedelta(hours=2), S.aso_pendente, R.apto, 18,
            conduta="Audiometria solicitada.")
    consult(emps["Paulo Lima"], carlos, T.retorno, base - timedelta(hours=1), S.aso_emitido, R.apto, 25, aso=True)
    # Agora: magic link de demonstração
    consult(emps["Maria Santos"], carlos, T.periodico, base, S.agendada, token="demo-token")
    # Próximas
    consult(emps["Fernanda Lima"], carlos, T.retorno, base + timedelta(minutes=30), S.agendada)
    consult(emps["Carlos Mendes"], carlos, T.periodico, base + timedelta(hours=1), S.agendada)
    consult(emps["Patricia Nunes"], carlos, T.periodico, base + timedelta(hours=2), S.agendada)
    # Outros médicos (painel do admin)
    consult(emps["Ricardo Souza"], ana_c, T.admissional, base + timedelta(hours=1), S.agendada)
    consult(emps["Carla Mendes"], pedro, T.demissional, base - timedelta(hours=4), S.aso_emitido, R.apto, 15, aso=True)
    consult(emps["Juliana Reis"], ana_c, T.periodico, base - timedelta(days=1), S.cancelada)
    consult(emps["Ana Oliveira"], ana_c, T.periodico, base - timedelta(days=5), S.no_show)

    # ----------------------------------------------------------- Exames complementares
    db.add_all([
        ComplementaryExam(employee_id=emps["Maria Santos"].id, name="Audiometria", performed_at=ago(60), result="Normal", valid_until=add_months(ago(60), 12)),
        ComplementaryExam(employee_id=emps["Maria Santos"].id, name="Hemograma", performed_at=ago(400), result="Normal", valid_until=ago(35)),
        ComplementaryExam(employee_id=emps["Fernanda Lima"].id, name="Audiometria", performed_at=ago(280), result="Normal", valid_until=add_months(ago(280), 12)),
        ComplementaryExam(employee_id=emps["Fernanda Lima"].id, name="Espirometria", performed_at=None, result=None, valid_until=None),
    ])

    # ----------------------------------------------------------- CATs (S-2210)
    db.add_all([
        Cat(company_id=tc.id, employee_id=emps["Carlos Mendes"].id, tipo_cat="Inicial", tipo_acidente="Típico",
            data_acidente=datetime.combine(ago(40), time(10, 30)), horas_trabalhadas="02:30",
            local="Oficina de manutenção — bloco B", parte_corpo="Mão", lateralidade="Esquerda",
            agente_causador="Ferramenta manual (chave de boca)",
            descricao="Ao apertar um parafuso, a chave escapou e atingiu a mão esquerda, causando corte superficial.",
            houve_afastamento=False, atendimento_em=datetime.combine(ago(40), time(11, 15)),
            medico_nome="Dra. Paula Freitas", medico_crm="CRM/SP 223344", cid="S61.9",
            diagnostico="Ferimento corto-contuso superficial", esocial_sent=True,
            esocial_sent_at=datetime.combine(ago(39), time(9)), esocial_receipt="1.2.0000000012345678",
            created_by="Renata Silva", created_at=datetime.combine(ago(40), time(14))),
        Cat(company_id=tc.id, employee_id=emps["Fernanda Lima"].id, tipo_cat="Inicial", tipo_acidente="Trajeto",
            data_acidente=datetime.combine(ago(1), time(7, 40)), local="Av. Paulista, altura do nº 900",
            parte_corpo="Joelho", lateralidade="Direita", agente_causador="Queda de bicicleta",
            descricao="A caminho do trabalho, a funcionária caiu da bicicleta e machucou o joelho direito.",
            houve_afastamento=True, atendimento_em=datetime.combine(ago(1), time(8, 30)),
            medico_nome="Dr. Rafael Moura", medico_crm="CRM/SP 556677", cid="S80.0",
            diagnostico="Contusão do joelho", created_by="Renata Silva", created_at=datetime.combine(ago(1), time(10))),
    ])

    # ----------------------------------------------------------- Faturas (Financeiro)
    db.flush()
    price = 15000
    for offset in (2, 1):
        start = add_months(today.replace(day=1), -offset)
        end = add_months(start, 1)
        for comp in companies.values():
            n = db.query(Consultation).filter(
                Consultation.company_id == comp.id, Consultation.status.in_([S.aso_emitido, S.aso_pendente]),
                Consultation.scheduled_at >= datetime.combine(start, time.min),
                Consultation.scheduled_at < datetime.combine(end, time.min)).count()
            if not n:
                continue
            paid = offset == 2
            db.add(Invoice(company_id=comp.id, competencia=f"{start:%Y-%m}", exames=n, valor_centavos=n * price,
                           vencimento=end.replace(day=10), status="Paga" if paid else "Pendente",
                           paga_em=end.replace(day=8) if paid else None,
                           numero_nf=f"{2026000 + comp.id * 10 + offset}" if paid else None,
                           nf_emitida_em=end.replace(day=2) if paid else None))

    # ----------------------------------------------------------- Log e notificações
    logs = [
        (0, 5, "Consultas", "Dr. Silva finalizou consulta com Paulo Lima (Retorno)", "Dr. Carlos Silva", "LogiTrans"),
        (0, 20, "ASO", "Dr. Pedro Alves emitiu ASO para Carla Mendes — Apto (Demissional)", "Dr. Pedro Alves", "ConstMax"),
        (0, 45, "Funcionários", "Empresa FarmaBem cadastrou 12 funcionários via importação", "RH FarmaBem", "FarmaBem"),
        (0, 90, "Auth", "Admin resetou senha de Dr. Pedro Alves", "Admin Principal", "—"),
        (0, 130, "Consultas", "Funcionário Roberto Dias agendado para periódico", "Renata Silva", "TechCorp"),
        (1, 0, "Empresas", "Empresa AutoPeças Brasil cadastrada no sistema", "Admin Principal", "AutoPeças"),
        (1, 60, "Consultas", "3 consultas agendadas em lote para IndústMet", "RH IndústMet", "IndústMet"),
        (1, 300, "Auth", "Login administrativo realizado", "Admin Principal", "—"),
    ]
    for days, minutes, tp, desc, user, comp in logs:
        when = now - timedelta(days=days, minutes=minutes)
        if days == 0 and when.date() != today:
            when = datetime.combine(today, time(0, 1))
        db.add(ActivityLog(created_at=when, type=tp, description=desc, user_name=user, company_name=comp))
    notes = [
        (admin.id, "ASO pendente para João Pereira — Admissional", 5, False),
        (admin.id, "Dr. Carlos Silva finalizou consulta com Paulo Lima", 12, False),
        (admin.id, "Empresa FarmaBem importou 12 funcionários", 28, False),
        (admin.id, "Periódico vencido: Roberto Dias (TechCorp)", 60, True),
        (admin.id, "Nova empresa cadastrada: AutoPeças Brasil", 180, True),
        (rh.id, "Periódico de Roberto Dias vencido — agende agora", 10, False),
        (rh.id, "ASO de Paulo Lima disponível para download", 25, False),
        (rh.id, "Consulta de João Pereira concluída com sucesso", 60, True),
        (carlos.user_id, "Próxima consulta: Maria Santos (Periódico)", 1, False),
        (carlos.user_id, "Nova consulta agendada: Fernanda Lima — Retorno", 120, True),
    ]
    for uid, text, minutes, read in notes:
        db.add(Notification(user_id=uid, text=text, read=read, created_at=now - timedelta(minutes=minutes)))

    db.commit()
    print("[TeleConsult] Banco populado com dados de demonstração.")
