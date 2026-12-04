"""Jeu de test déterministe au schéma PaySim, indépendant du jeu publié."""
import argparse
import csv
import math
import os
from pathlib import Path
import random
import time

COLUMNS = "step type amount nameOrig oldbalanceOrg newbalanceOrig nameDest oldbalanceDest newbalanceDest isFraud isFlaggedFraud".split()

def generate(path, steps=96, per_step=32):
    rng = random.Random(712)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as file:
        writer = csv.writer(file)
        writer.writerow(COLUMNS)
        for step in range(1, steps + 1):
            for _ in range(per_step):
                kind = rng.choices(["CASH_IN","CASH_OUT","DEBIT","PAYMENT","TRANSFER"], [18,26,3,35,18])[0]
                old = round(rng.lognormvariate(9.7, 1.3), 2)
                fraction = min(1, rng.betavariate(1.3, 2.8) + rng.choice([0,0,0,.3]))
                amount = round(old * fraction, 2)
                risk = -4 + 3.8 * fraction + .35 * math.log1p(old / 30000)
                fraud = int(kind in ("CASH_OUT","TRANSFER") and rng.random() < 1/(1+math.exp(-risk)))
                target = round(rng.uniform(0, 180000), 2)
                writer.writerow([step,kind,amount,f"C{rng.randrange(900)}",old,
                                 round(max(0, old-amount),2),f"C{rng.randrange(900,1800)}",
                                 target,round(target+amount,2),fraud,0])

def replay(path, dest, limit, delay):
    dest.parent.mkdir(parents=True,exist_ok=True)
    with path.open(encoding="utf-8-sig",newline="") as source, dest.open("a",encoding="utf-8",newline="") as target:
        reader = csv.DictReader(source)
        writer = csv.writer(target, lineterminator="\n")
        for i,row in enumerate(reader):
            if limit and i >= limit:
                break
            writer.writerow([row[c] for c in COLUMNS])
            target.flush()
            if delay:
                time.sleep(delay)

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("mode",choices=["generate","replay"])
    p.add_argument("--input",type=Path,default=Path("/data/input/history.csv"))
    p.add_argument("--output",type=Path,default=Path("/data/input")/os.getenv("FRAUDSHIELD_REPLAY_FILE","replay.csv"))
    p.add_argument("--limit",type=int,default=100)
    p.add_argument("--delay",type=float,default=.05)
    a = p.parse_args()
    if a.mode == "generate":
        if a.input.exists():
            raise SystemExit("Fichier existant conservé")
        generate(a.input)
    else:
        replay(a.input,a.output,a.limit,a.delay)
