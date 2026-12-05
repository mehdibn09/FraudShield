# Déploiement distribué de FraudShield

Le déploiement utilise Docker Desktop en mode conteneurs Linux, avec Docker Compose v2 ou ultérieur. Le premier démarrage télécharge les images et les dépendances Spark. Prévoir suffisamment de mémoire pour Kafka, Spark, Airflow et Grafana. Le profil Superset consomme des ressources supplémentaires.

## Démarrage sous Windows

Depuis le dossier `cluster`, dans PowerShell.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\init.ps1
docker compose config --quiet
docker compose up -d --build
docker compose ps
```

La configuration locale crée `.env` avec des secrets propres à la machine et initialise `data/input/replay.csv`. Au premier démarrage en configuration standard, le moteur génère un historique de 3 072 transactions si aucun CSV historique n’est déjà disponible. La procédure suivante permet de charger et d’identifier une source Kaggle séparée.

## Charger un échantillon PaySim issu de Kaggle

Télécharger l’archive depuis la [fiche PaySim sur Kaggle](https://www.kaggle.com/datasets/ealaxi/paysim1). La commande suivante sélectionne 150 000 transactions sur l’ensemble du fichier, conserve leur ordre et produit un manifeste de provenance avec l’empreinte SHA-256 de l’archive.

```powershell
python jobs/prepare_paysim.py data/paysim-kaggle.zip data/paysim/input --rows 150000
```

Après avoir arrêté le moteur et le flux, ajouter ces lignes au fichier `.env` pour isoler PaySim dans un autre volume Delta et un autre sujet Kafka.

```dotenv
FRAUDSHIELD_INPUT_DIR=./data/paysim/input
FRAUDSHIELD_KAFKA_TOPIC=fraudshield.paysim.transactions
FRAUDSHIELD_REPLAY_FILE=replay-paysim.csv
FRAUDSHIELD_REQUIRE_INPUT=1
FRAUDSHIELD_LAKE_VOLUME=fraudshield-academic_paysim_lake
```

Relancer le projet Docker Compose, puis déclencher le DAG `fraudshield_lambda`. Le moteur entraîne les modèles sur l’historique configuré. La console affiche **PaySim · Kaggle** et la taille de l’échantillon dès la première publication. Les données et les secrets restent dans l’installation locale. En mode PaySim, le script de rejeu utilise `data/paysim/input/replay-paysim.csv`.

## Recette sur le fichier intégral

Exécuter `powershell -NoProfile -ExecutionPolicy Bypass -File .\Test-PaySim-Integral.ps1` depuis ce dossier, avec l’archive Kaggle dans `data/paysim-kaggle.zip`. Le script extrait l’intégralité, puis lance successivement l’ingestion, l’entraînement et la publication dans **fraudshield-full**. Le volume, PostgreSQL et MLflow de recette disposent de leurs propres données. Les durées par phase et l’export Gold sont enregistrés sous `data/recette-integrale`. Le lot batch intégral est indépendant du rejeu Kafka vérifié sur l’échantillon. Spark s’exécute en mode `local[2]` sur ce poste.

Pour mettre en place le [catalogue OpenMetadata et la rétention Delta](governance/README.md), utiliser les commandes du dossier de gouvernance.

| Service | Adresse locale | Utilisation |
| --- | --- | --- |
| Airflow | http://127.0.0.1:18080 | DAG `fraudshield_lambda` |
| MLflow | http://127.0.0.1:15000 | Paramètres et métriques des candidats |
| Grafana | http://127.0.0.1:13000 | Tableau de bord FraudShield provisionné |
| Superset | http://127.0.0.1:18088 | Profil BI, tableau de bord FraudShield |
| Console | http://127.0.0.1:8765 | Démarrage séparé avec `Demarrer.cmd` à la racine |

Pour Airflow, Grafana et Superset, ouvrir localement `.env` pour retrouver le mot de passe `ADMIN_PASSWORD` du compte `admin`. Kafka, Kafka Connect, PostgreSQL et le moteur de tâches sont accessibles sur le réseau interne Docker. MLflow est exposé sur le loopback pour la démonstration.

## Démonstration et critères d’acceptation

1. Ouvrir Airflow et déclencher le DAG `fraudshield_lambda`. Si une exécution se déroule déjà, suivre son état. Les quatre tâches chargent l’historique, entraînent les candidats, publient Gold et appliquent la politique de maintenance configurée. Airflow conserve ses métadonnées dans la base PostgreSQL `airflow`. Examiner les journaux Airflow et `docker compose logs engine` en cas d’échec.
2. Vérifier l’existence de `data/export/dashboard.json` et ouvrir cet instantané dans la console. Relever les volumes du cube et les métriques MLlib de cette exécution.
3. Ajouter 100 lignes historiques au fichier suivi par Kafka Connect. Le script les espace pour simuler une arrivée progressive.

```powershell
docker compose exec engine python jobs/generate.py replay --limit 100 --delay 0.1
docker compose logs --tail 100 connector-init stream
```

4. Vérifier que le flux a été traité dans Grafana et que l’instantané est actualisé. Le rejeu des mêmes transactions vise à conserver les totaux Gold grâce à la réconciliation. Une ligne nouvelle valide doit augmenter le total d’une unité, avec une alerte supplémentaire si son score atteint le seuil.
5. Ouvrir MLflow pour comparer les modèles. Contrôler la matrice de confusion et la cohérence entre transactions, alertes et taux de suspicion dans la console.
6. Après la première publication Gold, démarrer Superset avec `docker compose --profile bi up -d --build superset`. Ouvrir le tableau de bord local à `/superset/dashboard/fraudshield/`. Les métriques Superset s’appuient sur le cube PostgreSQL alimenté par Gold.
7. Consulter le [catalogue](catalogue.md) pour le lignage et les droits.

`powershell -NoProfile -ExecutionPolicy Bypass -File .\Test-Rejeu.ps1` automatise le rejeu d’un lot historique ainsi que la comparaison des agrégats Gold. Lancer ce contrôle après le premier DAG, avec le cluster au repos et sans autre activité d’ingestion ou d’entraînement.

Pour arrêter proprement les conteneurs en conservant les données, utiliser `docker compose stop`. Les résultats du moteur local et ceux de Spark sont issus de protocoles et de jeux distincts. Relever le temps de traitement et les effectifs après chaque essai pour documenter la démonstration.

