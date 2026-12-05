from datetime import timedelta
import json
import time
from urllib.request import Request, urlopen
import pendulum
from airflow.decorators import dag, task

@dag(dag_id="fraudshield_lambda",start_date=pendulum.datetime(2024,1,1,tz="UTC"),
     schedule="@daily",catchup=False,max_active_runs=1,is_paused_upon_creation=False,
     tags=["fraude","lakehouse"])
def fraudshield():
    @task(retries=2,retry_delay=timedelta(minutes=2),execution_timeout=timedelta(hours=6))
    def execute(stage):
        with urlopen(Request("http://engine:8765/tasks/"+stage,method="POST"),timeout=30) as response:
            run=json.load(response)["id"]
        while True:
            with urlopen("http://engine:8765/runs/"+run,timeout=30) as response:
                status=json.load(response)["state"]
            if status=="success":
                return
            if status=="failed":
                raise RuntimeError("Consulter les journaux Docker du service engine")
            time.sleep(8)
    ingest=execute.override(task_id="bronze_qualite_silver")("ingest")
    fit=execute.override(task_id="features_selection_mlflow")("fit")
    serve=execute.override(task_id="reconciliation_cube_restitution")("publish")
    retention=execute.override(task_id="maintenance_delta")("retention")
    ingest >> fit >> serve >> retention
fraudshield()
