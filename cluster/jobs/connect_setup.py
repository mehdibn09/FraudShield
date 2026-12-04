"""Création idempotente du connecteur source, puis vérification de sa tâche."""
import json
import time
from urllib.request import Request,urlopen
URL="http://connect:8083/connectors/paysim-csv"
config={"connector.class":"org.apache.kafka.connect.file.FileStreamSourceConnector",
        "tasks.max":"1","file":"/input/replay.csv","topic":"fraudshield.transactions"}
with urlopen(Request(URL+"/config",method="PUT",data=json.dumps(config).encode(),headers={"Content-Type":"application/json"}),timeout=20) as r:
    print("Configuration Kafka Connect",r.status)
for _ in range(40):
    with urlopen(URL+"/status",timeout=10) as response:
        state=json.load(response)
    if any(task["state"]=="FAILED" for task in state["tasks"]):
        raise RuntimeError(state["tasks"])
    if state["tasks"] and all(task["state"]=="RUNNING" for task in state["tasks"]):
        print("Connecteur et tâches actifs")
        break
    time.sleep(2)
else:
    raise TimeoutError("Le connecteur tarde à démarrer.")
