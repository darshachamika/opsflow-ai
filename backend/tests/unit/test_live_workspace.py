import runpy
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from fastapi import FastAPI
from fastapi.testclient import TestClient
from app.api import live


class WorkspaceTest(unittest.TestCase):
    def test_workspaces(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = tmp + "/db"
            migration = Path(__file__).resolve().parents[2]/"migrations/versions/d8ae01c3f921_companies.py"
            with patch.dict("sys.modules", {"alembic": unittest.mock.Mock()}):
                ddl = runpy.run_path(str(migration))["DDL"]
                ddl += runpy.run_path(str(migration.with_name("ca6129b45ef0_receipts.py")))["DDL"]
                ddl += runpy.run_path(str(migration.with_name("e02fdc9881ac_workspace.py")))["DDL"]
            with sqlite3.connect(path) as conn:
                for statement in ddl:
                    conn.execute(statement)
            conn.close()
            def db():
                with sqlite3.connect(path,check_same_thread=False) as c:
                    c.row_factory = sqlite3.Row
                    def query(sql,*args):
                        cur = c.execute(sql,args)
                        return list(map(dict,cur)) if cur.description else cur.rowcount
                    yield query
                c.close()
            app = FastAPI()
            app.include_router(live.router)
            app.dependency_overrides[live.db] = db
            def client(name):
                c = TestClient(app,base_url="https://test/api/live/",headers={"X-Opsflow":"workspace"})
                payload = dict(username=name,password="test-only-long-password",company=name)
                assert c.post("register",json=payload).status_code==200
                return c
            a,b = client("alpha"),client("beta")
            csv_data = "name,quantity,minimum,note\nBolt,10,2,Hardware"
            assert b.post("import",json={"csv":csv_data}).json()=={"count":1}
            assert b.post("import",json={"csv":csv_data}).status_code==409
            assert b.get("workspace").json()["rows"][0]["name"]=="Bolt"
            stock = dict(name="Motor",kind="inventory",quantity=1,minimum=5)
            assert a.post("records",json=[stock,stock]).status_code==409
            assert a.get("workspace").json()["rows"]==[]
            assert a.post("records",json=[stock]).status_code==200
            state=a.get("workspace").json()
            assert state["alerts"][0]["shortage"]==4
            key=state["rows"][0]["id"]
            assert len(b.get("workspace").json()["rows"])==1
            assert b.post(f"records/{key}/delete?version=1").status_code==409
            edit=dict(stock,id=key,version=1,quantity=6)
            assert a.post("records",json=[edit]).status_code==200
            assert a.post("records",json=[edit]).status_code==409
            request = dict(stock, kind="order", stock_id=key, unit_lkr=250)
            assert b.post("records",json=[request]).status_code==409
            assert a.post("records",json=[request]).status_code==200
            order=next(r for r in a.get("workspace").json()["rows"] if r["kind"]=="order")
            route="records/"+order["id"]+"/approve?version=1"
            assert a.post(route).status_code==403
            manager=dict(username="buyer",password="manager-test-password")
            assert a.post("members",json=dict(manager,role="manager")).status_code==200
            a.post("logout")
            assert a.get("workspace").status_code==401
            assert a.post("login",json=manager).status_code==200
            assert a.post(route).status_code==200
            assert a.post(route).status_code==409

            receipt = "records/"+order["id"]+"/receive?version="
            assert a.post(receipt+"2").status_code==200
            assert a.post(receipt+"2").status_code==409
            assert a.post(receipt+"3").status_code==403
            records = {r["kind"]:r for r in a.get("workspace").json()["rows"]}
            assert records["inventory"]["quantity"]==7
            assert records["order"]["unit_lkr"]==250
            assert records["order"]["reviewer"]=="buyer"

            assert [m["delta"] for m in a.get("workspace").json()["moves"]]==[5,1]
            assert b.get("workspace").json()["moves"]==[]
            assert a.post("branding",json={}).status_code==403
            assert a.post("records",json=[dict(request,name="Second")]).status_code==200
            second=next(r for r in a.get("workspace").json()["rows"] if r["name"]=="Second")
            a.post("logout")
            a.post("login",json=dict(username="alpha",password="test-only-long-password"))
            for version,action in enumerate(["approve","order","ship","receive"],1):
                assert a.post(f"records/{second['id']}/{action}?version={version}").status_code==200
