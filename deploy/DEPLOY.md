# Colocar o TeleConsult no ar (VPS + Docker)

Resultado: o sistema em `https://seu-dominio`, com HTTPS automático, banco PostgreSQL,
servidor de vídeo (TURN) e backup diário. Tempo estimado: 1 a 2 horas na primeira vez.

## 1. O que contratar

| Item | Recomendação | Custo aproximado |
|---|---|---|
| Servidor VPS | Ubuntu 24.04, **2 vCPU, 4 GB RAM**, 40 GB SSD, IP fixo, de preferência no Brasil (latência do vídeo) | R$ 40–100/mês |
| Domínio | ex.: `suaempresa.com.br` (registro.br) | ~R$ 40/ano |

Provedores comuns: Hostinger, Contabo, DigitalOcean, Magalu Cloud, AWS Lightsail.

## 2. Apontar o domínio

No painel do domínio, crie um registro **A**:

| Nome | Tipo | Valor |
|---|---|---|
| `app` (ou `@`) | A | IP do servidor |

Espere propagar (minutos a algumas horas). Confira: `ping app.suaempresa.com.br` deve responder o IP do servidor.

## 3. Preparar o servidor

Entre no servidor (`ssh root@IP`) e rode:

```bash
# Docker
curl -fsSL https://get.docker.com | sh

# Firewall: SSH, site (80/443) e vídeo (TURN)
ufw allow OpenSSH
ufw allow 80,443/tcp
ufw allow 443/udp
ufw allow 3478/tcp
ufw allow 3478/udp
ufw allow 49160:49200/udp
ufw --force enable
```

## 4. Enviar o sistema

Do seu computador, copie a pasta do projeto **sem** `node_modules`, `.venv`, `teleconsult.db` e `.env`
(o `.dockerignore` já ignora esses arquivos no build, mas não precisa enviá-los). Por exemplo, com Git
(recomendado) ou compactando a pasta e enviando com `scp`:

```bash
scp Sistema.zip root@IP:/opt/
ssh root@IP "cd /opt && apt-get install -y unzip && unzip Sistema.zip"
```

## 5. Configurar

```bash
cd /opt/Sistema/deploy
cp .env.example .env
openssl rand -base64 48   # rode 3 vezes: SECRET_KEY, POSTGRES_PASSWORD, TURN_SECRET
nano .env
```

Preencha: `DOMAIN`, `PUBLIC_IP`, os três segredos e o Gmail (`SMTP_USER`, `SMTP_PASSWORD` = senha de app).
Deixe `DEV_MODE=false`.

> Use uma **chave nova** (`SECRET_KEY`) em produção, diferente da do seu computador.

## 6. Montar a imagem

```bash
docker compose build
```

## 7. Dados: levar os atuais OU começar do zero

Escolha **um** dos caminhos, **antes** de subir o sistema (passo 8).

**A) Levar os dados atuais** (o que já foi cadastrado no seu computador):

```bash
# 1) no seu computador, envie o banco:
scp backend/teleconsult.db root@IP:/opt/Sistema/deploy/backups/
# 2) no servidor (sobe só o PostgreSQL e copia; SENHA = POSTGRES_PASSWORD do .env):
cd /opt/Sistema/deploy
docker compose run --rm -v "$PWD/backups:/import" app \
  python -m app.copy_data --from sqlite:////import/teleconsult.db \
  --to "postgresql+psycopg://teleconsult:SENHA@db:5432/teleconsult"
rm backups/teleconsult.db
```

A cópia só aceita um PostgreSQL sem registros, por isso vem antes de subir o sistema.
Os arquivos enviados pelos médicos (pasta `backend/uploads` do seu computador) vão depois do passo 8:
`docker compose cp ../backend/uploads/. app:/app/backend/uploads/` (envie a pasta para o servidor antes, com `scp -r`).

**B) Começar do zero** — depois do passo 8, crie o primeiro administrador:

```bash
docker compose exec app python -m app.create_admin --email voce@empresa.com --name "Seu Nome"
```

## 8. Subir

```bash
docker compose up -d
docker compose ps          # todos "running"/"healthy"
docker compose logs -f app # Ctrl+C para sair
```

Abra `https://seu-dominio`. O primeiro acesso pode levar ~1 minuto (emissão do certificado HTTPS).

## 9. Testar a videochamada de verdade

1. Agende uma consulta para um funcionário com seu e-mail.
2. Abra o link do e-mail **no celular, usando 4G** (fora do Wi-Fi), e o portal do médico no computador.
3. Se o vídeo conectar no 4G, o TURN está funcionando.

## Backup

- Todo dia o serviço `backup` grava em `deploy/backups/`: `banco-AAAAMMDD-HHMM.dump` e `arquivos-AAAAMMDD-HHMM.tar.gz`. Mantém 14 dias.
- **Importante:** copie esses arquivos para **fora do servidor** com frequência (outro computador, Google Drive, S3).
  Se o servidor for perdido, o backup dentro dele vai junto.

Restaurar um backup do banco:

```bash
docker compose exec -T db pg_restore -U teleconsult -d teleconsult --clean --if-exists < backups/banco-AAAAMMDD-HHMM.dump
```

## Atualizar o sistema (nova versão do código)

```bash
cd /opt/Sistema && git pull          # ou envie os arquivos novos
cd deploy && docker compose up -d --build
```

As migrações do banco rodam sozinhas ao iniciar. Faça um backup manual antes de atualizações grandes:
`docker compose exec backup sh -c 'pg_dump -h db -U teleconsult -d teleconsult -Fc -f /backups/manual.dump'`

## Problemas comuns

| Sintoma | Causa provável |
|---|---|
| Site não abre / erro de certificado | Domínio ainda não aponta para o IP, ou portas 80/443 fechadas |
| Vídeo não conecta fora do Wi-Fi | Portas 3478 e 49160-49200/udp fechadas no firewall do provedor (além do `ufw`) |
| E-mails não chegam | Senha de app do Gmail errada; veja `docker compose logs app` |
| "Muitas tentativas" ao entrar | Limite de segurança: aguarde 15 minutos |
