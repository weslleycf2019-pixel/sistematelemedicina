"""
Testes de ponta a ponta da API (rodam em um banco SQLite temporário).

    cd backend
    .venv\\Scripts\\python -m pytest -q
"""
import os
import tempfile

_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False).name
os.environ["DATABASE_URL"] = f"sqlite:///{_db}"
os.environ["DEV_MODE"] = "true"
os.environ["SEED_DEMO_DATA"] = "true"
# Nunca enviar e-mail de verdade nos testes, mesmo que o .env tenha o Gmail configurado
# (o load_dotenv não sobrescreve variáveis que já existem).
os.environ["SMTP_USER"] = ""
os.environ["SMTP_PASSWORD"] = ""
os.environ["TWILIO_ACCOUNT_SID"] = ""  # nem SMS
os.environ["TWILIO_AUTH_TOKEN"] = ""
os.environ["SMS_FROM"] = ""
# As tarefas automáticas (lembretes/no-show) são testadas chamando-as diretamente, com horário controlado.
os.environ["JOBS_ENABLED"] = "false"

from datetime import date, timedelta  # noqa: E402

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def login(client, email, password, portal):
    r = client.post("/api/auth/login", json={"email": email, "password": password, "portal": portal})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_login_errors(client):
    assert client.post("/api/auth/login", json={"email": "admin@teleconsult.com", "password": "x", "portal": "admin"}).status_code == 401
    # usuário certo, portal errado
    assert client.post("/api/auth/login", json={"email": "admin@teleconsult.com", "password": "admin123", "portal": "doctor"}).status_code == 403


def test_admin_flows(client):
    h = login(client, "admin@teleconsult.com", "admin123", "admin")
    d = client.get("/api/admin/dashboard", headers=h).json()
    assert d["stats"]["empresas_ativas"] == 7
    companies = client.get("/api/admin/companies", headers=h).json()
    assert len(companies) == 8
    assert client.get(f"/api/admin/companies/{companies[0]['id']}", headers=h).status_code == 200
    assert client.get("/api/admin/doctors", headers=h).status_code == 200
    assert client.get("/api/admin/reports?period=90 dias", headers=h).status_code == 200
    assert client.get("/api/admin/activity", headers=h).json()
    r = client.post("/api/admin/companies", headers=h, json={"razao": "Nova Ltda", "cnpj": "11.222.333/0001-81", "risco": 2,
                                                              "gestor_nome": "Gestor", "gestor_email": "gestor@nova.com"})
    assert r.status_code == 201 and "temp_password" in r.json()
    # admin não acessa endpoints do RH
    assert client.get("/api/company/dashboard", headers=h).status_code == 403


def test_company_and_doctor_flow(client):
    rh = login(client, "rh@techcorp.com", "empresa123", "company")
    assert client.get("/api/company/dashboard", headers=rh).status_code == 200
    emps = client.get("/api/company/employees", headers=rh).json()
    assert {e["periodico"] for e in emps} >= {"Em dia", "Vencido"}

    # cadastro com CPF inválido é rejeitado
    assert client.post("/api/company/employees", headers=rh, json={"nome": "Teste", "cpf": "111.111.111-11"}).status_code == 422
    r = client.post("/api/company/employees", headers=rh, json={"nome": "Novo Funcionário", "cpf": "529.982.247-25",
                                                                "email": "novo@techcorp.com"})
    assert r.status_code == 201
    new_id = r.json()["id"]

    # agenda: próximo dia útil
    doctors = client.get("/api/company/doctors", headers=rh).json()
    carlos = next(d for d in doctors if d["name"] == "Dr. Carlos Silva")
    day = date.today() + timedelta(days=1)
    while day.weekday() > 4:
        day += timedelta(days=1)
    slots = client.get(f"/api/company/slots?doctor_id={carlos['id']}&day={day}", headers=rh).json()["slots"]
    free = next(s["time"] for s in slots if s["available"])
    r = client.post("/api/company/schedule", headers=rh, json={"employee_id": new_id, "tipo": "admissional",
                                                               "doctor_id": carlos["id"], "date": str(day), "time": free})
    assert r.status_code == 201, r.text
    consultation_id, token = r.json()["id"], r.json()["token"]
    # mesmo horário de novo → conflito
    assert client.post("/api/company/schedule", headers=rh, json={"employee_id": new_id, "tipo": "periodico",
                                                                  "doctor_id": carlos["id"], "date": str(day), "time": free}).status_code == 409

    # magic link
    assert client.get(f"/api/consultation/{token}").status_code == 200
    assert client.get("/api/consultation/nao-existe").status_code == 404
    assert client.post(f"/api/consultation/{token}/consent").status_code == 200

    # médico: atende, salva prontuário, resultado e emite ASO
    doc = login(client, "carlos.silva@teleconsult.com", "medico123", "doctor")
    assert client.get("/api/doctor/dashboard", headers=doc).status_code == 200
    assert client.post(f"/api/doctor/consultations/{consultation_id}/start", headers=doc).status_code == 200
    assert client.put(f"/api/doctor/consultations/{consultation_id}/record", headers=doc,
                      json={"queixa": "Sem queixas", "pa": "120/80"}).status_code == 200
    assert client.post(f"/api/doctor/consultations/{consultation_id}/finish", headers=doc).status_code == 200
    assert client.post(f"/api/doctor/consultations/{consultation_id}/result", headers=doc,
                       json={"resultado": "inapto"}).status_code == 400  # exige restrições
    assert client.post(f"/api/doctor/consultations/{consultation_id}/result", headers=doc,
                       json={"resultado": "apto"}).status_code == 200
    r = client.post(f"/api/doctor/consultations/{consultation_id}/aso", headers=doc)
    assert r.status_code == 201
    aso_id = r.json()["aso_id"]

    # PDF do ASO: RH da empresa pode baixar; sem token, não
    rh_token = rh["Authorization"].split()[1]
    pdf = client.get(f"/api/asos/{aso_id}/pdf?token={rh_token}")
    assert pdf.status_code == 200 and pdf.content[:4] == b"%PDF"
    assert client.get(f"/api/asos/{aso_id}/pdf").status_code == 403
    assert client.get(f"/api/asos/{aso_id}/pdf?magic={token}").status_code == 200


def test_employee_code_login(client):
    r = client.post("/api/auth/employee/request-code", json={"identifier": "maria.santos@techcorp.com"})
    assert r.status_code == 200
    code = r.json()["dev_code"]
    assert client.post("/api/auth/employee/verify", json={"identifier": "maria.santos@techcorp.com", "code": "000000"}).status_code == 400
    r = client.post("/api/auth/employee/verify", json={"identifier": "maria.santos@techcorp.com", "code": code})
    assert r.status_code == 200
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    dash = client.get("/api/employee/dashboard", headers=h).json()
    assert dash["first_name"] == "Maria" and dash["exames"] >= 3
    assert len(client.get("/api/employee/records", headers=h).json()) >= 3
    # funcionário não acessa o portal do médico
    assert client.get("/api/doctor/dashboard", headers=h).status_code == 401


def test_websocket_signaling(client):
    doc = login(client, "carlos.silva@teleconsult.com", "medico123", "doctor")
    token = doc["Authorization"].split()[1]
    info = client.get("/api/consultation/demo-token").json()
    with client.websocket_connect(f"/ws/consultation/{info['id']}?token={token}") as dws:
        ice = dws.receive_json()
        assert ice["type"] == "ice-servers" and ice["servers"][0]["urls"]
        assert dws.receive_json()["type"] == "room-state"
        with client.websocket_connect(f"/ws/consultation/{info['id']}?magic=demo-token") as pws:
            assert pws.receive_json()["type"] == "ice-servers"
            assert pws.receive_json() == {"type": "room-state", "peers": ["doctor", "patient"]}
            assert dws.receive_json() == {"type": "peer-joined", "role": "patient"}
            pws.send_json({"type": "offer", "sdp": "x"})
            assert dws.receive_json() == {"type": "offer", "sdp": "x", "from": "patient"}


def test_change_password(client):
    # usa um médico que nenhum outro teste usa, para não interferir nos demais
    email = "beatriz.mendes@teleconsult.com"
    h = login(client, email, "medico123", "doctor")
    url = "/api/auth/change-password"
    assert client.post(url, json={"current_password": "medico123", "new_password": "nova-senha-1"}).status_code == 401
    assert client.post(url, headers=h, json={"current_password": "errada", "new_password": "nova-senha-1"}).status_code == 400
    assert client.post(url, headers=h, json={"current_password": "medico123", "new_password": "curta"}).status_code == 422
    assert client.post(url, headers=h, json={"current_password": "medico123", "new_password": "medico123"}).status_code == 400
    assert client.post(url, headers=h, json={"current_password": "medico123", "new_password": "nova-senha-1"}).status_code == 200
    assert client.post("/api/auth/login", json={"email": email, "password": "medico123", "portal": "doctor"}).status_code == 401
    login(client, email, "nova-senha-1", "doctor")


def test_create_admin_script(client, monkeypatch, capsys):
    import sys

    from app import create_admin

    monkeypatch.setattr(sys, "argv", ["create_admin", "--email", "Novo.Admin@Exemplo.com", "--name", "Novo Admin"])
    assert create_admin.main() == 0
    out = capsys.readouterr().out
    password = out.split("Senha provisória:")[1].split()[0]
    login(client, "novo.admin@exemplo.com", password, "admin")
    # email repetido é recusado
    assert create_admin.main() == 1


class FakeSMTP:
    """Substitui o smtplib.SMTP: guarda as mensagens em vez de enviar."""
    sent: list = []
    fail_login = False

    def __init__(self, host, port, timeout=None):
        self.host, self.port = host, port

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def starttls(self, context=None):
        pass

    def login(self, user, password):
        import smtplib
        if FakeSMTP.fail_login:
            raise smtplib.SMTPAuthenticationError(535, b"bad credentials")

    def send_message(self, msg):
        FakeSMTP.sent.append(msg)


@pytest.fixture
def fake_smtp(monkeypatch):
    from dataclasses import replace

    from app.services import mailer
    monkeypatch.setattr(mailer, "settings", replace(mailer.settings, smtp_user="teste@gmail.com", smtp_password="abcdabcdabcdabcd"))
    monkeypatch.setattr(mailer.smtplib, "SMTP", FakeSMTP)
    FakeSMTP.sent, FakeSMTP.fail_login = [], False
    return FakeSMTP


def _body(msg) -> str:
    return msg.get_body(preferencelist=("plain",)).get_content()


def test_email_invite_and_failure_rolls_back(client, fake_smtp):
    h = login(client, "admin@teleconsult.com", "admin123", "admin")
    r = client.post("/api/admin/doctors", headers=h, json={"name": "Dra. Email Teste", "email": "email.teste@exemplo.com",
                                                           "crm": "998877", "uf": "SP"})
    assert r.status_code == 201 and r.json()["email_sent"] is True
    msg = fake_smtp.sent[-1]
    assert msg["To"] == "email.teste@exemplo.com"
    assert r.json()["temp_password"] in _body(msg) and "/doctor/login" in _body(msg)

    # Falha no Gmail: responde 502 e não salva nada
    fake_smtp.fail_login = True
    r = client.post("/api/admin/doctors", headers=h, json={"name": "Dr. Sem Email", "email": "sem.email@exemplo.com",
                                                           "crm": "554433", "uf": "SP"})
    assert r.status_code == 502 and "Nada foi salvo" in r.json()["detail"]
    assert not any(d["email"] == "sem.email@exemplo.com" for d in client.get("/api/admin/doctors", headers=h).json())


def test_email_employee_code(client, fake_smtp):
    r = client.post("/api/auth/employee/request-code", json={"identifier": "patricia.nunes@techcorp.com"})
    assert r.status_code == 200
    assert r.json()["dev_code"] in _body(fake_smtp.sent[-1])
    fake_smtp.fail_login = True
    assert client.post("/api/auth/employee/request-code", json={"identifier": "patricia.nunes@techcorp.com"}).status_code == 502


def test_email_consultation_link(client, fake_smtp):
    h = login(client, "rh@techcorp.com", "empresa123", "company")
    employee = next(e for e in client.get("/api/company/employees", headers=h).json() if e["name"] == "Ana Oliveira")
    doctor = client.get("/api/company/doctors", headers=h).json()[0]
    for offset in range(1, 15):  # procura o próximo dia com horário livre
        day = (date.today() + timedelta(days=offset)).isoformat()
        free = [s["time"] for s in client.get(f"/api/company/slots?doctor_id={doctor['id']}&day={day}", headers=h).json()["slots"] if s["available"]]
        if free:
            break
    body = {"employee_id": employee["id"], "tipo": "periodico", "doctor_id": doctor["id"], "date": day, "time": free[0],
            "notify_email": True, "notify_sms": False}
    fake_smtp.fail_login = True  # e-mail falha, mas a consulta continua marcada
    r = client.post("/api/company/schedule", headers=h, json=body)
    assert r.status_code == 201 and r.json()["email_sent"] is False and r.json()["email_error"]
    fake_smtp.fail_login = False
    body["time"] = free[1]
    r = client.post("/api/company/schedule", headers=h, json=body)
    assert r.status_code == 201 and r.json()["email_sent"] is True
    assert f"/consultation/{r.json()['token']}" in _body(fake_smtp.sent[-1])


def test_admin_employees_empty_filters(client):
    h = login(client, "admin@teleconsult.com", "admin123", "admin")
    assert client.get("/api/admin/employees?company_id=&status=", headers=h).status_code == 200
    assert client.get("/api/admin/employees?company_id=abc", headers=h).status_code == 400


def test_login_rate_limit(client):
    from app.services.ratelimit import limiter
    body = {"email": "ninguem@exemplo.com", "password": "errada", "portal": "admin"}
    for _ in range(5):
        assert client.post("/api/auth/login", json=body).status_code == 401
    r = client.post("/api/auth/login", json=body)
    assert r.status_code == 429 and "Retry-After" in r.headers
    limiter.clear()


def test_forgot_and_reset_password(client, fake_smtp):
    import re
    from app.services.ratelimit import limiter
    email = "pedro.alves@teleconsult.com"
    # e-mail inexistente: mesma resposta, nada enviado
    r = client.post("/api/auth/forgot-password", json={"email": "nao.existe@exemplo.com"})
    assert r.status_code == 200 and not fake_smtp.sent
    r = client.post("/api/auth/forgot-password", json={"email": email})
    assert r.status_code == 200
    token = re.search(r"reset-password\?token=([\w-]+)", _body(fake_smtp.sent[-1])).group(1)
    old = login(client, email, "medico123", "doctor")
    assert client.post("/api/auth/reset-password", json={"token": token, "new_password": "curta"}).status_code == 422
    r = client.post("/api/auth/reset-password", json={"token": token, "new_password": "senha-nova-123"})
    assert r.status_code == 200 and r.json()["role"] == "doctor"
    # token não pode ser reutilizado; senha antiga e sessão antiga deixam de valer
    assert client.post("/api/auth/reset-password", json={"token": token, "new_password": "outra-senha-1"}).status_code == 400
    assert client.post("/api/auth/login", json={"email": email, "password": "medico123", "portal": "doctor"}).status_code == 401
    assert client.get("/api/auth/me", headers=old).status_code == 401
    login(client, email, "senha-nova-123", "doctor")
    limiter.clear()


def test_change_password_revokes_other_sessions(client):
    email = "carlos@techcorp.com"
    old = login(client, email, "empresa123", "company")
    r = client.post("/api/auth/change-password", headers=old, json={"current_password": "empresa123", "new_password": "nova-senha-rh"})
    assert r.status_code == 200
    assert client.get("/api/auth/me", headers=old).status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {r.json()['access_token']}"}).status_code == 200


def test_resend_invite_and_change_email(client, fake_smtp):
    h = login(client, "admin@teleconsult.com", "admin123", "admin")
    doctor = next(d for d in client.get("/api/admin/doctors", headers=h).json() if d["email"] == "ana.costa@teleconsult.com")
    r = client.post(f"/api/admin/users/{doctor['user_id']}/resend-invite", headers=h)
    assert r.status_code == 200 and r.json()["email_sent"] is True
    pwd = r.json()["temp_password"]
    assert pwd in _body(fake_smtp.sent[-1])
    assert client.post("/api/auth/login", json={"email": "ana.costa@teleconsult.com", "password": "medico123", "portal": "doctor"}).status_code == 401
    login(client, "ana.costa@teleconsult.com", pwd, "doctor")
    # trocar e-mail de login
    assert client.put(f"/api/admin/users/{doctor['user_id']}/email", headers=h, json={"email": "admin@teleconsult.com"}).status_code == 409
    assert client.put(f"/api/admin/users/{doctor['user_id']}/email", headers=h, json={"email": "invalido"}).status_code == 422
    assert client.put(f"/api/admin/users/{doctor['user_id']}/email", headers=h, json={"email": "Ana.Nova@Exemplo.com"}).status_code == 200
    login(client, "ana.nova@exemplo.com", pwd, "doctor")
    # admin não reenvia para si mesmo
    me = client.get("/api/auth/me", headers=h).json()
    assert client.post(f"/api/admin/users/{me['id']}/resend-invite", headers=h).status_code == 400


def _new_consultation(when, status=None):
    """Cria uma consulta direto no banco para testar as tarefas automáticas."""
    from app.database import SessionLocal
    from app.models import Consultation, ConsultationStatus, Doctor, Employee, ExamType, User
    from app.security import new_magic_token
    with SessionLocal() as db:
        e = db.query(Employee).filter(Employee.email == "fernanda.lima@techcorp.com").one()
        d = db.query(Doctor).join(User).filter(User.email == "carlos.silva@teleconsult.com").one()
        c = Consultation(employee_id=e.id, doctor_id=d.id, company_id=e.company_id, tipo=ExamType.retorno, scheduled_at=when,
                         status=status or ConsultationStatus.agendada, token=new_magic_token(),
                         token_expires_at=when + timedelta(hours=24))
        db.add(c)
        db.commit()
        return c.id


def _consultation(cid):
    from app.database import SessionLocal
    from app.models import Consultation
    with SessionLocal() as db:
        return db.get(Consultation, cid)


def test_jobs_reminders_and_no_show(client, fake_smtp):
    from datetime import datetime

    from app.database import SessionLocal
    from app.services import jobs
    now = datetime.now().replace(microsecond=0)
    tomorrow = _new_consultation(now + timedelta(hours=23))
    soon = _new_consultation(now + timedelta(minutes=50))
    late = _new_consultation(now - timedelta(minutes=20))

    with SessionLocal() as db:
        jobs._remind_employees(db, now)
    subjects = [m["Subject"] for m in fake_smtp.sent]
    assert any("amanhã" in s for s in subjects) and any("em 1 hora" in s for s in subjects)
    assert _consultation(tomorrow).reminder_24h_at and _consultation(soon).reminder_1h_at
    # rodar de novo não repete o envio
    count = len(fake_smtp.sent)
    with SessionLocal() as db:
        jobs._remind_employees(db, now)
    assert len(fake_smtp.sent) == count

    with SessionLocal() as db:
        jobs._remind_doctors(db, now + timedelta(minutes=40))  # a consulta "soon" fica a 10 min
    assert _consultation(soon).doctor_reminder_at and "Consulta às" in fake_smtp.sent[-1]["Subject"]

    with SessionLocal() as db:
        assert jobs._mark_no_shows(db, now) >= 1
    assert _consultation(late).status.value == "No-show"
    assert _consultation(tomorrow).status.value == "Agendada"


def test_schedule_close_to_now_skips_24h_reminder(client):
    from datetime import datetime

    from app.models import Consultation
    from app.services.jobs import mark_covered_reminders
    now = datetime.now()
    c = Consultation(scheduled_at=now + timedelta(hours=5))
    mark_covered_reminders(c, now)
    assert c.reminder_24h_at == now and c.reminder_1h_at is None


def test_jobs_overdue_alert_once_a_week(client, fake_smtp):
    from datetime import datetime

    from app.database import SessionLocal
    from app.services import jobs
    monday = datetime(2030, 1, 7, 9, 0)  # uma segunda-feira
    with SessionLocal() as db:
        sent = jobs._overdue_alert(db, monday)
    assert sent >= 1 and "vencido" in fake_smtp.sent[-1]["Subject"]
    with SessionLocal() as db:
        assert jobs._overdue_alert(db, monday) == 0           # mesma semana: não repete
        assert jobs._overdue_alert(db, monday + timedelta(days=1)) == 0  # terça: não envia


def test_turn_credentials(monkeypatch):
    import base64
    import hashlib
    import hmac

    from app.services.turn import ice_servers
    monkeypatch.delenv("TURN_URLS", raising=False)
    assert len(ice_servers()) == 1  # só STUN
    monkeypatch.setenv("TURN_URLS", "turn:turn.exemplo.com:3478, turns:turn.exemplo.com:5349")
    monkeypatch.setenv("TURN_SECRET", "segredo")
    turn = ice_servers("c1-doctor")[1]
    assert turn["urls"] == ["turn:turn.exemplo.com:3478", "turns:turn.exemplo.com:5349"]
    expected = base64.b64encode(hmac.new(b"segredo", turn["username"].encode(), hashlib.sha1).digest()).decode()
    assert turn["credential"] == expected and turn["username"].endswith(":c1-doctor")


def _test_pfx(password: bytes) -> bytes:
    """Certificado de teste com O=ICP-Brasil (autoassinado: serve só para testar a mecânica)."""
    from datetime import datetime, timezone

    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.hazmat.primitives.serialization import pkcs12
    from cryptography.x509.oid import NameOID
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = x509.Name([x509.NameAttribute(NameOID.COUNTRY_NAME, "BR"), x509.NameAttribute(NameOID.ORGANIZATION_NAME, "ICP-Brasil"),
                      x509.NameAttribute(NameOID.COMMON_NAME, "CARLOS SILVA:12345678909")])
    now = datetime.now(timezone.utc)
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key())
            .serial_number(x509.random_serial_number()).not_valid_before(now - timedelta(days=1)).not_valid_after(now + timedelta(days=365))
            .add_extension(x509.KeyUsage(digital_signature=True, content_commitment=True, key_encipherment=False, data_encipherment=False,
                                         key_agreement=False, key_cert_sign=False, crl_sign=False, encipher_only=False, decipher_only=False), critical=True)
            .sign(key, hashes.SHA256()))
    return pkcs12.serialize_key_and_certificates(b"teste", key, cert, None, serialization.BestAvailableEncryption(password))


def test_aso_digital_signature(client):
    from io import BytesIO

    from pyhanko.pdf_utils.reader import PdfFileReader
    from pyhanko.sign.validation import validate_pdf_signature

    from app.services.ratelimit import limiter
    h = login(client, "carlos.silva@teleconsult.com", "medico123", "doctor")
    pfx = _test_pfx(b"senha-cert")
    files = {"file": ("cert.pfx", pfx, "application/x-pkcs12")}
    assert client.post("/api/doctor/certificate", headers=h, files=files, data={"password": "errada"}).status_code == 400
    r = client.post("/api/doctor/certificate", headers=h, files=files, data={"password": "senha-cert"})
    assert r.status_code == 200 and r.json()["subject"] == "CARLOS SILVA:12345678909"
    assert client.get("/api/doctor/profile", headers=h).json()["certificado"]["subject"] == "CARLOS SILVA:12345678909"

    aso_id = next(c["aso_id"] for c in client.get("/api/doctor/consultations", headers=h).json() if c["aso_id"])
    assert client.post(f"/api/doctor/asos/{aso_id}/sign", headers=h, json={"password": "errada"}).status_code == 400
    r = client.post(f"/api/doctor/asos/{aso_id}/sign", headers=h, json={"password": "senha-cert"})
    assert r.status_code == 200
    token = h["Authorization"].split()[1]
    pdf = client.get(f"/api/asos/{aso_id}/pdf?token={token}").content
    reader = PdfFileReader(BytesIO(pdf))
    status = validate_pdf_signature(reader.embedded_signatures[0])
    assert status.intact and status.valid  # íntegro e criptograficamente válido
    # sem certificado: não assina
    assert client.delete("/api/doctor/certificate", headers=h).status_code == 200
    other = next(c["aso_id"] for c in client.get("/api/doctor/consultations", headers=h).json() if c["aso_id"] and c["aso_id"] != aso_id)
    assert client.post(f"/api/doctor/asos/{other}/sign", headers=h, json={"password": "x"}).status_code == 400
    limiter.clear()


def test_certificate_must_be_icp_brasil():
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.hazmat.primitives.serialization import pkcs12
    from cryptography.x509.oid import NameOID
    from datetime import datetime, timezone

    from app.services.signing import CertificateError, inspect_certificate
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Qualquer")])
    now = datetime.now(timezone.utc)
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key())
            .serial_number(1).not_valid_before(now - timedelta(days=1)).not_valid_after(now + timedelta(days=1)).sign(key, hashes.SHA256()))
    pfx = pkcs12.serialize_key_and_certificates(b"x", key, cert, None, serialization.BestAvailableEncryption(b"s"))
    with pytest.raises(CertificateError, match="ICP-Brasil"):
        inspect_certificate(pfx, "s")


def test_esocial_s2220(client):
    import io
    import xml.etree.ElementTree as ET
    import zipfile
    h = login(client, "rh@techcorp.com", "empresa123", "company")
    asos = client.get("/api/company/asos", headers=h).json()
    a = next(x for x in asos if x["func"] == "Maria Santos")
    r = client.get(f"/api/company/asos/{a['id']}/esocial", headers=h)
    assert r.status_code == 400 and "matrícula" in r.json()["detail"]
    emp = next(e for e in client.get("/api/company/employees", headers=h).json() if e["name"] == "Maria Santos")
    assert client.put(f"/api/company/employees/{emp['id']}", headers=h, json={"matricula": " 000123 "}).status_code == 200

    r = client.get(f"/api/company/asos/{a['id']}/esocial", headers=h)
    assert r.status_code == 200 and r.headers["content-type"].startswith("application/xml")
    ns = {"e": "http://www.esocial.gov.br/schema/evt/evtMonit/v_S_01_03_00"}
    root = ET.fromstring(r.content)
    evt = root.find("e:evtMonit", ns)
    assert len(evt.get("Id")) == 36 and evt.get("Id").startswith("ID1")
    assert evt.find("e:ideVinculo/e:cpfTrab", ns).text.isdigit()
    assert evt.find("e:ideVinculo/e:matricula", ns).text == "000123"
    assert evt.find("e:exMedOcup/e:aso/e:resAso", ns).text in ("1", "2")
    assert evt.find("e:exMedOcup/e:respMonit/e:ufCRM", ns).text == "SP"

    z = zipfile.ZipFile(io.BytesIO(client.get("/api/company/esocial/pending.zip", headers=h).content))
    assert any(n.startswith("S-2220_") for n in z.namelist()) and "LEIA-ME_pendencias.txt" in z.namelist()
    assert client.post(f"/api/company/asos/{a['id']}/esocial-sent", headers=h, json={"sent": True}).json()["esocial_sent"] is True
    # outra empresa não acessa
    other = login(client, "admin@teleconsult.com", "admin123", "admin")
    assert client.get(f"/api/company/asos/{a['id']}/esocial", headers=other).status_code == 403


def test_spa_does_not_serve_files_outside_build(client):
    from app import main
    if not main.DIST.exists():
        pytest.skip("frontend/dist não gerado")
    for path in ("/..%2F..%2Fbackend%2Frequirements.txt", "/..%2F..%2Fbackend%2Fapp%2Fconfig.py", "/%2e%2e/%2e%2e/backend/requirements.txt"):
        r = client.get(path)
        assert b"fastapi" not in r.content and b"SECRET_KEY" not in r.content, path


def test_copy_data_to_empty_database(client, tmp_path):
    from sqlalchemy import create_engine, func, select

    from app.copy_data import copy_all
    from app.models import Consultation, User
    dst = f"sqlite:///{(tmp_path / 'destino.db').as_posix()}"
    counts = copy_all(os.environ["DATABASE_URL"], dst)
    assert counts["users"] > 0 and counts["consultations"] > 0
    with create_engine(dst).connect() as c:
        assert c.execute(select(func.count()).select_from(User.__table__)).scalar() == counts["users"]
        assert c.execute(select(func.count()).select_from(Consultation.__table__)).scalar() == counts["consultations"]
    with pytest.raises(SystemExit, match="já tem dados"):
        copy_all(os.environ["DATABASE_URL"], dst)


def test_document_upload_and_download(client):
    from app.database import SessionLocal
    from app.models import Document
    h = login(client, "carlos.silva@teleconsult.com", "medico123", "doctor")
    cid = client.get("/api/doctor/consultations", headers=h).json()[0]["id"]
    r = client.post(f"/api/doctor/consultations/{cid}/documents", headers=h,
                    files={"file": ("receita.pdf", b"%PDF-1.4 teste", "application/pdf")}, data={"kind": "Receitas"})
    assert r.status_code == 201
    with SessionLocal() as db:
        stored = db.get(Document, r.json()["id"]).path
    assert "/" not in stored and "\\" not in stored  # só o nome, sem a pasta
    token = h["Authorization"].split()[1]
    d = client.get(f"/api/documents/{r.json()['id']}/download?token={token}")
    assert d.status_code == 200 and d.content == b"%PDF-1.4 teste"
