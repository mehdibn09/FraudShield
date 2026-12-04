"""Création idempotente du connecteur source, puis vérification de sa tâche."""
import json
import os
import time
from urllib.error import HTTPError
from urllib.request import Request,urlopen
URL="http://connect:8083/connectors/paysim-csv"
config={"connector.class":"org.apache.kafka.connect.file.FileStreamSourceConnector",
        "tasks.max":"1",
        "file":"/input/"+os.getenv("FRAUDSHIELD_REPLAY_FILE","replay.csv"),
        "topic":os.getenv("FRAUDSHIELD_KAFKA_TOPIC","fraudshield.transactions")}
request = Request(URL+"/config",method="PUT",data=json.dumps(config).encode(),headers={"Content-Type":"application/json"})
for attempt in range(15):
    try:
        with urlopen(request,timeout=20) as response:
            print("Configuration Kafka Connect",response.status)
        break
    except HTTPError as exc:
        if exc.code not in (409, 502, 503, 504) or attempt == 14:
            raise
        time.sleep(2)

for _ in range(40):
    try:
        with urlopen(URL+"/status",timeout=10) as response:
            state=json.load(response)
    except HTTPError as exc:
        # The status can lag behind an accepted configuration while the group rebalances.
        if exc.code not in (404, 409, 502, 503, 504):
            raise
        time.sleep(2)
        continue
    if any(task["state"]=="FAILED" for task in state["tasks"]):
        raise RuntimeError(state["tasks"])
    if state["tasks"] and all(task["state"]=="RUNNING" for task in state["tasks"]):
        print("Connecteur et tâches actifs")
        break
    time.sleep(2)
else:
    raise TimeoutError("Le connecteur tarde à démarrer.")
