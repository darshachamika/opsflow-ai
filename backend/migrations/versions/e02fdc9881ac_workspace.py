"""Operational history, company branding, and account recovery."""
from alembic import op

revision = "e02fdc9881ac"
down_revision = "ca6129b45ef0"
DDL = [
    "ALTER TABLE live_company ADD COLUMN details text NOT NULL DEFAULT '{}'",
    "ALTER TABLE live_member ADD COLUMN verified integer NOT NULL DEFAULT 0",
    "ALTER TABLE live_member ADD COLUMN photo text NOT NULL DEFAULT ''",
    "ALTER TABLE live_record ADD COLUMN details text NOT NULL DEFAULT '{}'",
    """CREATE TABLE live_move(company text REFERENCES live_company,id text PRIMARY KEY,
    stock text NOT NULL,delta integer NOT NULL,created bigint NOT NULL)""",
    "CREATE INDEX move_history ON live_move(company,created)",
    """CREATE TABLE live_code(digest text PRIMARY KEY,username text NOT NULL,
    purpose text NOT NULL,expires bigint NOT NULL)""",
]


def upgrade():
    for sql in DDL:
        op.execute(sql)


def downgrade():
    op.drop_table("live_code")
    op.drop_table("live_move")
    for table, key in (("record","details"),("member","photo"),("member","verified"),("company","details")):
        op.drop_column("live_"+table,key)
