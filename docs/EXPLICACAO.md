# Explicação do código — TeleConsult

Este documento explica, etapa por etapa, como o sistema foi construído e como as peças se conectam.
O foco maior está no **back-end em Python**; o front-end vem explicado no final.

---

## 0. Visão geral da arquitetura

```
 Navegador (React, porta 5173)                       Servidor Python (FastAPI, porta 8000)
 ┌────────────────────────────┐   HTTP  /api/...    ┌──────────────────────────────────────┐
 │ Telas (pages/)             │ ──────────────────▶ │ routers/  (endpoints)                 │
 │ lib/api.ts (fetch + token) │ ◀────── JSON ────── │   └─ deps.py (quem está logado?)      │
 │                            │                     │ services/ (regras de negócio)         │
 │ lib/useVideoCall.ts        │   WebSocket /ws     │ services/rtc.py (sinalização vídeo)   │
 │   (WebRTC)                 │ ◀─────────────────▶ │ models.py ──SQLAlchemy──▶ banco SQLite │
 └────────────────────────────┘                     └──────────────────────────────────────┘
          ▲                                                     
          └──── vídeo/áudio vão direto entre os navegadores (peer-to-peer, WebRTC)
```

- O **front** só mostra telas e chama a API. Ele não tem regra de negócio importante.
- O **back** valida tudo, aplica as regras (periódico vencido, horários livres, permissões), grava no banco e gera o PDF do ASO.
- Em desenvolvimento, o Vite repassa (proxy) toda chamada `/api` e `/ws` para o Python (`frontend/vite.config.ts`). Assim o front chama apenas `/api/...`, sem se preocupar com endereço nem CORS.

### Os 5 perfis de usuário

| Perfil | Como entra | O que faz |
|---|---|---|
| Admin | email + senha | gerencia empresas, médicos, relatórios, configurações |
| Empresa (RH) | email + senha | cadastra funcionários, agenda exames, baixa ASOs |
| Médico | email + senha | atende por vídeo, preenche prontuário, emite ASO |
| Funcionário | email/CPF + código de 6 dígitos | vê exames, documentos e prontuário |
| Paciente na consulta | **magic link** (`/consultation/<token>`), sem login | entra na teleconsulta |

---

## Estrutura de pastas

```
Sistema/
├── backend/
│   ├── app/
│   │   ├── config.py        ← ETAPA 1: configurações (.env)
│   │   ├── database.py      ← ETAPA 2: conexão com o banco
│   │   ├── models.py        ← ETAPA 3: tabelas
│   │   ├── security.py      ← ETAPA 4: senhas e tokens JWT
│   │   ├── deps.py          ← ETAPA 5: autenticação/permissão por perfil
│   │   ├── schemas.py       ← ETAPA 6: validação dos dados de entrada
│   │   ├── services/        ← regras de negócio reutilizáveis
│   │   ├── routers/         ← ETAPAS 7–12: endpoints de cada portal
│   │   ├── seed.py          ← ETAPA 13: dados de demonstração
│   │   └── main.py          ← ETAPA 14: monta a aplicação
│   ├── tests/test_api.py    ← testes automatizados
│   └── requirements.txt
├── frontend/
│   └── src/ (lib/, components/, pages/)
└── docs/EXPLICACAO.md       ← este arquivo
```

---

## ETAPA 1: Configuração (`app/config.py`)

```python
load_dotenv(BASE_DIR / ".env")

@dataclass(frozen=True)
class Settings:
    secret_key: str = os.getenv("SECRET_KEY", "dev-secret-...")
    database_url: str = os.getenv("DATABASE_URL", "sqlite:///.../teleconsult.db")
    ...
settings = Settings()
```

- `python-dotenv` lê o arquivo `.env` e coloca os valores nas variáveis de ambiente.
- Uma `dataclass` congelada (`frozen=True`) agrupa tudo num objeto só leitura, `settings`, importado em qualquer lugar.
- **Por quê?** O mesmo código roda em desenvolvimento e produção; só muda o `.env`. Senhas e chaves nunca ficam no código.
- `DEV_MODE=true` faz a API devolver o código de verificação do funcionário e as senhas provisórias na resposta, já que ainda não há servidor de email configurado.

## ETAPA 2: Banco de dados (`app/database.py`)

```python
engine = create_engine(settings.database_url, connect_args=connect_args)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

class Base(DeclarativeBase): ...

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
```

- **SQLAlchemy** é o ORM: você trabalha com classes Python e ele gera o SQL.
- `engine` é a conexão; `SessionLocal` cria uma "sessão" (uma conversa com o banco).
- `get_db` é um **gerador** (`yield`): o FastAPI abre a sessão antes do endpoint, entrega para ele e fecha no `finally`, mesmo se der erro.
- Trocar SQLite por PostgreSQL é só mudar `DATABASE_URL`.

## ETAPA 3: Modelos / tabelas (`app/models.py`)

Cada classe é uma tabela. Elas saíram diretamente do que as telas mostram:

```python
class Consultation(Base):
    __tablename__ = "consultations"
    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"))
    tipo: Mapped[ExamType] = mapped_column(_enum(ExamType))
    scheduled_at: Mapped[datetime] = mapped_column(DateTime, index=True)
    status: Mapped[ConsultationStatus] = ...
    token: Mapped[str] = ...          # magic link
    queixa, exame_fisico, pa, fc, cid, conduta ...   # prontuário
    resultado: Mapped[ExamResult | None] = ...
    employee: Mapped[Employee] = relationship(back_populates="consultations")
```

Conceitos importantes:

- **`Mapped[...]` + `mapped_column`**: o estilo tipado do SQLAlchemy 2.0. O tipo Python (`int`, `str | None`) define se a coluna aceita nulo.
- **`ForeignKey`**: liga tabelas (a consulta "pertence" a um funcionário).
- **`relationship`**: permite navegar entre objetos: `consulta.employee.name`, `empresa.employees`.
- **Enums** (`ExamType`, `ConsultationStatus`...) guardam exatamente os textos da tela ("Periódico", "ASO Emitido"), evitando erros de digitação. A função `_enum` faz o banco salvar o **valor** ("Periódico") e não o nome ("periodico").
- **Tabela N:N** `position_risks`: um cargo tem vários riscos, e um risco aparece em vários cargos.

Mapa das tabelas:

```
Company ─┬─< Department ─< Position >─< Risk          (cargo define os riscos)
         ├─< Employee ──> Position
         ├─< User (RH)
         └─< CompanyDoctor >── Doctor ── User (login do médico)
                                  ├─< DoctorAvailability   (agenda semanal)
                                  └─< DoctorException      (bloqueios)
Employee ─< Consultation ─── Aso (1:1)      Consultation ─< Document
Employee ─< ComplementaryExam
ActivityLog · Notification · Setting · VerificationCode
```

As tabelas são criadas automaticamente na inicialização (`Base.metadata.create_all` em `main.py`).

## ETAPA 4: Segurança (`app/security.py`)

```python
def hash_password(password): return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()
def verify_password(password, password_hash): return bcrypt.checkpw(...)

def create_access_token(subject, role):
    payload = {"sub": subject, "role": role, "exp": expira_em}
    return jwt.encode(payload, settings.secret_key, algorithm="HS256")
```

- **bcrypt**: a senha nunca é salva, só um *hash* irreversível. No login, comparamos o hash.
- **JWT**: após o login, o servidor devolve um token assinado contendo *quem é* (`sub`) e o *perfil* (`role`). O front manda esse token em toda requisição (`Authorization: Bearer ...`). Como o token é assinado com `SECRET_KEY`, ninguém consegue falsificá-lo ou trocar o perfil.
- `secrets.token_urlsafe` gera o magic link da consulta: aleatório e impossível de adivinhar.

## ETAPA 5: Dependências de autenticação (`app/deps.py`)

Este é o "porteiro" da API.

```python
def get_current_user(creds = Depends(bearer), db = Depends(get_db)) -> User:
    payload = decode_token(creds.credentials)      # token válido? não expirou?
    user = db.get(User, int(payload["sub"]))       # usuário existe e está ativo?
    ...

def require_role(*roles):
    def checker(user = Depends(get_current_user)):
        if user.role not in roles: raise HTTPException(403)
        return user
    return checker
```

Uso nos endpoints:

```python
Admin = Depends(require_role(Role.admin))

@router.get("/dashboard")
def dashboard(_: User = Admin, db: Session = Depends(get_db)): ...
```

- `Depends(...)` diz ao FastAPI: "antes de rodar o endpoint, execute esta função e me entregue o resultado".
- `require_role` é uma **função que devolve função** (closure), assim um único código serve para qualquer perfil.
- `get_company_user` ainda garante que o RH só acesse a **própria empresa**; `get_current_doctor` entrega o objeto `Doctor`; `get_current_employee` trata o token do funcionário.

## ETAPA 6: Validação de entrada (`app/schemas.py`)

```python
class EmployeeIn(BaseModel):
    nome: str = Field(min_length=3)
    cpf: str
    ...
    @field_validator("cpf")
    @classmethod
    def validate_cpf(cls, v):
        if not is_valid_cpf(v): raise ValueError("CPF inválido")
        return format_cpf(v)
```

- **Pydantic** descreve o formato esperado do JSON. Se vier errado, o FastAPI responde **422** automaticamente com a mensagem; o front mostra essa mensagem num aviso ("toast").
- O validador de CPF confere os dígitos verificadores (`services/utils.py → is_valid_cpf`) e já formata para `000.000.000-00`.

## Serviços: as regras de negócio (`app/services/`)

| Arquivo | Responsabilidade |
|---|---|
| `utils.py` | formatação BR de datas, idade, CPF, e a **regra do periódico** |
| `serializers.py` | converte objetos do banco em JSON no formato que cada tela espera |
| `scheduling.py` | calcula horários livres do médico e cria a consulta com magic link |
| `employees.py` | cadastro/edição de funcionário e importação de planilha CSV/XLSX |
| `events.py` | grava o Log de Atividades e as notificações (sino) |
| `aso_pdf.py` | gera o PDF do ASO com ReportLab |
| `rtc.py` | salas de sinalização da videochamada |

### A regra do exame periódico (`utils.periodic_status`)

```python
due = add_months(last_exam, 12)          # vence 12 meses após o último exame
days = (due - today).days
if days < 0:  return "Vencido"
if days <= 30: return f"Vence em {days}d"
return "Em dia"
```

O "último exame" é a consulta concluída mais recente (ou a data de admissão, se nunca fez exame). Essa mesma função alimenta dashboards, alertas e relatórios, então a regra fica num lugar só.

### Horários livres (`scheduling.day_slots`)

```
slots do dia = blocos de disponibilidade do médico naquele dia da semana
             − exceções (congresso, dentista...)
             − consultas já marcadas
             − horários que já passaram
```

`create_consultation` confere tudo de novo antes de gravar (médico vinculado à empresa, ativo, horário livre). Se dois RHs tentarem o mesmo horário, o segundo recebe **409 "Horário indisponível"**. Nunca confiamos apenas no que o front mostrou.

### Serializers: por que não devolver o objeto direto?

O banco guarda `datetime(2026, 2, 25, 14, 30)` e a tela mostra `"25/02/2026 14:30"`. O serializer (`consultation_out`, `employee_out`...) faz essa tradução e junta dados de várias tabelas (nome do médico, empresa, riscos do cargo). Assim o front recebe tudo pronto.

## ETAPA 7: Autenticação (`routers/auth.py`)

**Login (Admin, RH, Médico):** `POST /api/auth/login`

1. Busca o usuário pelo email.
2. Confere a senha com bcrypt. A mensagem de erro é a mesma para email inexistente e senha errada, para não revelar quais emails existem.
3. Confere se o perfil bate com o portal (um médico não entra no painel admin).
4. Devolve o token JWT.

**Funcionário (sem senha):**

1. `POST /api/auth/employee/request-code`: acha o funcionário por email ou CPF, gera um código de 6 dígitos, salva **o hash** do código com validade de 10 minutos e "envia" (por enquanto imprime no terminal; em modo DEV também volta na resposta).
2. `POST /api/auth/employee/verify`: confere o código (no máximo 5 tentativas) e devolve o token.

## ETAPA 8: Painel Administrativo (`routers/admin.py`)

Endpoints em `/api/admin/...`: dashboard (contadores, consultas recentes, atividade do dia, pendências), CRUD de empresas (com convite do gestor de RH), vínculo de médicos, CRUD de médicos, funcionários, consultas, **relatórios** e configurações.

O relatório (`/reports`) agrupa as consultas do período:
- por dia, semana ou mês, dependendo do tamanho do período;
- por tipo de exame (gráfico de rosca);
- resultados por mês (% apto / restrições / inapto);
- mapa de calor dos horários de pico (dia da semana × hora);
- resumo financeiro por empresa (exames × preço configurado).

## ETAPA 9: Portal da Empresa (`routers/company.py`)

Toda consulta ao banco filtra por `user.company_id`. Por exemplo:

```python
def _employee(db, user, employee_id):
    e = db.get(Employee, employee_id)
    if e is None or e.company_id != user.company_id:   # isolamento entre empresas
        raise HTTPException(404)
```

Destaques:
- **Importação de planilha** em 2 passos: `preview` lê o arquivo (CSV ou XLSX com `openpyxl`) e valida linha a linha (nome vazio, CPF inválido, CPF duplicado, departamento/cargo inexistente); `confirm` **revalida no servidor** e grava só as linhas válidas.
- **Agendamento**: lista os médicos vinculados, os horários livres e cria a consulta. A resposta traz o magic link.
- **Exportação XLSX** dos funcionários.

## ETAPA 10: Portal do Médico (`routers/doctor.py`)

Ciclo de vida de uma consulta:

```
Agendada ──(paciente entra no link)──▶ Em espera ──(médico inicia)──▶ Em andamento
   ──(encerra a chamada)──▶ ASO Pendente ──(emite o ASO)──▶ ASO Emitido
(ou: Cancelada / No-show)
```

| Endpoint | Ação |
|---|---|
| `GET /dashboard` | agenda do dia com rótulos "Agora", "Em 30 min", sala de espera, pendências |
| `GET /consultations/{id}` | dados para pré-consulta e painel de ferramentas |
| `PUT /consultations/{id}/record` | salva o prontuário (o front salva automaticamente) |
| `POST .../start` e `.../finish` | início e fim da chamada (marca duração) |
| `POST .../result` | Apto / Inapto / Apto c/ Restrições (restrição obrigatória nos dois últimos) |
| `POST .../aso` | emite o ASO, avisa a empresa e registra no log |
| `POST .../documents` | upload de receita/laudo |
| `GET/PUT /schedule`, `/exceptions` | agenda semanal e bloqueios |

## ETAPA 11: Área do Funcionário (`routers/employee.py`)

Dashboard (próxima consulta com botão de entrar, histórico), documentos (ASOs + arquivos enviados pelo médico, com validade de download) e prontuário (inclusive cálculo do IMC).

## ETAPA 12: Teleconsulta e videochamada (`routers/consultation.py` + `services/rtc.py`)

### Magic link
`GET /api/consultation/{token}` devolve os dados da consulta se o token existir, não estiver expirado nem cancelado. Caso contrário, 404, e o front mostra "Link inválido ou expirado". O aceite do termo (CFM 2.314/2022 e LGPD) é registrado com data e hora em `consent_at`.

### Como a videochamada funciona

O vídeo **não passa pelo servidor**. Usamos **WebRTC**, que conecta os dois navegadores diretamente. O servidor só faz a **sinalização**, ou seja, o "correio" das mensagens iniciais:

```
Médico                    Servidor (WebSocket)                 Paciente
  │ ─── conecta (token JWT) ──▶ sala 42                            │
  │                             sala 42 ◀── conecta (magic link) ──│
  │ ◀── "peer-joined: patient" ──                                  │
  │ ─── offer (SDP) ──────────▶ repassa ─────────────────────────▶ │
  │ ◀───────────────────────── repassa ◀──────────── answer (SDP) ─│
  │ ◀── ICE candidates ──────▶ repassa ◀──────▶ ICE candidates ──▶ │
  │ ══════════════ vídeo/áudio direto entre navegadores ══════════ │
```

`RoomManager` (em `rtc.py`) guarda, em memória, um dicionário `salas[id_consulta][papel] = websocket`. Cada mensagem que chega de um lado é repassada ao outro. Quando o paciente conecta, a consulta vira "Em espera" e o médico recebe uma notificação. É isso que alimenta a "Sala de Espera".

> Observação para produção: a sala fica em memória, então funciona com **um** processo do servidor. Para vários servidores, use Redis Pub/Sub. Em redes corporativas restritivas, adicione um servidor TURN (ex.: coturn) à lista `ICE_SERVERS` do front.

## ETAPA 13: Dados de demonstração (`app/seed.py`)

Popula o banco com os mesmos dados do protótipo (TechCorp, Dr. Carlos Silva, Maria Santos...). As datas são **relativas a hoje** para os dashboards terem conteúdo. A função `make_cpf` gera CPFs **válidos** calculando os dígitos verificadores. `refresh_demo` remarca a consulta do `demo-token` para "agora" a cada inicialização.

## ETAPA 14: Aplicação (`app/main.py`)

```python
@asynccontextmanager
async def lifespan(_):
    Base.metadata.create_all(bind=engine)   # cria tabelas
    seed(db)                                # dados de demonstração
    yield

app = FastAPI(..., lifespan=lifespan)
app.add_middleware(CORSMiddleware, ...)
for r in (auth, common, admin, company, doctor, employee, consultation):
    app.include_router(r.router)
```

- `lifespan` roda código na inicialização do servidor.
- `include_router` junta os arquivos de rotas numa aplicação só.
- Se existir `frontend/dist` (build do React), o próprio FastAPI serve o site: em produção basta **um** servidor.

## Testes (`backend/tests/test_api.py`)

Usam o `TestClient` do FastAPI com um banco temporário e cobrem os fluxos de ponta a ponta: login e permissões, cadastro com CPF inválido, agendamento com conflito de horário, magic link, prontuário, resultado, emissão e download do ASO (incluindo bloqueio sem token), login do funcionário por código e a sinalização WebSocket.

```powershell
cd backend
.venv\Scripts\python -m pytest -q
```

---

## O front-end (React), resumido

| Pasta/arquivo | Papel |
|---|---|
| `src/index.css` | o **tema**: as mesmas variáveis de cor, fonte e raio do protótipo (`--primary: #0f766e` etc.), expostas ao Tailwind |
| `src/App.tsx` | mapa de rotas, com as mesmas URLs do protótipo |
| `src/lib/api.ts` | `fetch` com o token de cada portal, tratamento de erros, downloads |
| `src/lib/auth.tsx` | `<RequireAuth>`: bloqueia a página sem login e carrega o usuário |
| `src/lib/hooks.tsx` | `useApi` (carregar dados com loading/erro), toasts, cronômetro |
| `src/lib/useVideoCall.ts` | o lado do navegador do WebRTC (câmera, offer/answer, ICE) |
| `src/components/ui.tsx` | componentes visuais: Badge, Card, Table, Modal, StatCard... |
| `src/components/PortalLayout.tsx` | sidebar + cabeçalho com notificações e menu do usuário |
| `src/pages/admin`, `company`, `doctor`, `employee`, `consultation` | as telas de cada portal |

O padrão de quase toda tela é o mesmo:

```tsx
const state = useApi<Company[]>("admin", "/api/admin/companies");   // 1. busca na API
return <Loader state={state}>{(companies) => (                       // 2. spinner/erro automáticos
  <Table ...>{companies.map(c => <Tr>...</Tr>)}</Table>              // 3. desenha
)}</Loader>;

await api("admin").post("/api/admin/companies", form);               // 4. ações chamam a API
toast("Empresa salva");  state.reload();                             // 5. feedback e recarrega
```

## O que fica para a produção

Pontos marcados no código com `print("[TeleConsult] ...")` são onde entram os **envios reais**:
- email com código de acesso do funcionário (`routers/auth.py`);
- convites com senha provisória (`routers/admin.py`);
- email/SMS com o magic link da consulta (`routers/company.py`).

Outros itens: HTTPS obrigatório (WebRTC), servidor TURN, Redis para várias instâncias, integração com o eSocial (o campo `Aso.esocial_sent` já existe), assinatura digital ICP-Brasil do ASO e redefinição de senha self-service.
