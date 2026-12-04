import json
import os
from pathlib import Path
import sys
import time
from lake import ROOT, atomic_json, batch, ingest, spark_session, writer_lock
from model import predict, train
from serve_gold import publish
from pyspark.sql import functions as F

def stream(s):
    from kafka import KafkaConsumer, TopicPartition
    topic = os.getenv("FRAUDSHIELD_KAFKA_TOPIC","fraudshield.transactions")
    broker = "broker:9092"
    reader = (s.readStream.format("kafka").option("kafka.bootstrap.servers",broker)
        .option("subscribe",topic).option("startingOffsets","earliest").option("maxOffsetsPerTrigger",2000).load())
    def micro(frame,epoch):
        if frame.isEmpty():
            return
        started = time.monotonic()
        with writer_lock():
            raw = frame.select(F.col("value").cast("string").alias("raw"),"partition","offset")
            ingest(s,raw,"kafka:"+topic,epoch)
            publish(s,predict(s))
        offsets = frame.groupBy("partition").agg(F.max("offset").alias("offset"),F.count("*").alias("n")).collect()
        consumer = KafkaConsumer(bootstrap_servers=broker,request_timeout_ms=10000)
        try:
            positions = {TopicPartition(topic,r.partition):r.offset+1 for r in offsets}
            ends = consumer.end_offsets(positions)
            lag = sum(max(0,ends[p]-n) for p,n in positions.items())
        finally:
            consumer.close()
        elapsed = time.monotonic()-started
        atomic_json(ROOT/"monitor/stream.json",{"seconds":elapsed,"rows":sum(r.n for r in offsets),"lag":lag,"updated":time.time()})
    while not (ROOT/"models/active.json").exists():
        time.sleep(3)
    (reader.writeStream.foreachBatch(micro).option("checkpointLocation",str(ROOT/"checkpoints/kafka-v1"))
       .trigger(processingTime="15 seconds").start().awaitTermination())

if __name__=="__main__":
    action = sys.argv[1]
    s = spark_session()
    try:
        if action=="stream":
            stream(s)
        else:
            with writer_lock():
                if action=="ingest":
                    batch(s)
                elif action=="fit":
                    train(s)
                elif action=="publish":
                    publish(s,predict(s))
                else:
                    raise ValueError(action)
    finally:
        s.stop()
