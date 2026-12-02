"""Make organization names unique regardless of case.

Revision ID: 8d4f2b6e1c93
Revises: 5e2c8d1f4a07
"""

import sqlalchemy as sa

from alembic import op

revision = "8d4f2b6e1c93"
down_revision = "5e2c8d1f4a07"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index(
        "uq_organizations_name",
        "organizations",
        [sa.text("lower(name)")],
        unique=True,
    )


def downgrade() -> None:
    op.drop_index("uq_organizations_name", table_name="organizations")
