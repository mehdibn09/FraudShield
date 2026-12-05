"""Déclare les actifs de FraudShield et leurs liens dans OpenMetadata."""
import getpass
import json
import os
from urllib.error import HTTPError
from urllib.request import Request, urlopen

BASE = "http://127.0.0.1:8585/api/v1"
ASSETS = {
    "paysim_csv": ("Jeu PaySim de Kaggle en CSV", {"step":"INT","type":"STRING","amount":"DECIMAL","isFraud":"INT"}),
    "kafka_transactions": ("Messages Kafka Connect au format CSV", {"value":"STRING","partition":"INT","offset":"BIGINT"}),
    "bronze": ("Données brutes avec source, offset Kafka et horodatage", {"raw":"STRING","source":"STRING","ingested_at":"TIMESTAMP"}),
    "silver": ("Transactions qualifiées et comptes pseudonymisés", {"id":"STRING","sender":"STRING","step":"INT","amount":"DECIMAL","label":"DOUBLE"}),
    "gold": ("Transactions notées par Spark MLlib", {"id":"STRING","step":"INT","score":"DOUBLE","alert":"INT","model_version":"STRING"}),
    "cube_sql": ("Agrégats Gold publiés dans PostgreSQL et servis à Superset", {"step":"INT","type":"STRING","transactions":"BIGINT","alerts":"BIGINT","suspicious_amount":"DECIMAL"}),
}


def publish(token):
    def put(route, value):
        request = Request(BASE+route, json.dumps(value).encode("utf-8"),
                          {"Content-Type":"application/json","Authorization":"Bearer "+token}, method="PUT")
        try:
            with urlopen(request, timeout=30) as response:
                body = response.read()
        except HTTPError as error:
            raise RuntimeError(f"{route} a répondu HTTP {error.code}: {error.read().decode(errors='replace')}") from None
        return json.loads(body) if body else None

    service = put("/services/databaseServices",{"name":"fraudshield", "serviceType":"CustomDatabase",
        "description":"Architecture Lambda et Lakehouse Delta de FraudShield"})
    database = put("/databases",{"name":"lakehouse","service":service["fullyQualifiedName"]})
    schema = put("/databaseSchemas",{"name":"decisionnel","database":database["fullyQualifiedName"]})
    ids = {}
    for name,(description,columns) in ASSETS.items():
        table = put("/tables",{"name":name,"description":description,
            "databaseSchema":schema["fullyQualifiedName"],
            "columns":[{"name":key,"dataType":value} for key,value in columns.items()]})
        ids[name] = table["id"]
    for source,target in (("paysim_csv","bronze"),("kafka_transactions","bronze"),
                          ("bronze","silver"),("silver","gold"),("gold","cube_sql")):
        put("/lineage",{"edge":{"fromEntity":{"id":ids[source],"type":"table"},
                               "toEntity":{"id":ids[target],"type":"table"}}})
    print("Six actifs et cinq liens de lignage publiés.")


if __name__=="__main__":
    publish(os.getenv("FRAUDSHIELD_OPENMETADATA_TOKEN") or getpass.getpass("Jeton API OpenMetadata : "))
