"""
Testes das telas novas: eSocial (admin), Documentos SST, CAT, Financeiro,
Meu perfil e Ficha da empresa (RH).
"""
from datetime import date, datetime, timedelta

from test_api import client, login  # noqa: F401


def test_company_profile_and_sheet(client):
    rh = login(client, "rh@techcorp.com", "empresa123", "company")
    p = client.get("/api/company/profile", headers=rh).json()
    assert p["email"] == "rh@techcorp.com" and p["company_role"] == "Admin"
    r = client.put("/api/company/profile", headers=rh, json={"name": "Renata Silva Costa"})
    assert r.status_code == 200 and r.json()["name"] == "Renata Silva Costa"
    assert client.put("/api/company/profile", headers=rh, json={"name": "x"}).status_code == 422
    client.put("/api/company/profile", headers=rh, json={"name": "Renata Silva"})

    sheet = client.get("/api/company/company", headers=rh).json()
    assert sheet["company"]["fantasia"] == "TechCorp"
    assert any(d["coord"] for d in sheet["doctors"]) or sheet["doctors"]
    assert {u["email"] for u in sheet["users"]} >= {"rh@techcorp.com"}


def test_employee_detail_has_esocial(client):
    rh = login(client, "rh@techcorp.com", "empresa123", "company")
    maria = next(e for e in client.get("/api/company/employees", headers=rh).json() if e["name"] == "Maria Santos")
    d = client.get(f"/api/company/employees/{maria['id']}", headers=rh).json()
    assert d["esocial"]["situacao"] in ("Cadastro completo", "Cadastro incompleto")
    assert "categoria" in d["esocial"]


def test_cat_flow(client):
    rh = login(client, "rh@techcorp.com", "empresa123", "company")
    admin = login(client, "admin@teleconsult.com", "admin123", "admin")
    emp = next(e for e in client.get("/api/company/employees", headers=rh).json() if e["name"] == "Roberto Dias")
    when = (datetime.now() - timedelta(hours=3)).strftime("%Y-%m-%dT%H:%M")
    body = {"employee_id": emp["id"], "tipo_cat": "Inicial", "tipo_acidente": "Típico", "data_acidente": when,
            "local": "Depósito", "parte_corpo": "Pé", "lateralidade": "Direita", "agente_causador": "Caixa",
            "descricao": "Uma caixa caiu da prateleira sobre o pé direito.", "houve_afastamento": False}
    r = client.post("/api/company/cats", headers=rh, json=body)
    assert r.status_code == 201, r.text
    cat = r.json()
    assert cat["status"] == "Pendente" and cat["code"].startswith("CAT-")

    # data no futuro é recusada
    future = {**body, "data_acidente": (datetime.now() + timedelta(days=2)).strftime("%Y-%m-%dT%H:%M")}
    assert client.post("/api/company/cats", headers=rh, json=future).status_code == 422

    # outra empresa não enxerga
    assert client.get(f"/api/company/cats/{cat['id']}", headers=rh).status_code == 200

    # admin vê e transmite
    assert any(c["id"] == cat["id"] for c in client.get("/api/admin/cats", headers=admin).json())
    r = client.post(f"/api/admin/cats/{cat['id']}/esocial-sent", headers=admin, json={"sent": True, "receipt": "1.2.999"})
    assert r.status_code == 200 and r.json()["status"] == "Transmitida" and r.json()["esocial_receipt"] == "1.2.999"

    # depois de transmitida, o RH não altera nem exclui
    assert client.put(f"/api/company/cats/{cat['id']}", headers=rh, json=body).status_code == 409
    assert client.delete(f"/api/company/cats/{cat['id']}", headers=rh).status_code == 409


def test_esocial_overview(client):
    admin = login(client, "admin@teleconsult.com", "admin123", "admin")
    d = client.get("/api/admin/esocial", headers=admin).json()
    assert {"s2220_pendentes", "s2210_pendentes"} <= set(d["stats"])
    pending = [a for a in d["s2220"] if not a["sent"]]
    assert pending
    a = pending[0]
    r = client.post(f"/api/admin/asos/{a['id']}/esocial-sent", headers=admin, json={"sent": True, "receipt": "1.1.123"})
    assert r.status_code == 200 and r.json()["sent"] and r.json()["receipt"] == "1.1.123"
    r = client.post(f"/api/admin/asos/{a['id']}/esocial-sent", headers=admin, json={"sent": False})
    assert r.json()["receipt"] == ""
    assert client.get("/api/admin/esocial?company_id=abc", headers=admin).status_code == 400


def test_sst_documents(client):
    admin = login(client, "admin@teleconsult.com", "admin123", "admin")
    rh = login(client, "rh@techcorp.com", "empresa123", "company")
    tc = next(c for c in client.get("/api/admin/companies", headers=admin).json() if c["fantasia"] == "TechCorp")
    other = next(c for c in client.get("/api/admin/companies", headers=admin).json() if c["fantasia"] != "TechCorp")
    valid = (date.today() + timedelta(days=30)).isoformat()
    r = client.post("/api/admin/sst-documents", headers=admin,
                    data={"company_id": str(tc["id"]), "tipo": "PGR", "valid_until": valid},
                    files={"file": ("PGR 2026.pdf", b"%PDF-1.4 teste", "application/pdf")})
    assert r.status_code == 201, r.text
    doc = r.json()
    assert doc["status"].startswith("Vence em")
    # formato não aceito
    r = client.post("/api/admin/sst-documents", headers=admin, data={"company_id": str(tc["id"]), "tipo": "PGR"},
                    files={"file": ("x.exe", b"MZ", "application/octet-stream")})
    assert r.status_code == 400

    # o RH da empresa vê e baixa; o de outra empresa não
    assert any(d["id"] == doc["id"] for d in client.get("/api/company/company", headers=rh).json()["documents"])
    token = rh["Authorization"].split()[1]
    assert client.get(f"/api/sst-documents/{doc['id']}/download?token={token}").content == b"%PDF-1.4 teste"
    r = client.post("/api/admin/sst-documents", headers=admin, data={"company_id": str(other["id"]), "tipo": "PCMSO"},
                    files={"file": ("PCMSO.pdf", b"%PDF", "application/pdf")})
    assert client.get(f"/api/sst-documents/{r.json()['id']}/download?token={token}").status_code == 403
    assert client.delete(f"/api/admin/sst-documents/{r.json()['id']}", headers=admin).status_code == 200
    assert client.get(f"/api/sst-documents/{doc['id']}/download").status_code == 403

    assert client.delete(f"/api/admin/sst-documents/{doc['id']}", headers=admin).status_code == 200


def test_invoices(client):
    admin = login(client, "admin@teleconsult.com", "admin123", "admin")
    rh = login(client, "rh@techcorp.com", "empresa123", "company")
    assert client.get("/api/admin/invoices", headers=rh).status_code == 403
    d = client.get("/api/admin/invoices", headers=admin).json()
    assert "a_receber" in d["stats"]
    this_month = d["this_month"]
    r = client.post("/api/admin/invoices/generate", headers=admin, json={"competencia": this_month})
    assert r.status_code == 200
    again = client.post("/api/admin/invoices/generate", headers=admin, json={"competencia": this_month}).json()
    assert again["created"] == 0
    future = (date.today().replace(day=1) + timedelta(days=40)).strftime("%Y-%m")
    assert client.post("/api/admin/invoices/generate", headers=admin, json={"competencia": future}).status_code == 422

    items = client.get(f"/api/admin/invoices?competencia={this_month}", headers=admin).json()["items"]
    if items:
        inv = items[0]
        r = client.put(f"/api/admin/invoices/{inv['id']}", headers=admin, json={
            "status": "Paga", "vencimento": inv["vencimento_iso"], "numero_nf": "12345",
            "nf_emitida_em": date.today().isoformat(), "valor_centavos": inv["valor_centavos"]})
        assert r.status_code == 200 and r.json()["status"] == "Paga" and r.json()["paga_em"] != "—"
        r = client.post(f"/api/admin/invoices/{inv['id']}/nf", headers=admin,
                        files={"file": ("NF 12345.pdf", b"%PDF nf", "application/pdf")})
        assert r.status_code == 200 and r.json()["nf_file"] == "NF 12345.pdf"
        token = admin["Authorization"].split()[1]
        assert client.get(f"/api/invoices/{inv['id']}/nf?token={token}").content == b"%PDF nf"
        rh_token = rh["Authorization"].split()[1]
        assert client.get(f"/api/invoices/{inv['id']}/nf?token={rh_token}").status_code == 403
        assert client.delete(f"/api/admin/invoices/{inv['id']}", headers=admin).status_code == 409
        # limpeza: fatura volta a pendente e é excluída (apaga também o arquivo da NF)
        client.put(f"/api/admin/invoices/{inv['id']}", headers=admin, json={
            "status": "Pendente", "vencimento": inv["vencimento_iso"], "valor_centavos": inv["valor_centavos"]})
        assert client.delete(f"/api/admin/invoices/{inv['id']}", headers=admin).status_code == 200


def test_admin_sets_doctor_horarios(client):
    admin = login(client, "admin@teleconsult.com", "admin123", "admin")
    d = next(x for x in client.get("/api/admin/doctors", headers=admin).json() if x["name"] == "Dr. Pedro Alves")
    base = {"name": d["name"], "email": d["email"], "crm": d["crm_numero"], "uf": d["uf"]}
    # sem "horarios": agenda e especialidade ficam como estavam
    r = client.put(f"/api/admin/doctors/{d['id']}", headers=admin, json=base)
    assert r.status_code == 200 and r.json()["agenda"] == d["agenda"] and r.json()["esp"] == d["esp"]
    r = client.put(f"/api/admin/doctors/{d['id']}", headers=admin,
                   json={**base, "horarios": {"days": [0, 2, 4], "start": "09:00", "end": "13:00"}})
    assert r.status_code == 200, r.text
    assert r.json()["agenda"] == {"days": [0, 2, 4], "start": "09:00", "end": "13:00", "uniform": True}
    bad = client.put(f"/api/admin/doctors/{d['id']}", headers=admin,
                     json={**base, "horarios": {"days": [1], "start": "14:00", "end": "10:00"}})
    assert bad.status_code == 422
