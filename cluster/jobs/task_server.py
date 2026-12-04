"""API interne limitée à trois tâches connues. Airflow suit chaque exécution jusqu’à la fin."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import threading
import time
import uuid
from generate import generate
ROOT=Path("/data")
runs={}
guard=threading.Lock()

def metrics():
    lines=[]
    def emit(name,value):
        lines.append(f"fraudshield_{name} {value}")
    p=ROOT/"export/dashboard.json"
    if p.exists():
        k=json.loads(p.read_text())["kpis"]
        emit("transactions",k["transactions"])
        emit("alerts",k["alerts"])
    p=ROOT/"monitor/stream.json"
    if p.exists():
        v=json.loads(p.read_text())
        emit("microbatch_seconds",v["seconds"])
        emit("input_per_second",v["rows"]/max(.001,v["seconds"]) if time.time()-v["updated"]<60 else 0)
        emit("offset_lag",v["lag"])
        emit("last_stream_success_timestamp",v["updated"])
    emit("task_errors",sum(v["state"]=="failed" for v in runs.values()))
    for host,port in [("broker",9092),("connect",8083),("warehouse",5432),("mlflow",5000)]:
        try:
            socket.create_connection((host,port),timeout=.5).close()
            up=1
        except OSError:
            up=0
        emit('service_up{service="'+host+'"}',up)
    mem=Path("/sys/fs/cgroup/memory.current")
    if mem.exists():
        emit("engine_memory_bytes",int(mem.read_text()))
    cpu=Path("/sys/fs/cgroup/cpu.stat")
    if cpu.exists():
        stat=dict(line.split() for line in cpu.read_text().splitlines())
        emit("engine_cpu_seconds_total",int(stat["usage_usec"])/1e6)
    return "\n".join(lines)+"\n"

class Handler(BaseHTTPRequestHandler):
    def reply(self,code,obj,mime="application/json"):
        data=(json.dumps(obj) if mime=="application/json" else obj).encode()
        self.send_response(code)
        self.send_header("Content-Type",mime)
        self.send_header("Content-Length",str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    def do_GET(self):
        if self.path=="/metrics":
            return self.reply(200,metrics(),"text/plain; version=0.0.4")
        if self.path=="/health":
            return self.reply(200,{"status":"ready"})
        run=runs.get(self.path.removeprefix("/runs/"))
        self.reply(200 if run else 404,run or {"error":"Exécution inconnue"})
    def do_POST(self):
        name=self.path.removeprefix("/tasks/")
        if name not in {"ingest","fit","publish"}:
            return self.reply(404,{"error":"Tâche inconnue"})
        with guard:
            if any(r["state"]=="running" for r in runs.values()):
                return self.reply(409,{"error":"Une tâche est active"})
            rid=uuid.uuid4().hex
            runs[rid]={"task":name,"state":"running","id":rid}
        def launch():
            try:
                result=subprocess.run([sys.executable,"jobs/run.py",name],check=False)
                runs[rid]["state"]="success" if result.returncode==0 else "failed"
            except OSError:
                runs[rid]["state"]="failed"
        threading.Thread(target=launch,daemon=True).start()
        self.reply(202,runs[rid])

if __name__=="__main__":
    input_dir = ROOT/"input"
    input_dir.mkdir(parents=True,exist_ok=True)
    history = input_dir/"history.csv"
    if os.getenv("FRAUDSHIELD_REQUIRE_INPUT") == "1":
        if not history.is_file() or not (input_dir/"source.json").is_file():
            raise SystemExit("Le CSV historique et son manifeste de provenance sont requis.")
    elif not history.exists():
        generate(history)
    (input_dir/os.getenv("FRAUDSHIELD_REPLAY_FILE","replay.csv")).touch()
    ThreadingHTTPServer(("0.0.0.0",8765),Handler).serve_forever()
