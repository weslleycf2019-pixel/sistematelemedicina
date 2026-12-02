# TeleConsult — Plataforma de Telemedicina Ocupacional

Sistema completo de telemedicina ocupacional:

- **Front-end**: React + TypeScript + Tailwind, com o mesmo visual do protótipo do Figma.
- **Back-end**: Python (FastAPI + SQLAlchemy).

> 📘 A explicação de cada etapa do código está em **[docs/EXPLICACAO.md](docs/EXPLICACAO.md)**.

## Requisitos

- Python 3.11 ou mais novo (testado no 3.13)
- Node.js 18 ou mais novo (testado no 26)

## Como rodar (desenvolvimento)

Abra **dois terminais**.

**Terminal 1 — back-end (Python):**

```powershell
cd backend
python -m venv .venv                 # só na primeira vez
.venv\Scripts\activate
pip install -r requirements.txt      # só na primeira vez
copy .env.example .env               # só na primeira vez (opcional)
uvicorn app.main:app --reload
```

A API sobe em http://localhost:8000. A documentação interativa fica em **http://localhost:8000/docs**.

**Terminal 2 — front-end:**

```powershell
cd frontend
npm install                          # só na primeira vez
npm run dev
```

Abra **http://localhost:5173**.

## Logins de demonstração

| Portal | Acesso |
|---|---|
| Painel Administrativo | `admin@teleconsult.com` / `admin123` |
| Portal da Empresa (RH) | `rh@techcorp.com` / `empresa123` |
| Portal do Médico | `carlos.silva@teleconsult.com` / `medico123` |
| Área do Funcionário | `maria.santos@techcorp.com` (o código de 6 dígitos aparece na tela em modo DEV) |
| Teleconsulta (magic link) | http://localhost:5173/consultation/demo-token |

Esses logins só existem quando `SEED_DEMO_DATA=true` e o banco está vazio. Para recomeçar com os dados de demonstração do zero, pare o back-end, apague `backend/teleconsult.db` e suba de novo.

## Primeiro acesso com dados reais (sem demonstração)

Com `SEED_DEMO_DATA=false` no `backend/.env`, o banco começa vazio. Crie o primeiro administrador pelo terminal (dentro de `backend/`):

```powershell
.venv\Scripts\python -m app.create_admin --email voce@empresa.com --name "Seu Nome"
```

O comando mostra uma senha provisória uma única vez. Entre em `/admin/login` e troque-a em **menu do usuário → Trocar senha**. Os demais cadastros (empresas, médicos, outros admins) são feitos pelo painel; cada novo usuário também recebe uma senha provisória e pode trocá-la pelo mesmo menu.

## Envio de e-mail (Gmail)

O sistema envia por e-mail os convites (senha provisória de admins, RH e médicos), o código de acesso do funcionário e o link da teleconsulta.

1. Na conta Google que vai enviar os e-mails, ative a **verificação em duas etapas**.
2. Crie uma **senha de app** em https://myaccount.google.com/apppasswords (16 letras).
3. No `backend/.env`, preencha `SMTP_USER` (o endereço Gmail) e `SMTP_PASSWORD` (a senha de app) e reinicie o back-end.
4. Teste: `.venv\Scripts\python -m app.services.mailer destino@exemplo.com` (dentro de `backend/`).

Sem esses dois campos nada é enviado e o conteúdo aparece só no terminal do back-end. Com o envio funcionando, mude `DEV_MODE=false` para que senhas e códigos deixem de aparecer na tela. O Gmail comum envia até cerca de 500 e-mails por dia.

## Envio de SMS (Twilio, opcional)

Com o SMS configurado, o RH pode marcar **"Enviar o link por SMS"** ao agendar ou remarcar, os lembretes de 24h e 1h também vão por SMS, e o funcionário sem e-mail recebe o código de acesso no celular.

1. Crie uma conta em https://www.twilio.com e compre um número que envie SMS para o Brasil (ou crie um *Messaging Service*).
2. No `backend/.env`, preencha `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` (painel → Account Info) e `SMS_FROM` (o número, `+1...`, ou o SID do Messaging Service, `MG...`). Reinicie o back-end.
3. Teste: `.venv\Scripts\python -m app.services.sms 21999998888` (dentro de `backend/`).

O telefone do funcionário pode estar em qualquer formato brasileiro, como `(21) 99999-8888`. Sem a configuração, nenhum SMS é enviado e o texto aparece só no terminal. O WhatsApp não está incluído: mensagens iniciadas pela empresa exigem modelos aprovados pela Meta.

## Testar a videochamada

1. Numa janela, entre como médico → **Agenda do Dia** → consulta de Maria Santos → **Entrar na sala** → **Entrar na Consulta**.
2. Numa **janela anônima** (ou outro navegador), abra `http://localhost:5173/consultation/demo-token`, aceite o termo e entre na sala de espera.
3. O paciente é conectado automaticamente quando o médico está na sala.
4. O médico preenche o prontuário, encerra a chamada, registra o resultado e emite o ASO (PDF).

Câmera e microfone funcionam em `localhost`. Para usar em outros computadores é preciso HTTPS (exigência dos navegadores para WebRTC), que a configuração de produção já inclui.

## Testes automatizados

```powershell
cd backend
.venv\Scripts\python -m pytest -q
```

## Recursos de operação

| Recurso | Onde |
|---|---|
| Esqueci minha senha (link por e-mail, vale 1h) | Telas de login |
| Cancelar / remarcar consulta (o funcionário recebe aviso e link novo) | Empresa → Consultas → clicar na consulta |
| Exames complementares (audiometria, hemograma...) com validade | Empresa → Funcionários (menu ⋯); Admin → ficha do funcionário |
| Renomear / mover / excluir departamentos e cargos | Empresa → Departamentos (menu ⋯) |
| Editar / excluir riscos ocupacionais | Admin → Configurações → Riscos Ocupacionais |
| Alterar perfil / remover acesso de usuário da empresa | Admin → Empresa → Usuários do Portal (menu ⋯) |
| Reenviar convite / alterar e-mail de login | Admin → Médicos e Admin → Empresa → Usuários do Portal (menu ⋯) |
| Limite de tentativas (5 senhas erradas por e-mail a cada 15 min) | Automático |
| Lembretes 24h e 1h antes, aviso ao médico 15 min antes, no-show automático, alerta semanal de vencidos | Automático (liga/desliga em Admin → Configurações) |
| Certificado A1 e assinatura digital do ASO (PAdES/ICP-Brasil) | Médico → Perfil; Médico → pós-consulta |
| XML do eSocial S-2220 (individual ou ZIP dos pendentes) | Empresa → ASOs |
| Servidor TURN para o vídeo | `TURN_URLS` + `TURN_SECRET` no `.env` (o Docker já inclui) |

## Banco de dados (migrações)

As tabelas são criadas e atualizadas pelo **Alembic** ao iniciar o back-end. Depois de mudar `app/models.py`:

```powershell
cd backend
.venv\Scripts\alembic revision --autogenerate -m "o que mudou"
```

## Produção

Veja **[deploy/DEPLOY.md](deploy/DEPLOY.md)**: Docker com HTTPS automático (Caddy), PostgreSQL, servidor de vídeo (coturn) e backup diário, além de como levar os dados atuais do SQLite para o servidor (`python -m app.copy_data`).
