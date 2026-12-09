"""CAT, documentos SST, faturas e recibo do eSocial

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-07

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0005'
down_revision: Union[str, Sequence[str], None] = '0004'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('asos', schema=None) as batch_op:
        batch_op.add_column(sa.Column('esocial_sent_at', sa.DateTime(), nullable=True))
        batch_op.add_column(sa.Column('esocial_receipt', sa.String(length=60), nullable=True))

    op.create_table(
        'cats',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('company_id', sa.Integer(), nullable=False),
        sa.Column('employee_id', sa.Integer(), nullable=False),
        sa.Column('tipo_cat', sa.String(length=30), nullable=False),
        sa.Column('tipo_acidente', sa.String(length=30), nullable=False),
        sa.Column('data_acidente', sa.DateTime(), nullable=False),
        sa.Column('horas_trabalhadas', sa.String(length=5), nullable=True),
        sa.Column('local', sa.String(length=200), nullable=False),
        sa.Column('parte_corpo', sa.String(length=120), nullable=False),
        sa.Column('lateralidade', sa.String(length=20), nullable=True),
        sa.Column('agente_causador', sa.String(length=200), nullable=False),
        sa.Column('descricao', sa.Text(), nullable=False),
        sa.Column('houve_afastamento', sa.Boolean(), nullable=False),
        sa.Column('obito', sa.Boolean(), nullable=False),
        sa.Column('registro_policial', sa.Boolean(), nullable=False),
        sa.Column('atendimento_em', sa.DateTime(), nullable=True),
        sa.Column('medico_nome', sa.String(length=160), nullable=True),
        sa.Column('medico_crm', sa.String(length=30), nullable=True),
        sa.Column('cid', sa.String(length=10), nullable=True),
        sa.Column('diagnostico', sa.Text(), nullable=True),
        sa.Column('esocial_sent', sa.Boolean(), nullable=False),
        sa.Column('esocial_sent_at', sa.DateTime(), nullable=True),
        sa.Column('esocial_receipt', sa.String(length=60), nullable=True),
        sa.Column('created_by', sa.String(length=160), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['company_id'], ['companies.id']),
        sa.ForeignKeyConstraint(['employee_id'], ['employees.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_cats_company_id', 'cats', ['company_id'])

    op.create_table(
        'sst_documents',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('company_id', sa.Integer(), nullable=False),
        sa.Column('tipo', sa.String(length=40), nullable=False),
        sa.Column('name', sa.String(length=200), nullable=False),
        sa.Column('path', sa.String(length=400), nullable=False),
        sa.Column('size', sa.Integer(), nullable=False),
        sa.Column('valid_until', sa.Date(), nullable=True),
        sa.Column('notes', sa.String(length=300), nullable=True),
        sa.Column('uploaded_by', sa.String(length=160), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['company_id'], ['companies.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_sst_documents_company_id', 'sst_documents', ['company_id'])

    op.create_table(
        'invoices',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('company_id', sa.Integer(), nullable=False),
        sa.Column('competencia', sa.String(length=7), nullable=False),
        sa.Column('exames', sa.Integer(), nullable=False),
        sa.Column('valor_centavos', sa.Integer(), nullable=False),
        sa.Column('vencimento', sa.Date(), nullable=False),
        sa.Column('status', sa.String(length=20), nullable=False),
        sa.Column('paga_em', sa.Date(), nullable=True),
        sa.Column('numero_nf', sa.String(length=30), nullable=True),
        sa.Column('nf_emitida_em', sa.Date(), nullable=True),
        sa.Column('nf_path', sa.String(length=400), nullable=True),
        sa.Column('nf_name', sa.String(length=200), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['company_id'], ['companies.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('company_id', 'competencia'),
    )
    op.create_index('ix_invoices_company_id', 'invoices', ['company_id'])


def downgrade() -> None:
    op.drop_index('ix_invoices_company_id', table_name='invoices')
    op.drop_table('invoices')
    op.drop_index('ix_sst_documents_company_id', table_name='sst_documents')
    op.drop_table('sst_documents')
    op.drop_index('ix_cats_company_id', table_name='cats')
    op.drop_table('cats')
    with op.batch_alter_table('asos', schema=None) as batch_op:
        batch_op.drop_column('esocial_receipt')
        batch_op.drop_column('esocial_sent_at')
