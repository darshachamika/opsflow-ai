"""Run the exported workspace and API on one HTTPS origin."""
import json
import os
import subprocess
import sys
from urllib.parse import urlsplit, unquote

import uvicorn
from fastapi.staticfiles import StaticFiles

url = urlsplit(os.environ.pop("DATABASE_URL"))
if url.scheme not in ("postgres", "postgresql") or not url.hostname or not url.password:
    raise SystemExit("Set a PostgreSQL connection URL in Render.")
os.environ.update(
    POSTGRES_USER=unquote(url.username or ""),
    POSTGRES_PASSWORD=unquote(url.password),
    POSTGRES_HOST=url.hostname,
    POSTGRES_DB=unquote(url.path.lstrip("/")),
    POSTGRES_PORT=str(url.port or 5432),
    SESSION_COOKIE_SECURE="true",
    CORS_ALLOWED_ORIGINS=json.dumps([os.environ["RENDER_EXTERNAL_URL"].rstrip("/")]),
)
if url.hostname.endswith(".neon.tech"):
    os.environ["PGSSLMODE"] = "verify-full"
    os.environ["PGSSLROOTCERT"] = "/etc/ssl/certs/ca-certificates.crt"

subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], check=True)
from app.main import app
from fastapi.responses import FileResponse


@app.get("/", include_in_schema=False)
def company_home():
    return FileResponse("/srv/ui/live.html")


app.mount("/", StaticFiles(directory="/srv/ui", html=True), name="workspace")
uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "10000")))

