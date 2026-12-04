FROM python:3.11-slim-bookworm
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64 SPARK_LOCAL_IP=127.0.0.1
RUN apt-get -o Acquire::Max-FutureTime=3600 update && apt-get install -y --no-install-recommends openjdk-17-jre-headless ca-certificates procps && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir pyspark==3.5.3 delta-spark==3.2.1 great-expectations==0.18.21 mlflow==2.17.2 psycopg2-binary==2.9.10 kafka-python-ng==2.2.3
WORKDIR /opt/fraudshield
# Resolve Maven artifacts while building so runtime services can use the cache.
RUN spark-submit --master local[1] --conf spark.jars.repositories=https://repo.maven.apache.org/maven2 --packages io.delta:delta-spark_2.12:3.2.1,org.apache.spark:spark-sql-kafka-0-10_2.12:3.5.3 --class org.apache.spark.examples.SparkPi /dev/null 2>&1 | tee /tmp/deps.log && test -s /root/.ivy2/jars/io.delta_delta-spark_2.12-3.2.1.jar && test -s /root/.ivy2/jars/org.apache.spark_spark-sql-kafka-0-10_2.12-3.5.3.jar
# MLflow 2.17 uses the pool API available in SQLAlchemy 2.0.
RUN pip install --no-cache-dir sqlalchemy==2.0.36 && python -c 'from mlflow.store.tracking.sqlalchemy_store import SqlAlchemyStore'
COPY jobs jobs
CMD ["python","jobs/task_server.py"]

