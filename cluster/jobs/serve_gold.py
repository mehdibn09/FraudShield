"""Publie le cube additif et les alertes, puis la vue JSON du même instantané."""
from datetime import datetime, timezone
import json
import os
import psycopg2
from psycopg2.extras import execute_values
from pyspark.sql import functions as F
from lake import ROOT, atomic_json, table

def publish(s,manifest):
    scored = table(s,"gold")
    scored.createOrReplaceTempView("risk")
    cube = s.sql("""
      SELECT step,type,count(*) transactions, sum(alert) alerts,
             sum(CASE WHEN alert=1 THEN amount ELSE 0 END) suspicious_amount
      FROM risk GROUP BY CUBE(step,type)
    """).cache()
    cube.write.format("delta").mode("overwrite").save(str(ROOT/"cube"))
    rows = [r.asDict() for r in cube.collect()]
    total = next(r for r in rows if r["step"] is None and r["type"] is None)
    alerts = scored.where("alert=1").select("id","step","type","amount","score")
    recent = [dict(r.asDict(),amount=float(r.amount)) for r in alerts.orderBy(F.desc("step"),F.desc("score"),"id").limit(100).collect()]
    # Both serving tables become visible through a single PostgreSQL commit.
    with psycopg2.connect(host="warehouse",dbname="fraudshield",user="fraudshield",password=os.environ["DB_PASSWORD"]) as con:
        with con.cursor() as cur:
            cur.execute("""CREATE TABLE IF NOT EXISTS cube (step integer NOT NULL,type text NOT NULL,transactions bigint NOT NULL,
                        alerts bigint NOT NULL,suspicious_amount numeric(28,2) NOT NULL,PRIMARY KEY(step,type));
                        CREATE TABLE IF NOT EXISTS alerts (id text PRIMARY KEY,step integer,type text,amount numeric(22,2),score double precision);
                        DELETE FROM cube; DELETE FROM alerts;""")
            execute_values(cur,"INSERT INTO cube VALUES %s",[(r["step"],r["type"],r["transactions"],r["alerts"],r["suspicious_amount"]) for r in rows if r["step"] is not None and r["type"] is not None])
            page = []
            for r in alerts.toLocalIterator():
                page.append(tuple(r))
                if len(page)>=5000:
                    execute_values(cur,"INSERT INTO alerts VALUES %s",page)
                    page.clear()
            if page:
                execute_values(cur,"INSERT INTO alerts VALUES %s",page)
            cur.execute("""COMMENT ON TABLE cube IS 'Agrégat Gold par pas horaire PaySim et type. Grain unique (step,type).';
                       COMMENT ON TABLE alerts IS 'Opérations dont le score MLlib atteint le seuil de validation de la version active.';
                       COMMENT ON COLUMN cube.suspicious_amount IS 'Montant simulé des opérations signalées, en unités du jeu source.';
                       COMMENT ON COLUMN alerts.score IS 'Score MLlib pondéré dans [0,1]. Non calibré en probabilité réelle.';""")
            from psycopg2 import sql
            cur.execute("SELECT 1 FROM pg_roles WHERE rolname='bi_reader'")
            if not cur.fetchone():
                cur.execute(sql.SQL("CREATE ROLE bi_reader LOGIN PASSWORD {}").format(sql.Literal(os.environ["BI_PASSWORD"])))
            cur.execute("GRANT USAGE ON SCHEMA public TO bi_reader; GRANT SELECT ON cube,alerts TO bi_reader;")
    def compact(row,dim):
        return {key:row[key] for key in (dim,"transactions","alerts")}
    doc = {k:manifest[k] for k in ("model_version","threshold","metrics")}
    v_start, t_start = manifest["validation_from"], manifest["test_from"]
    doc.update(algorithm=manifest["algorithm"], validation_from=v_start, test_from=t_start,
               candidates=manifest["candidates"])
    cohort = (F.when(F.col("label").isNull(),F.lit("unlabeled"))
        .when(F.col("step") < v_start,F.lit("train"))
        .when(F.col("step") < t_start,F.lit("validation")).otherwise(F.lit("test")))
    doc["cohorts"] = {row.cohort:{"transactions":row.transactions,"alerts":row.alerts,
        "labeled_frauds":row.labeled_frauds} for row in scored.groupBy(cohort.alias("cohort")).agg(
            F.count("*").alias("transactions"),F.sum("alert").alias("alerts"),
            F.sum("label").cast("long").alias("labeled_frauds")).collect()}
    provenance = ROOT/"input/source.json"
    if provenance.is_file():
        doc["dataset"] = json.loads(provenance.read_text(encoding="utf-8"))
    doc.update(generated_at=datetime.now(timezone.utc).isoformat(),kpis={
        "transactions":total["transactions"],"alerts":total["alerts"],
        "suspicion_rate":total["alerts"]/max(1,total["transactions"]),
        "suspicious_amount":float(total["suspicious_amount"])},
        by_step=sorted([compact(r,"step") for r in rows if r["step"] is not None and r["type"] is None],key=lambda x:x["step"]),
        by_type=sorted([compact(r,"type") for r in rows if r["type"] is not None and r["step"] is None],key=lambda x:x["type"]),
        recent_alerts=recent)
    atomic_json(ROOT/"export/dashboard.json",doc)
    cube.unpersist()
