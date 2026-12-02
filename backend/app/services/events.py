"""
Registro de atividades (tela "Log de Atividades") e notificações (sino no topo).
"""
from sqlalchemy.orm import Session

from ..models import ActivityLog, Company, Notification, Role, User


def log_activity(db: Session, type_: str, description: str, user_name: str = "Sistema",
                 company: Company | None = None) -> None:
    db.add(ActivityLog(
        type=type_, description=description, user_name=user_name,
        company_name=company.fantasia if company else "—",
        company_id=company.id if company else None,
    ))


def notify_user(db: Session, user_id: int, text: str) -> None:
    db.add(Notification(user_id=user_id, text=text))


def notify_admins(db: Session, text: str) -> None:
    for (uid,) in db.query(User.id).filter(User.role == Role.admin, User.is_active.is_(True)):
        notify_user(db, uid, text)


def notify_company(db: Session, company_id: int, text: str) -> None:
    for (uid,) in db.query(User.id).filter(User.company_id == company_id, User.is_active.is_(True)):
        notify_user(db, uid, text)
