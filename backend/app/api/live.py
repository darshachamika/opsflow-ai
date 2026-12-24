import json
"""Company operations. Legacy demo sessions never authorize these routes."""
import hashlib
import os
import secrets
import time
from collections import deque
from contextlib import closing
from threading import Lock
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, ConfigDict

from app.core.passwords import DUMMY_HASH, hash_password, verify_password

router = APIRouter(prefix="/api/live")
attempts = deque()
lock = Lock()


def connect():
    from app.core.database import engine
    return engine.raw_connection()


def db():
    with closing(connect()) as conn:
        def query(sql, *args):
            with closing(conn.cursor()) as cur:
                cur.execute(sql.replace("?", "%s"), args)
                if cur.description:
                    return [dict(zip([c[0] for c in cur.description], row)) for row in cur.fetchall()]
                return cur.rowcount
        try:
            yield query
            conn.commit()
        except Exception:
            conn.rollback()
            raise


def now():
    return int(time.time())


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def guard(request: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    if request.method != "GET" and request.headers.get("x-opsflow") != "workspace":
        raise HTTPException(403, "Workspace header required")


def actor(request: Request, q=Depends(db), check=Depends(guard)):
    rows = q("""SELECT m.username,m.role,m.company,c.name,m.photo,m.verified,c.details FROM live_session s
                JOIN live_member m ON s.username=m.username JOIN live_company c ON c.id=m.company
                WHERE s.digest=? AND s.expires>?""", digest(request.cookies.get("ops_live", "")), now())
    if not rows:
        raise HTTPException(401, "Sign in to your workspace")
    return rows[0]


def throttle():
    with lock:
        while attempts and attempts[0] < now()-60:
            attempts.popleft()
        if len(attempts) >= 30:
            raise HTTPException(429, "Too many attempts. Wait one minute.")
        attempts.append(now())


class CompanyInfo(BaseModel):
    owner: str = Field(default="",max_length=90)
    industry: str = Field(default="",max_length=60)
    size: str = Field(default="",max_length=40)
    country: str = Field(default="Sri Lanka",max_length=60)
    contact: str = Field(default="",max_length=100)
    logo: str = Field(default="",max_length=65000,pattern=r"^(data:image/jpeg;base64,[a-zA-Z0-9+/=]+)?$")


class ProductInfo(BaseModel):
    sku: str = Field(default="",max_length=60)
    category: str = Field(default="",max_length=60)
    price: int | None = Field(default=None,ge=0,le=1000000000)
    supplier: str = Field(default="",max_length=40)
    due: int = Field(default=0,ge=0,le=4102444800)
    photo: str = Field(default="",max_length=65000,pattern=r"^(data:image/jpeg;base64,[a-zA-Z0-9+/=]+)?$")


def movement(q,a,key,delta):
    if delta:
        q("INSERT INTO live_move VALUES (?,?,?,?,?)",a["company"],secrets.token_hex(16),key,delta,now())


@router.post("/branding")
def branding(info: CompanyInfo,a=Depends(actor),q=Depends(db)):
    if a["role"]!="owner":
        raise HTTPException(403,"Owner only")
    q("UPDATE live_company SET details=? WHERE id=?",info.model_dump_json(),a["company"])
    event(q,a,"Updated","Company profile")


class Avatar(BaseModel):
    photo: str = Field(max_length=65000,pattern=r"^data:image/jpeg;base64,[a-zA-Z0-9+/=]+$")


@router.post("/avatar")
def avatar(data: Avatar,a=Depends(actor),q=Depends(db)):
    q("UPDATE live_member SET photo=? WHERE username=?",data.photo,a["username"])


class Mail(BaseModel):
    username: str = Field(pattern=r"^[A-Za-z0-9_.-]+@[A-Za-z0-9.-]+[.][A-Za-z]{2,}$",max_length=80)
    purpose: Literal["reset","verify"]


@router.post("/mail", dependencies=[Depends(guard),Depends(throttle)])
def send_code(data: Mail,q=Depends(db)):
    import smtplib
    import ssl
    from email.message import EmailMessage
    if not all(os.getenv(k) for k in ("SMTP_HOST","SMTP_USER","SMTP_PASSWORD")):
        raise HTTPException(503,"Email delivery is not configured. Contact your workspace owner.")
    name=data.username.lower()
    # Only verified addresses qualify for password recovery.
    rows=q("SELECT verified FROM live_member WHERE username=?",name)
    if not rows or (data.purpose=="reset" and not rows[0]["verified"]):
        return
    token=secrets.token_urlsafe(20)
    q("DELETE FROM live_code WHERE expires<=? OR (username=? AND purpose=?)",now(),name,data.purpose)
    q("INSERT INTO live_code VALUES (?,?,?,?)",digest(token),name,data.purpose,now()+900)
    msg=EmailMessage()
    msg["Subject"]="OpsFlow AI · "+data.purpose+" code"
    msg["From"]=os.environ["SMTP_USER"]
    msg["To"]=name
    msg.set_content("Your personal "+data.purpose+" code expires in 15 minutes. Never share it.\n"+token)
    try:
        with smtplib.SMTP_SSL(os.environ["SMTP_HOST"],465,timeout=8,context=ssl.create_default_context()) as server:
            server.login(os.environ["SMTP_USER"],os.environ["SMTP_PASSWORD"])
            server.send_message(msg)
    except (OSError,smtplib.SMTPException):
        raise HTTPException(503,"Could not send mail. Please retry later.")


class Redeem(Mail):
    code: str = Field(max_length=100)
    password: str | None = Field(default=None,min_length=15,max_length=256)


@router.post("/redeem", dependencies=[Depends(guard),Depends(throttle)])
def redeem(data: Redeem,q=Depends(db)):
    name=data.username.lower()
    if not q("DELETE FROM live_code WHERE username=? AND digest=? AND purpose=? AND expires>?",
             name,digest(data.code.strip()),data.purpose,now()):
        raise HTTPException(400,"Invalid or expired code")
    if data.purpose=="verify":
        q("UPDATE live_member SET verified=1 WHERE username=?",name)
    else:
        if not data.password:
            raise HTTPException(400,"New password required")
        q("UPDATE live_member SET password_hash=? WHERE username=?",hash_password(data.password),name)
        q("DELETE FROM live_session WHERE username=?",name)
        q("DELETE FROM live_code WHERE username=?",name)


class Login(BaseModel):
    remember: bool = False
    username: str = Field(pattern=r"^[a-zA-Z0-9_.@-]{3,80}$")
    password: str = Field(min_length=15, max_length=256, repr=False)


class NewCompany(Login):
    profile: CompanyInfo = Field(default_factory=CompanyInfo)
    company: str = Field(min_length=1, max_length=90, pattern=r"\S")


class Member(Login):
    role: Literal["manager", "operator"]


def add(q, user, company, role):
    if not q("INSERT INTO live_member(username,company,password_hash,role) VALUES (?,?,?,?) ON CONFLICT DO NOTHING",
             user.username.lower(), company, hash_password(user.password), role):
        raise HTTPException(409, "Choose another username")


def session(q, response, user):
    ttl = 1209600 if user.remember else 28800
    token = secrets.token_urlsafe(32)
    q("DELETE FROM live_session WHERE expires<=?", now())
    q("INSERT INTO live_session VALUES (?,?,?)", digest(token), user.username.lower(), now()+ttl)
    response.set_cookie("ops_live", token, max_age=ttl if user.remember else None, httponly=True, samesite="strict",
                        path="/api/live", secure=os.getenv("SESSION_COOKIE_SECURE","true").lower()=="true")
    return {"ok": True}


@router.post("/register", dependencies=[Depends(guard), Depends(throttle)])
def register(user: NewCompany, response: Response, q=Depends(db)):
    company = secrets.token_hex(16)
    q("INSERT INTO live_company(id,name,details) VALUES (?,?,?)", company, user.company.strip(),user.profile.model_dump_json())
    add(q, user, company, "owner")
    return session(q, response, user)


@router.post("/login", dependencies=[Depends(guard), Depends(throttle)])
def login(user: Login, response: Response, q=Depends(db)):
    rows = q("SELECT password_hash FROM live_member WHERE username=?", user.username.lower())
    if not verify_password(user.password, rows[0]["password_hash"] if rows else DUMMY_HASH) or not rows:
        raise HTTPException(401, "Invalid login")
    return session(q, response, user)


@router.post("/logout", dependencies=[Depends(guard)])
def logout(request: Request, response: Response, q=Depends(db)):
    q("DELETE FROM live_session WHERE digest=?", digest(request.cookies.get("ops_live","")))
    response.delete_cookie("ops_live", path="/api/live")


@router.post("/members")
def member(user: Member, a=Depends(actor), q=Depends(db)):
    if a["role"] != "owner":
        raise HTTPException(403, "Owner only")
    add(q, user, a["company"], user.role)


@router.get("/workspace")
def workspace(a=Depends(actor), q=Depends(db)):
    rows = q("SELECT * FROM live_record WHERE company=? ORDER BY changed DESC,name", a["company"])
    alerts = [dict(name=r["name"], shortage=r["minimum"]-r["quantity"]) for r in rows
              if r["kind"]=="inventory" and r["minimum"]>r["quantity"]]
    for row in rows:
        row["details"]=json.loads(row["details"])
        if a["role"]=="operator":
            row["unit_lkr"]=None
            row["details"].pop("price",None)
    return dict(user=dict(a,details=json.loads(a["details"])), rows=rows, alerts=alerts,
                moves=q("SELECT stock,delta,created FROM live_move WHERE company=? AND created>=?",a["company"],now()-366*86400),
                team=q("SELECT username,role FROM live_member WHERE company=?",a["company"]) if a["role"]!="operator" else [],
                events=q("SELECT * FROM live_event WHERE company=? ORDER BY created DESC LIMIT 30", a["company"]))


class Item(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    kind: Literal["inventory","supplier","incident","order"]
    name: str = Field(min_length=1,max_length=120)
    note: str = Field(default="",max_length=500)
    quantity: int = Field(default=0,ge=0,le=1000000000)
    minimum: int = Field(default=0,ge=0,le=1000000000)
    id: str | None = None
    version: int = 0
    details: ProductInfo = Field(default_factory=ProductInfo)
    stock_id: str | None = None
    unit_lkr: int | None = Field(default=None, ge=0, le=1000000000)


def event(q,a,action,item):
    q("INSERT INTO live_event VALUES (?,?,?,?,?,?)", secrets.token_hex(16), a["company"],
      a["username"], action, item, now())


@router.post("/records")
def save(items: list[Item], a=Depends(actor), q=Depends(db)):
    if not 1 <= len(items) <= 250:
        raise HTTPException(400,"Submit 1–250 records")
    for i in items:
        if i.kind=="order" and not i.quantity:
            raise HTTPException(400,"Enter a positive order quantity")
        if i.kind != "order" and (i.stock_id is not None or i.unit_lkr is not None):
            raise HTTPException(400, "Only requests can link stock and cost")
        if i.stock_id is not None and not q(
            "SELECT id FROM live_record WHERE company=? AND id=? AND kind='inventory'",
            a["company"], i.stock_id
        ):
            raise HTTPException(409, "Choose an existing inventory item")
        if i.details.supplier and not q("SELECT id FROM live_record WHERE company=? AND id=? AND kind='supplier'",
                                        a["company"],i.details.supplier):
            raise HTTPException(409,"Supplier unavailable")
        key=i.id or secrets.token_hex(16)
        if i.id:
            old=q("SELECT quantity,details FROM live_record WHERE company=? AND id=?",a["company"],key)
            if not old:
                raise HTTPException(409,"Record changed")
            if a["role"]=="operator":
                i.details.price=json.loads(old[0]["details"]).get("price")
            if i.kind=="order":
                raise HTTPException(409,"Orders are immutable")
            if q("SELECT id FROM live_record WHERE company=? AND kind=? AND name=? AND id<>?",
                 a["company"],i.kind,i.name,i.id):
                raise HTTPException(409,"Name already used")
            ok = q("""UPDATE live_record SET name=?,quantity=?,minimum=?,note=?,details=?,changed=?,version=version+1
                      WHERE company=? AND id=? AND version=? AND kind=? AND status='open'""",
                   i.name,i.quantity,i.minimum,i.note,i.details.model_dump_json(),now(),a["company"],i.id,i.version,i.kind)
        else:
            ok = q("""INSERT INTO live_record
                (company,id,kind,name,quantity,minimum,note,status,author,changed,stock_id,unit_lkr,details)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING""",
                a["company"],key,i.kind,i.name,i.quantity,i.minimum,i.note,
                "pending" if i.kind=="order" else "open",a["username"],now(),i.stock_id,i.unit_lkr,i.details.model_dump_json())
        if not ok:
            raise HTTPException(409,"Duplicate or changed record. Refresh and retry.")
        if i.id and i.kind=="inventory":
            movement(q,a,key,i.quantity-old[0]["quantity"])
        event(q,a,"Updated" if i.id else "Created",i.name)


@router.post("/records/{key}/{action}")
def change(key: str, action: Literal["approve","reject","resolve","delete","receive","order","ship"], version: int,
           a=Depends(actor), q=Depends(db)):
    args = a["company"],key,version
    where = " WHERE company=? AND id=? AND version=?"
    found = q("SELECT * FROM live_record"+where,*args)
    if not found:
        raise HTTPException(409,"Record unavailable or changed")
    r = found[0]
    if action=="delete" and r["kind"]!="order" and a["role"]=="owner":
        if q("SELECT id FROM live_record WHERE company=? AND stock_id=?", a["company"], key):
            raise HTTPException(409, "Stock linked to purchase history cannot be deleted")
        ok = q("DELETE FROM live_record"+where,*args)
    elif action in ("order","ship") and r["kind"]=="order" and a["role"]!="operator" and r["status"]==("approved" if action=="order" else "ordered"):
        ok=q("UPDATE live_record SET status=?,changed=?,version=version+1"+where,
             "ordered" if action=="order" else "shipped",now(),*args)
    elif action == "receive" and r["kind"] == "order" and r["status"] in ("approved","ordered","shipped"):
        if not r["stock_id"]:
            raise HTTPException(409, "No stock item linked")
        ok = q("UPDATE live_record SET status='received',changed=?,version=version+1"+where,
               now(), *args)
        if ok and not q("""UPDATE live_record SET quantity=quantity+?,changed=?,version=version+1
                            WHERE company=? AND id=? AND kind='inventory' AND quantity<=?""",
                        r["quantity"], now(), a["company"], r["stock_id"], 1000000000-r["quantity"]):
            raise HTTPException(409, "Check stock item and quantity limit")
    else:
        if action=="resolve" and r["kind"]=="incident" and r["status"]=="open":
            status = "resolved"
        elif (action in ("approve","reject") and r["status"]=="pending" and r["kind"]=="order"
              and a["role"] in ("manager","owner") and a["username"]!=r["author"]):
            status = action+"d" if action=="approve" else "rejected"
        else:
            raise HTTPException(403,"Requires an eligible independent reviewer or owner")
        ok = q("UPDATE live_record SET status=?,reviewer=?,changed=?,version=version+1"+where,
               status,a["username"],now(),*args)
    if not ok:
        raise HTTPException(409,"Refresh before retrying")
    if action=="receive":
        movement(q,a,r["stock_id"],r["quantity"])
    event(q,a,action,r["name"])


@router.post("/brief")
def brief(a=Depends(actor), q=Depends(db)):
    """Only aggregate numbers leave the workspace when Gemini is configured."""
    import json
    import urllib.request
    state = workspace(a,q)
    facts = {
        "short_items": len(state["alerts"]),
        "open_incidents": sum(r["kind"]=="incident" and r["status"]=="open" for r in state["rows"]),
        "pending_orders": sum(r["status"]=="pending" for r in state["rows"]),
    }
    key = os.getenv("GEMINI_API_KEY")
    model = os.getenv("LIVE_GEMINI_MODEL")
    if not key or not model:
        return {"text":"Rules summary · " + ", ".join(f"{v} {k.replace('_',' ')}" for k,v in facts.items())}
    throttle()
    req = urllib.request.Request(
        f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
        data=json.dumps({"contents":[{"parts":[{"text":"Suggest two brief operational checks based solely on these counts. No invented details. "+json.dumps(facts)}]}]}).encode(),
        headers={"x-goog-api-key":key,"Content-Type":"application/json"})
    try:
        with urllib.request.urlopen(req,timeout=12) as res:
            return {"text":"Gemini advisory · "+json.load(res)["candidates"][0]["content"]["parts"][0]["text"]}
    except Exception:
        raise HTTPException(503,"Advisory unavailable")


@router.post("/notify/{key}")
def notify(key: str, a=Depends(actor), q=Depends(db)):
    import json
    import urllib.request
    url = os.getenv("LIVE_N8N_URL","")
    secret = os.getenv("LIVE_N8N_TOKEN")
    if a["role"]!="owner":
        raise HTTPException(403,"Owner only")
    if not secret or not url.startswith("https://"):
        raise HTTPException(503,"No notification workflow configured")
    rows=q("SELECT id FROM live_record WHERE company=? AND id=? AND kind='order' AND status='approved'",a["company"],key)
    if not rows:
        raise HTTPException(409,"Approved order required")
    req=urllib.request.Request(url,data=json.dumps({"event":"order.approved","id":key}).encode(),
        headers={"Authorization":"Bearer "+secret,"Content-Type":"application/json","Idempotency-Key":key})
    try:
        with urllib.request.urlopen(req,timeout=8) as res:
            if not 200<=res.status<300:
                raise ValueError()
    except Exception:
        raise HTTPException(502,"Delivery unconfirmed. Check workflow history first.")
    event(q,a,"Notification accepted",key)


class Upload(BaseModel):
    csv: str = Field(max_length=500000)


@router.post("/import")
def import_csv(upload: Upload, a=Depends(actor), q=Depends(db)):
    import csv
    import io
    reader = csv.DictReader(io.StringIO(upload.csv.lstrip("\ufeff")), strict=True)
    items = []
    try:
        if reader.fieldnames != ["name","quantity","minimum","note"]:
            raise ValueError()
        for row in reader:
            if len(items)>=250 or None in row:
                raise ValueError()
            items.append(Item(kind="inventory", **row))
    except (csv.Error, ValueError, TypeError):
        raise HTTPException(400,"Invalid inventory CSV near line "+str(reader.line_num))
    save(items,a,q)
    return {"count":len(items)}
