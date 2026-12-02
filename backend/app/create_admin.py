"""
Cria um administrador pela linha de comando.

Serve para o primeiro acesso num banco vazio (sem dados de demonstração),
já que pela tela só um admin consegue cadastrar outro admin.

Uso (dentro da pasta backend/):
    .venv\\Scripts\\python -m app.create_admin --email voce@empresa.com --name "Seu Nome"

Uma senha provisória aleatória é gerada e exibida uma única vez.
Depois de entrar, troque-a em: menu do usuário → "Trocar senha".
"""
import argparse
import secrets
import sys

from .database import SessionLocal
from .migrate import run_migrations
from .models import Role, User
from .security import hash_password


def main() -> int:
    parser = argparse.ArgumentParser(description="Cria um usuário administrador.")
    parser.add_argument("--email", required=True, help="Email de login do administrador")
    parser.add_argument("--name", default="Administrador", help="Nome exibido")
    args = parser.parse_args()

    email = args.email.strip().lower()
    if "@" not in email:
        print("Email inválido.", file=sys.stderr)
        return 1

    run_migrations()
    with SessionLocal() as db:
        if db.query(User).filter(User.email == email).first():
            print(f"Já existe um usuário com o email {email}.", file=sys.stderr)
            return 1
        password = secrets.token_urlsafe(12)
        db.add(User(name=args.name.strip(), email=email, role=Role.admin, password_hash=hash_password(password)))
        db.commit()

    print(f"Administrador criado: {email}")
    print(f"Senha provisória:     {password}")
    print("Entre em /admin/login e troque a senha pelo menu do usuário → \"Trocar senha\".")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
