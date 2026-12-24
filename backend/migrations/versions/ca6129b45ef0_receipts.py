"""Attach a stock item and an estimated whole-rupee cost to requests."""
from alembic import op

revision = "ca6129b45ef0"
down_revision = "d8ae01c3f921"

DDL = [
    "ALTER TABLE live_record ADD COLUMN stock_id text",
    "ALTER TABLE live_record ADD COLUMN unit_lkr integer CHECK(unit_lkr >= 0)",
]


def upgrade():
    for statement in DDL:
        op.execute(statement)
    op.create_foreign_key("request_stock", "live_record", "live_record",
                          ["company", "stock_id"], ["company", "id"])


def downgrade():
    op.drop_constraint("request_stock", "live_record", type_="foreignkey")
    op.drop_column("live_record", "unit_lkr")
    op.drop_column("live_record", "stock_id")
