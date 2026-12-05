"""Ingestion, qualité, identité et variables explicatives communes aux deux chemins."""
import fcntl
import hashlib
import json
import os
from contextlib import contextmanager
from pathlib import Path

from delta import configure_spark_with_delta_pip
from delta.tables import DeltaTable
from pyspark.sql import SparkSession, Window, functions as F
from generate import COLUMNS

ROOT = Path(os.getenv("FS_DATA","/data"))
TYPES = ["CASH_IN","CASH_OUT","DEBIT","PAYMENT","TRANSFER"]
SCHEMA = ", ".join(c+" STRING" for c in COLUMNS)
MONEY = ["amount","oldbalanceOrg","newbalanceOrig","oldbalanceDest","newbalanceDest"]

def spark_session():
    builder = (SparkSession.builder.appName("FraudShield")
        .master(os.getenv("SPARK_MASTER","local[2]"))
        .config("spark.sql.extensions","io.delta.sql.DeltaSparkSessionExtension")
        .config("spark.sql.catalog.spark_catalog","org.apache.spark.sql.delta.catalog.DeltaCatalog")
        .config("spark.sql.shuffle.partitions",os.getenv("FRAUDSHIELD_SHUFFLE_PARTITIONS","4"))
        .config("spark.sql.files.maxPartitionBytes",os.getenv("FRAUDSHIELD_SCAN_PARTITION_BYTES","134217728"))
        .config("spark.driver.memory",os.getenv("FRAUDSHIELD_SPARK_MEMORY","1g"))
        .config("spark.databricks.delta.snapshotPartitions","2")
        .config("spark.sql.session.timeZone","UTC")
        .config("spark.jars.repositories","https://repo.maven.apache.org/maven2")
        .config("spark.ui.enabled","false"))
    s = configure_spark_with_delta_pip(builder,extra_packages=["org.apache.spark:spark-sql-kafka-0-10_2.12:3.5.3"]).getOrCreate()
    s.sparkContext.setLogLevel("WARN")
    return s

@contextmanager
def writer_lock():
    with (ROOT/"writer.lock").open("a") as mutex:
        fcntl.flock(mutex,fcntl.LOCK_EX)
        yield

def atomic_json(path, data):
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp = path.with_suffix(f".{os.getpid()}.tmp")
    tmp.write_text(json.dumps(data,ensure_ascii=False,allow_nan=False,indent=2),encoding="utf-8")
    os.replace(tmp,path)

def table(s,name):
    return s.read.format("delta").load(str(ROOT/name))

def merge(s,name,df,key):
    path = str(ROOT/name)
    if not DeltaTable.isDeltaTable(s,path):
        df.write.format("delta").mode("overwrite").save(path)
    else:
        (DeltaTable.forPath(s,path).alias("t").merge(df.alias("s"),f"t.{key} = s.{key}")
         .whenNotMatchedInsertAll().execute())

def qualify(df):
    import great_expectations as gx
    context = gx.get_context(mode="ephemeral")
    ds = context.sources.add_spark(name="fraudshield")
    asset = ds.add_dataframe_asset(name="silver")
    suite = context.add_or_update_expectation_suite(expectation_suite_name="silver_contract")
    v = context.get_validator(batch_request=asset.build_batch_request(dataframe=df),expectation_suite=suite)
    v.expect_column_values_to_be_unique("id")
    v.expect_column_values_to_not_be_null("sender")
    v.expect_column_values_to_be_in_set("type",TYPES)
    v.expect_column_values_to_be_between("amount",min_value=0)
    result = v.validate()
    atomic_json(ROOT/"quality/latest.json",{"success":bool(result.success),"statistics":result.statistics})
    if not result.success:
        raise ValueError("Great Expectations a refusé le lot proposé à Silver.")

def ingest(s, raw, source, batch_id, *, use_bronze=False):
    # Separate deliveries remain auditable; output identity is independent of channel.
    if raw is not None:
        bronze = raw.withColumn("source",F.lit(source)).withColumn("ingested_at",F.current_timestamp())
        (bronze.write.format("delta").mode("append").option("txnAppId",source)
            .option("txnVersion",batch_id).save(str(ROOT/"bronze")))
    if use_bronze:
        raw = table(s,"bronze").where(F.col("source")==source).select("raw")
    parsed = raw.select("raw",F.from_csv("raw",SCHEMA).alias("p")).select("raw","p.*")
    clean = parsed.withColumn("step",F.col("step").cast("int"))
    for c in MONEY:
        clean = clean.withColumn(c,F.col(c).cast("decimal(22,2)"))
    # Streaming records may omit the label; historical supervised fitting requires one.
    flag_ok = F.col("isFraud").isin("0","1") | F.col("isFraud").isNull()
    valid = (F.col("step")>0) & F.col("type").isin(TYPES) & flag_ok
    for c in MONEY:
        valid = valid & (F.col(c)>=0)
    for c in ("nameOrig","nameDest"):
        valid = valid & (F.length(F.trim(c))>0)
    valid = F.coalesce(valid,F.lit(False))
    bad = (clean.where(~valid).select("raw").withColumn("source",F.lit(source))
           .withColumn("ingested_at",F.current_timestamp()))
    (bad.write.format("delta").mode("append").option("txnAppId",source)
      .option("txnVersion",batch_id).option("mergeSchema","true").save(str(ROOT/"quarantine")))
    salt = os.environ["PSEUDONYM_KEY"]
    clean = (clean.where(valid)
        .withColumn("id",F.sha2(F.to_json(F.struct(*COLUMNS[:-2])),256))
        .withColumn("sender",F.sha2(F.concat(F.lit(salt),F.col("nameOrig")),256))
        .withColumn("recipient",F.sha2(F.concat(F.lit(salt),F.col("nameDest")),256))
        .withColumn("label",F.col("isFraud").cast("double"))
        .select("id","step","type",*MONEY,"sender","recipient","label"))
    # Prefer a known label if repeated in a delivery; conflicting labels fail closed.
    grouped = clean.groupBy(*[c for c in clean.columns if c!="label"]).agg(
        F.min("label").alias("min_label"),F.max("label").alias("label")).cache()
    try:
        if grouped.where(F.col("min_label") != F.col("label")).take(1):
            raise ValueError("Étiquettes contradictoires dans le lot")
        clean = grouped.drop("min_label")
        if not clean.take(1):
            return
        qualify(clean)
        path = str(ROOT/"silver")
        if not DeltaTable.isDeltaTable(s,path):
            clean.write.format("delta").save(path)
        else:
            old = table(s,"silver").select("id",F.col("label").alias("previous"))
            if clean.join(old,"id").where("label <> previous").take(1):
                raise ValueError("Étiquettes contradictoires entre livraisons")
            (DeltaTable.forPath(s,path).alias("t").merge(clean.alias("s"),"t.id=s.id")
                .whenMatchedUpdate(condition="t.label IS NULL AND s.label IS NOT NULL",set={"label":"s.label"})
                .whenNotMatchedInsertAll().execute())
    finally:
        grouped.unpersist()

def batch(s):
    source = ROOT/"input/history.csv"
    with source.open("rb") as stream:
        signature = hashlib.file_digest(stream,"sha256").hexdigest()
    provenance = "csv:"+signature
    stored = DeltaTable.isDeltaTable(s,str(ROOT/"bronze")) and bool(
        table(s,"bronze").where(F.col("source")==provenance).take(1))
    raw = None
    if not stored:
        raw = s.read.text(str(source)).select(F.col("value").alias("raw")).where(~F.col("raw").startswith("step,"))
        raw = raw.withColumn("partition",F.lit(None).cast("int")).withColumn("offset",F.lit(None).cast("long"))
    ingest(s,raw,provenance,0,use_bronze=True)

FEATURES = ["log_amount","ratio","prior_count","prior_mean_log","deviation","hour_sin","hour_cos"] + ["is_"+t for t in TYPES]

def features(s):
    base = table(s,"silver")
    history = Window.partitionBy("sender").orderBy("step").rangeBetween(Window.unboundedPreceding,-1)
    old = F.col("oldbalanceOrg").cast("double")
    amount = F.col("amount").cast("double")
    prior_mean = F.avg(amount).over(history)
    data = (base.withColumn("log_amount",F.log1p(amount))
        .withColumn("ratio",F.least(F.lit(100.),amount/F.greatest(old,F.lit(1.))))
        .withColumn("prior_count",F.log1p(F.count("*").over(history)))
        .withColumn("prior_mean_log",F.coalesce(F.log1p(prior_mean),F.lit(0.)))
        .withColumn("deviation",F.when(prior_mean.isNull(),0.).otherwise(F.log1p(amount)-F.log1p(prior_mean)))
        .withColumn("hour_sin",F.sin(F.col("step")*6.283185307179586/24))
        .withColumn("hour_cos",F.cos(F.col("step")*6.283185307179586/24)))
    for t in TYPES:
        data = data.withColumn("is_"+t,(F.col("type")==t).cast("double"))
    return data
