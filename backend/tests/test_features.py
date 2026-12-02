"""
Testes das funcionalidades: cancelar/remarcar consulta, SMS, exames complementares,
edição/exclusão de departamentos, cargos e riscos, e acesso dos usuários da empresa.

Usa o mesmo banco temporário e o mesmo cliente do test_api (importados de lá).
"""
from datetime import date, timedelta

from test_api import client, login  # noqa: F401  (fixture + helper, com o ambiente de teste já configurado)


def _next_business_day(offset: int = 1) -> date:
    day = date.today() + timedelta(days=offset)
    while day.weekday() > 4:
        day += timedelta(days=1)
    return day


def _free_slots(client, rh, doctor_id, day):
    slots = client.get(f"/api/company/slots?doctor_id={doctor_id}&day={day}", headers=rh).json()["slots"]
    return [s["time"] for s in slots if s["available"]]


def test_normalize_phone():
    from app.services.sms import normalize_phone
    assert normalize_phone("(21) 99999-8888") == "+5521999998888"
    assert normalize_phone("+55 11 3222-4000") == "+551132224000"
    assert normalize_phone("021 99999-8888") == "+5521999998888"
    assert normalize_phone("12345") is None and normalize_phone(None) is None


def test_cancel_and_reschedule(client):
    rh = login(client, "rh@techcorp.com", "empresa123", "company")
    emp = client.post("/api/company/employees", headers=rh, json={
        "nome": "Paciente Remarcação", "cpf": "390.533.447-05", "email": "remarca@techcorp.com",
        "telefone": "(11) 98888-7777"}).json()
    carlos = next(d for d in client.get("/api/company/doctors", headers=rh).json() if d["name"] == "Dr. Carlos Silva")
    day = _next_business_day(2)
    t1, t2 = _free_slots(client, rh, carlos["id"], day)[:2]
    r = client.post("/api/company/schedule", headers=rh, json={"employee_id": emp["id"], "tipo": "periodico",
                                                               "doctor_id": carlos["id"], "date": str(day), "time": t1,
                                                               "notify_email": True, "notify_sms": True})
    assert r.status_code == 201, r.text
    first = r.json()
    # sem Twilio configurado: a consulta é criada e o RH recebe o aviso
    assert first["sms_sent"] is False and "não configurado" in first["sms_error"]

    # remarcar: a antiga vira Cancelada, com link morto; a nova tem link novo
    r = client.post(f"/api/company/consultations/{first['id']}/reschedule", headers=rh,
                    json={"doctor_id": carlos["id"], "date": str(day), "time": t2})
    assert r.status_code == 200, r.text
    new = r.json()
    assert new["id"] != first["id"] and new["token"] != first["token"] and new["hora"] == t2
    assert client.get(f"/api/consultation/{first['token']}").status_code == 404
    assert client.get(f"/api/consultation/{new['token']}").status_code == 200
    items = {c["id"]: c for c in client.get("/api/company/consultations", headers=rh).json()}
    assert items[first["id"]]["status"] == "Cancelada" and "Remarcada" in items[first["id"]]["obs"]
    assert t1 in _free_slots(client, rh, carlos["id"], day)  # horário antigo liberado
    # a cancelada não pode ser remarcada de novo
    assert client.post(f"/api/company/consultations/{first['id']}/reschedule", headers=rh,
                       json={"doctor_id": carlos["id"], "date": str(day), "time": t1}).status_code == 409
    # remarcar para horário ocupado: 409 e nada muda
    busy = client.post("/api/company/schedule", headers=rh, json={"employee_id": emp["id"], "tipo": "periodico",
                                                                  "doctor_id": carlos["id"], "date": str(day), "time": t1}).json()
    assert client.post(f"/api/company/consultations/{new['id']}/reschedule", headers=rh,
                       json={"doctor_id": carlos["id"], "date": str(day), "time": t1}).status_code == 409
    assert client.get(f"/api/consultation/{new['token']}").status_code == 200

    # cancelar
    r = client.post(f"/api/company/consultations/{new['id']}/cancel", headers=rh, json={"reason": "Funcionário de férias"})
    assert r.status_code == 200 and r.json()["status"] == "Cancelada"
    assert client.get(f"/api/consultation/{new['token']}").status_code == 404
    assert client.post(f"/api/company/consultations/{new['id']}/cancel", headers=rh, json={}).status_code == 409
    # outra empresa não mexe nas consultas da TechCorp
    other = login(client, "rh@logitrans.com", "empresa123", "company")
    assert client.post(f"/api/company/consultations/{busy['id']}/cancel", headers=other, json={}).status_code == 404
    assert client.post(f"/api/company/consultations/{busy['id']}/cancel", headers=rh, json={}).status_code == 200


def test_employee_code_by_sms_when_no_email(client):
    rh = login(client, "rh@techcorp.com", "empresa123", "company")
    client.post("/api/company/employees", headers=rh, json={"nome": "Sem Email", "cpf": "714.602.380-01",
                                                          "telefone": "(11) 97777-1234"})
    r = client.post("/api/auth/employee/request-code", json={"identifier": "714.602.380-01"})
    assert r.status_code == 200, r.text
    assert r.json()["sent_to"] == "celular final 1234" and r.json()["dev_code"]


def test_complementary_exams(client):
    rh = login(client, "rh@techcorp.com", "empresa123", "company")
    emp = next(e for e in client.get("/api/company/employees", headers=rh).json() if e["name"] == "Maria Santos")
    r = client.post(f"/api/company/employees/{emp['id']}/exams", headers=rh, json={
        "name": "Audiometria", "performed_at": str(date.today() - timedelta(days=30)), "result": "Normal",
        "valid_until": str(date.today() + timedelta(days=335))})
    assert r.status_code == 201, r.text
    exam = r.json()
    assert exam["ok"] is True and exam["result"] == "Normal"
    # validade antes da realização → 400; realização no futuro → 400
    assert client.put(f"/api/company/exams/{exam['id']}", headers=rh, json={
        "name": "Audiometria", "performed_at": str(date.today()),
        "valid_until": str(date.today() - timedelta(days=1))}).status_code == 400
    assert client.post(f"/api/company/employees/{emp['id']}/exams", headers=rh, json={
        "name": "Hemograma", "performed_at": str(date.today() + timedelta(days=3))}).status_code == 400
    assert any(x["id"] == exam["id"] for x in client.get(f"/api/company/employees/{emp['id']}/exams", headers=rh).json())
    adm = login(client, "admin@teleconsult.com", "admin123", "admin")
    assert any(x["id"] == exam["id"] for x in client.get(f"/api/admin/employees/{emp['id']}", headers=adm).json()["exams"])
    # vencido
    r = client.put(f"/api/admin/exams/{exam['id']}", headers=adm, json={
        "name": "Audiometria", "performed_at": str(date.today() - timedelta(days=400)),
        "valid_until": str(date.today() - timedelta(days=35))})
    assert r.status_code == 200 and r.json()["ok"] is False
    # isolamento entre empresas
    other = login(client, "rh@logitrans.com", "empresa123", "company")
    assert client.delete(f"/api/company/exams/{exam['id']}", headers=other).status_code == 404
    assert client.get(f"/api/company/employees/{emp['id']}/exams", headers=other).status_code == 404
    assert client.delete(f"/api/company/exams/{exam['id']}", headers=rh).status_code == 200
    assert not any(x["id"] == exam["id"] for x in client.get(f"/api/company/employees/{emp['id']}/exams", headers=rh).json())


def test_edit_and_delete_departments_and_positions(client):
    rh = login(client, "rh@techcorp.com", "empresa123", "company")
    d1 = client.post("/api/company/departments", headers=rh, json={"name": "Depto Temporário"}).json()["id"]
    d2 = client.post("/api/company/departments", headers=rh, json={"name": "Depto Destino"}).json()["id"]
    p = client.post(f"/api/company/departments/{d1}/positions", headers=rh, json={"name": "Cargo X", "cbo": "1234-56"}).json()["id"]
    assert client.put(f"/api/company/departments/{d1}", headers=rh, json={"name": "Depto Renomeado"}).status_code == 200
    assert client.put(f"/api/company/departments/{d1}", headers=rh, json={"name": "Depto Destino"}).status_code == 409
    # mover o cargo para outro departamento e renomear
    assert client.put(f"/api/company/positions/{p}", headers=rh,
                      json={"name": "Cargo Y", "cbo": "", "department_id": d2}).status_code == 200
    depts = {d["id"]: d for d in client.get("/api/company/departments", headers=rh).json()}
    assert depts[d1]["name"] == "Depto Renomeado" and not depts[d1]["positions"]
    assert depts[d2]["positions"][0]["cargo"] == "Cargo Y"
    # com funcionário vinculado não exclui (nem o cargo, nem o departamento)
    emp = client.post("/api/company/employees", headers=rh,
                      json={"nome": "Func Cargo Y", "cpf": "248.438.034-80", "position_id": p}).json()
    assert client.delete(f"/api/company/positions/{p}", headers=rh).status_code == 409
    r = client.delete(f"/api/company/departments/{d2}", headers=rh)
    assert r.status_code == 409 and "Func Cargo Y" in r.json()["detail"]
    other = login(client, "rh@logitrans.com", "empresa123", "company")
    assert client.delete(f"/api/company/departments/{d1}", headers=other).status_code == 404
    assert client.delete(f"/api/company/positions/{p}", headers=other).status_code == 404
    # mudando o funcionário de cargo, o cargo antigo e o departamento vazio podem ser excluídos
    cargo_z = client.post(f"/api/company/departments/{d1}/positions", headers=rh, json={"name": "Cargo Z"}).json()["id"]
    assert client.put(f"/api/company/employees/{emp['id']}", headers=rh, json={"position_id": cargo_z}).status_code == 200
    assert client.delete(f"/api/company/positions/{p}", headers=rh).status_code == 200
    assert client.delete(f"/api/company/departments/{d2}", headers=rh).status_code == 200


def test_edit_and_delete_risks(client):
    adm = login(client, "admin@teleconsult.com", "admin123", "admin")
    rid = client.post("/api/admin/risks", headers=adm, json={"name": "Vibração Teste", "tipo": "Físico"}).json()["id"]
    assert client.put(f"/api/admin/risks/{rid}", headers=adm, json={
        "name": "Vibração de Corpo Inteiro", "tipo": "Físico", "codigo_esocial": "02.01.003",
        "exames": "Avaliação clínica"}).status_code == 200
    risks = {r["id"]: r for r in client.get("/api/admin/settings", headers=adm).json()["risks"]}
    assert risks[rid]["n"] == "Vibração de Corpo Inteiro" and risks[rid]["c"] == "02.01.003"
    assert client.post("/api/admin/risks", headers=adm, json={"name": "Xyz", "tipo": "Inventado"}).status_code == 422
    # vinculado a um cargo: não exclui
    rh = login(client, "rh@techcorp.com", "empresa123", "company")
    d = client.post("/api/company/departments", headers=rh, json={"name": "Depto Risco"}).json()["id"]
    p = client.post(f"/api/company/departments/{d}/positions", headers=rh, json={"name": "Operador de Martelete"}).json()["id"]
    client.put(f"/api/company/positions/{p}/risks", headers=rh, json={"risk_ids": [rid]})
    assert client.delete(f"/api/admin/risks/{rid}", headers=adm).status_code == 409
    client.put(f"/api/company/positions/{p}/risks", headers=rh, json={"risk_ids": []})
    assert client.delete(f"/api/admin/risks/{rid}", headers=adm).status_code == 200
    assert client.delete(f"/api/company/departments/{d}", headers=rh).status_code == 200


def test_company_user_access_and_role(client):
    adm = login(client, "admin@teleconsult.com", "admin123", "admin")
    tc = next(c for c in client.get("/api/admin/companies", headers=adm).json() if c["fantasia"] == "TechCorp")
    users = {u["email"]: u for u in client.get(f"/api/admin/companies/{tc['id']}", headers=adm).json()["users"]}
    ana, renata = users["ana@techcorp.com"], users["rh@techcorp.com"]
    ana_h = login(client, "ana@techcorp.com", "empresa123", "company")
    assert client.patch(f"/api/admin/users/{ana['id']}/status", headers=adm, json={"active": False}).status_code == 200
    # a sessão aberta deixa de funcionar e o login é recusado
    assert client.get("/api/company/dashboard", headers=ana_h).status_code == 401
    assert client.post("/api/auth/login", json={"email": "ana@techcorp.com", "password": "empresa123",
                                                "portal": "company"}).status_code == 403
    users = {u["email"]: u for u in client.get(f"/api/admin/companies/{tc['id']}", headers=adm).json()["users"]}
    assert users["ana@techcorp.com"]["active"] is False
    assert client.patch(f"/api/admin/users/{ana['id']}/status", headers=adm, json={"active": True}).status_code == 200
    login(client, "ana@techcorp.com", "empresa123", "company")
    # único Admin ativo: não pode ser rebaixado nem desativado
    assert client.put(f"/api/admin/users/{renata['id']}/company-role", headers=adm,
                      json={"company_role": "Operador"}).status_code == 409
    assert client.patch(f"/api/admin/users/{renata['id']}/status", headers=adm, json={"active": False}).status_code == 409
    # promove a Ana; aí a Renata pode ser rebaixada (e volta tudo como estava)
    assert client.put(f"/api/admin/users/{ana['id']}/company-role", headers=adm, json={"company_role": "Admin"}).status_code == 200
    assert client.put(f"/api/admin/users/{renata['id']}/company-role", headers=adm,
                      json={"company_role": "Operador"}).status_code == 200
    client.put(f"/api/admin/users/{renata['id']}/company-role", headers=adm, json={"company_role": "Admin"})
    client.put(f"/api/admin/users/{ana['id']}/company-role", headers=adm, json={"company_role": "Operador"})
    assert client.put(f"/api/admin/users/{ana['id']}/company-role", headers=adm,
                      json={"company_role": "Chefe"}).status_code == 422
    # vale só para usuários de empresa
    doctor_user = client.get("/api/admin/doctors", headers=adm).json()[0]["user_id"]
    assert client.patch(f"/api/admin/users/{doctor_user}/status", headers=adm, json={"active": False}).status_code == 400


def test_demo_quick_login(client):
    info = client.get("/api/auth/demo").json()
    assert info["enabled"] is True and set(info["accounts"]) == {"admin", "company", "doctor", "employee"}
    for portal, path in (("admin", "/api/admin/dashboard"), ("company", "/api/company/dashboard"),
                         ("doctor", "/api/auth/me"), ("employee", "/api/employee/dashboard")):
        r = client.post("/api/auth/demo-login", json={"portal": portal})
        assert r.status_code == 200, r.text
        assert client.get(path, headers={"Authorization": f"Bearer {r.json()['access_token']}"}).status_code == 200
    assert client.post("/api/auth/demo-login", json={"portal": "root"}).status_code == 422


def test_demo_quick_login_off_with_real_data(client, monkeypatch):
    from app.routers import auth
    monkeypatch.setattr(auth, "demo_enabled", lambda: False)
    assert client.get("/api/auth/demo").json() == {"enabled": False, "accounts": {}}
    assert client.post("/api/auth/demo-login", json={"portal": "admin"}).status_code == 404
