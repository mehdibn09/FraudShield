"""Sélection reproductible du CSV d'origine dans l'archive PaySim de Kaggle."""

import argparse
import csv
import hashlib
import json
from collections import Counter
from pathlib import Path
from random import Random
from zipfile import ZipFile

from generate import COLUMNS

SOURCE_URL = "https://www.kaggle.com/datasets/ealaxi/paysim1"


def write_provenance(archive, destination, member, source_rows, input_rows, selection, **details):
    with archive.open("rb") as source:
        checksum = hashlib.file_digest(source, "sha256").hexdigest()
    provenance = {"name":"PaySim · Kaggle","url":SOURCE_URL,"source_file":Path(member).name,
        "archive_sha256":checksum,"source_rows":source_rows,"input_rows":input_rows,
        "selection":selection,**details}
    (destination / "source.json").write_text(json.dumps(provenance, ensure_ascii=False, indent=2)+"\n",encoding="utf-8")
    (destination / "replay-paysim.csv").touch()
    print(json.dumps(provenance,ensure_ascii=False))

def prepare(archive, destination, sample_size):
    random = Random(712)
    selected = []
    with ZipFile(archive) as dataset:
        members = [item for item in dataset.namelist() if Path(item).name.startswith("PS_20174392719_") and item.endswith(".csv")]
        if len(members) != 1:
            raise ValueError("L’archive doit contenir un seul CSV PaySim d’origine.")
        member = members[0]
        with dataset.open(member) as records:
            header = records.readline().strip()
            if header.decode("utf-8-sig").split(",") != COLUMNS:
                raise ValueError("Le schéma CSV ne correspond pas à PaySim.")
            if sample_size is None:
                destination.mkdir(parents=True,exist_ok=True)
                pending = destination/"history.csv.tmp"
                with pending.open("wb") as history:
                    history.write(header+b"\n")
                    source_rows = 0
                    for source_rows,row in enumerate(records,start=1):
                        history.write(row)
                if source_rows == 0:
                    raise ValueError("L’archive ne contient aucune transaction.")
                pending.replace(destination/"history.csv")
                write_provenance(archive,destination,member,source_rows,source_rows,"Fichier intégral")
                return
            source_rows = 0
            for source_rows, row in enumerate(records, start=1):
                if not row.strip():
                    raise ValueError("Une ligne vide a été détectée dans l’archive source.")
                if source_rows <= sample_size:
                    selected.append((source_rows, row))
                else:
                    position = random.randrange(source_rows)
                    if position < sample_size:
                        selected[position] = (source_rows, row)

    selected.sort()
    by_step = Counter()
    fraud_by_step = Counter()
    for _, row in selected:
        fields = next(csv.reader([row.decode("utf-8")]))
        step, label = int(fields[0]), int(fields[9])
        by_step[step] += 1
        fraud_by_step[step] += label
    steps = sorted(by_step)
    if len(steps) < 5:
        raise ValueError("L’extrait contient trop peu d’heures pour une évaluation chronologique.")
    cuts = [steps[:int(.6 * len(steps))], steps[int(.6 * len(steps)):int(.8 * len(steps))], steps[int(.8 * len(steps)):]]
    splits = [{"transactions": sum(by_step[step] for step in cut), "frauds": sum(fraud_by_step[step] for step in cut)} for cut in cuts]
    if any(not 0 < split["frauds"] < split["transactions"] for split in splits):
        raise ValueError("Les deux classes doivent apparaître dans les trois blocs chronologiques.")
    destination.mkdir(parents=True, exist_ok=True)
    pending = destination / "history.csv.tmp"
    with pending.open("wb") as history:
        history.write(header + b"\n")
        for _, row in selected:
            history.write(row.rstrip(b"\r\n") + b"\n")
    pending.replace(destination / "history.csv")
    write_provenance(archive,destination,member,source_rows,len(selected),
        "Échantillon aléatoire uniforme sur tout le fichier, graine 712",
        fraud_rows=sum(fraud_by_step.values()),chronological_splits=splits)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("destination", type=Path)
    scope = parser.add_mutually_exclusive_group()
    scope.add_argument("--rows", type=int, default=150000)
    scope.add_argument("--full", action="store_true")
    arguments = parser.parse_args()
    if arguments.rows < 1:
        parser.error("--rows doit être strictement positif")
    prepare(arguments.archive, arguments.destination, None if arguments.full else arguments.rows)
