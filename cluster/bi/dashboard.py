"""Fabrique un export Superset v1 avec les paramètres de ce déploiement."""
import json
import os
import time
from urllib.parse import quote
from uuid import uuid5, NAMESPACE_URL
from zipfile import ZipFile, ZIP_DEFLATED

def uid(name):
    return str(uuid5(NAMESPACE_URL, "https://fraudshield.local/bi/" + name))

def wait_for_cube():
    import psycopg2
    from contextlib import closing

    deadline = time.monotonic() + 600
    while True:
        try:
            with closing(psycopg2.connect(host="warehouse", dbname="fraudshield",
                    user="bi_reader", password=os.environ["BI_PASSWORD"], connect_timeout=4)) as connection:
                with connection.cursor() as cursor:
                    cursor.execute("SELECT 1 FROM public.cube LIMIT 1")
            return
        except psycopg2.Error:
            if time.monotonic() >= deadline:
                raise RuntimeError("Le cube Gold est indisponible. Vérifier le DAG Airflow et le rôle bi_reader.") from None
            time.sleep(5)

def write_bundle(filename):
    version = "1.0.0"
    password = quote(os.environ["BI_PASSWORD"], safe="")
    database = {
        "database_name": "FraudShield Gold", "uuid": uid("database"), "version": version,
        "sqlalchemy_uri": f"postgresql+psycopg2://bi_reader:{password}@warehouse:5432/fraudshield",
        "allow_dml": False, "allow_ctas": False, "allow_csv_upload": False,
        "expose_in_sqllab": False, "extra": {},
    }
    columns = {"step": "INTEGER", "type": "TEXT", "transactions": "BIGINT",
               "alerts": "BIGINT", "suspicious_amount": "NUMERIC"}
    metrics = {
        "Transactions": "SUM(transactions)", "Alertes": "SUM(alerts)",
        "Montant suspect (UM)": "SUM(suspicious_amount)",
        "Taux de suspicion": "SUM(alerts)::numeric / NULLIF(SUM(transactions), 0)",
    }
    dataset = {
        "table_name": "cube", "schema": "public", "uuid": uid("cube"),
        "database_uuid": database["uuid"], "version": version,
        "columns": [{"column_name": n, "type": t, "filterable": True, "groupby": True}
                    for n, t in columns.items()],
        "metrics": [{"metric_name": name, "expression": sql,
                     "d3format": ".2%" if name == "Taux de suspicion" else ",.0f"}
                    for name, sql in metrics.items()],
    }
    layout = {"DASHBOARD_VERSION_KEY": "v2",
              "ROOT_ID": {"id": "ROOT_ID", "type": "ROOT", "children": ["GRID_ID"]},
              "GRID_ID": {"id": "GRID_ID", "type": "GRID", "children": [], "parents": ["ROOT_ID"]}}
    charts = {}
    definitions = [("Transactions", "big_number_total", 4, {"metric": "Transactions"}),
                   ("Alertes", "big_number_total", 4, {"metric": "Alertes"}),
                   ("Taux de suspicion", "big_number_total", 4,
                    {"metric": "Taux de suspicion", "y_axis_format": ".2%"}),
                   ("Par opération", "table", 12, {"query_mode": "aggregate", "groupby": ["type"],
                    "metrics": list(metrics), "row_limit": 100})]
    for ix, (label, kind, width, args) in enumerate(definitions, 1):
        row = "ROW-KPIS" if ix <= 3 else "ROW-OPERATIONS"
        if row not in layout:
            layout["GRID_ID"]["children"].append(row)
            layout[row] = {"id": row, "type": "ROW", "children": [],
                           "parents": ["ROOT_ID", "GRID_ID"], "meta": {"background": "BACKGROUND_TRANSPARENT"}}
        chart = f"CHART-{ix}"
        charts[chart] = {"slice_name": label, "viz_type": kind, "uuid": uid(chart),
                         "version": version, "dataset_uuid": dataset["uuid"], "cache_timeout": 0,
                         "params": {"viz_type": kind, "adhoc_filters": [], "time_range": "No filter",
                                    "color_scheme": "supersetColors", **args}}
        layout[row]["children"].append(chart)
        layout[chart] = {"id": chart, "type": "CHART", "children": [],
                         "parents": ["ROOT_ID", "GRID_ID", row], "meta": {"chartId": ix,
                         "height": 24 if ix < 4 else 48, "width": width, "sliceName": label, "uuid": uid(chart)}}
    dashboard = {"dashboard_title": "FraudShield | Analyse des risques", "slug": "fraudshield",
                 "uuid": uid("dashboard"), "version": version, "published": True,
                 "metadata": {"refresh_frequency": 30, "native_filter_configuration": [],
                              "color_scheme": "supersetColors", "chart_configuration": {}},
                 "position": layout}
    with ZipFile(filename, "w", ZIP_DEFLATED) as archive:
        def save(path, obj):
            archive.writestr(f"fraudshield/{path}.yaml", json.dumps(obj, ensure_ascii=False))
        save("metadata", {"version": version, "type": "Dashboard"})
        save("databases/Gold", database)
        save("datasets/Gold/cube", dataset)
        save("dashboards/FraudShield", dashboard)
        for chart, content in charts.items():
            save(f"charts/{chart}", content)

if __name__ == "__main__":
    os.umask(0o077)
    wait_for_cube()
    write_bundle("/tmp/fraudshield-charts.zip")

