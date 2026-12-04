"""Sélection sur validation temporelle et évaluation finale séparée."""
import json
from pathlib import Path
import mlflow
from pyspark.ml import Pipeline, PipelineModel
from pyspark.ml.classification import LogisticRegression, RandomForestClassifier
from pyspark.ml.evaluation import BinaryClassificationEvaluator
from pyspark.ml.feature import VectorAssembler, StandardScaler
from pyspark.ml.functions import vector_to_array
from pyspark.sql import functions as F
from lake import ROOT, FEATURES, atomic_json, features

def scores(model, df):
    return model.transform(df).withColumn("score",vector_to_array("probability")[1])

def measures(predictions, threshold):
    alert = F.col("score") >= threshold
    fraud = F.col("label")==1
    cells = predictions.agg(*[F.sum(exp.cast("long")).alias(name) for name,exp in [
        ("tp",alert & fraud),("fp",alert & ~fraud),("tn",~alert & ~fraud),("fn",~alert & fraud)]])
    m = cells.first().asDict()
    tp,fp,tn,fn = [m[k] for k in ("tp","fp","tn","fn")]
    m.update(accuracy=(tp+tn)/(tp+fp+tn+fn),precision=tp/max(1,tp+fp),recall=tp/max(1,tp+fn),
             f1=2*tp/max(1,2*tp+fp+fn))
    for name,metric in (("pr_auc","areaUnderPR"),("roc_auc","areaUnderROC")):
        m[name] = BinaryClassificationEvaluator(rawPredictionCol="score",metricName=metric).evaluate(predictions)
    return m

def threshold_for(validation):
    grid = validation.sparkSession.range(1,100).select((F.col("id")/100).alias("threshold"))
    marked = validation.select("label","score").crossJoin(F.broadcast(grid))
    detected = F.col("score") >= F.col("threshold")
    grouped = marked.groupBy("threshold").agg(
        F.sum((detected & (F.col("label")==1)).cast("long")).alias("tp"),
        F.sum(detected.cast("long")).alias("positive"),F.sum("label").alias("frauds"))
    return grouped.withColumn("f1",2*F.col("tp")/(F.col("frauds")+F.col("positive"))).orderBy(
        F.desc("f1"),F.desc("threshold")).first()["threshold"]

def train(s):
    provenance = ROOT/"input/source.json"
    dataset = json.loads(provenance.read_text(encoding="utf-8")) if provenance.is_file() else {}
    experiment = "FraudShield-MLlib"
    if dataset.get("name"):
        experiment += " | " + dataset["name"]
    mlflow.set_experiment(experiment)
    data = features(s).where("label IS NOT NULL").cache()
    steps = [r.step for r in data.select("step").distinct().orderBy("step").collect()]
    if len(steps)<5:
        raise ValueError("Au moins cinq pas horaires distincts sont nécessaires.")
    v_start, t_start = steps[int(.6*len(steps))],steps[int(.8*len(steps))]
    tr,va,te = data.where(F.col("step")<v_start),data.where((F.col("step")>=v_start)&(F.col("step")<t_start)),data.where(F.col("step")>=t_start)
    for name,df in (("train",tr),("validation",va),("test",te)):
        if df.select("label").distinct().count()!=2:
            raise ValueError(f"Le segment {name} exige deux classes pour les AUC.")
    counts = {r.label:r["count"] for r in tr.groupBy("label").count().collect()}
    ratio = counts[0.]/counts[1.]
    tr = tr.withColumn("weight",F.when(F.col("label")==1,ratio).otherwise(1.))
    assembler = VectorAssembler(inputCols=FEATURES,outputCol="unscaled")
    scaler = StandardScaler(inputCol="unscaled",outputCol="features",withMean=False,withStd=True)
    models = {"logistic": LogisticRegression(maxIter=35,regParam=.05,weightCol="weight"),
              "random_forest": RandomForestClassifier(seed=712,numTrees=24,maxDepth=5,weightCol="weight")}
    best = None
    records = []
    for name,estimator in models.items():
        with mlflow.start_run(run_name=name) as run:
            model = Pipeline(stages=[assembler,scaler,estimator]).fit(tr)
            validation = scores(model,va).cache()
            threshold = threshold_for(validation)
            metrics = measures(validation,threshold)
            validation.unpersist()
            mlflow.log_params({"algorithm":name,"validation_from":v_start,"test_from":t_start,
                               "dataset":dataset.get("name","Historique local"),
                               **({"input_rows":dataset["input_rows"],"archive_sha256":dataset["archive_sha256"]} if dataset else {}),
                               "threshold":threshold,"positive_weight":ratio,"features":",".join(FEATURES),
                               **({"maxIter":35,"regParam":.05} if name=="logistic" else {"seed":712,"numTrees":24,"maxDepth":5})})
            mlflow.log_metrics({"val_"+k:v for k,v in metrics.items()})
            version = run.info.run_id
            model_path = ROOT/"models"/version
            model.save(str(model_path))
            mlflow.log_artifacts(str(model_path),artifact_path="spark_pipeline")
            records.append({"algorithm":name,"version":version,"validation":metrics,"threshold":threshold})
            if best is None or metrics["pr_auc"]>best[0]:
                best = (metrics["pr_auc"],model,version,threshold,name)
    _,model,version,threshold,name = best
    test = scores(model,te).cache()
    metrics = measures(test,threshold)
    test.unpersist()
    with mlflow.start_run(run_id=version):
        mlflow.log_metrics({"test_"+k:v for k,v in metrics.items()})
        mlflow.set_tag("selection","winner")
    atomic_json(ROOT/"models/active.json",{"model_version":version,"algorithm":name,"threshold":threshold,
        "metrics":metrics,"validation_from":v_start,"test_from":t_start,"candidates":records})
    data.unpersist()

def predict(s):
    manifest = json.loads((ROOT/"models/active.json").read_text())
    model = PipelineModel.load(str(ROOT/"models"/manifest["model_version"]))
    # Complete event-time reconciliation also corrects later scores if an older event arrives.
    pred = scores(model,features(s)).select("id","step","type","amount","score","label").withColumn(
        "alert",(F.col("score")>=manifest["threshold"]).cast("int")).withColumn("model_version",F.lit(manifest["model_version"]))
    pred.write.format("delta").mode("overwrite").save(str(ROOT/"gold"))
    return manifest
