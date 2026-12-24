from alembic import op

revision = "d8ae01c3f921"
down_revision = "f190a2bc710d"

DDL = [
    """CREATE TABLE live_company (id text PRIMARY KEY, name text NOT NULL)""",
    """CREATE TABLE live_member (username text PRIMARY KEY, company text NOT NULL REFERENCES live_company,
       password_hash text NOT NULL, role text NOT NULL CHECK(role IN ('owner','operator','manager')))""",
    """CREATE TABLE live_session (digest text PRIMARY KEY, username text NOT NULL REFERENCES live_member,
       expires bigint NOT NULL)""",
    """CREATE TABLE live_record (company text REFERENCES live_company, id text NOT NULL,
       kind text NOT NULL, name text NOT NULL, quantity integer NOT NULL CHECK(quantity>=0),
       minimum integer NOT NULL CHECK(minimum>=0), note text NOT NULL, status text NOT NULL,
       author text NOT NULL, reviewer text, version integer NOT NULL DEFAULT 1, changed bigint NOT NULL,
       PRIMARY KEY(company,id), UNIQUE(company,kind,name))""",
    """CREATE TABLE live_event (id text PRIMARY KEY, company text NOT NULL REFERENCES live_company,
       actor text NOT NULL, action text NOT NULL, item text NOT NULL, created bigint NOT NULL)"""
]


def upgrade():
    for sql in DDL:
        op.execute(sql)


def downgrade():
    for table in ("event", "record", "session", "member", "company"):
        op.drop_table("live_" + table)
