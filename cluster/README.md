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

La configuration locale crée `.env` avec des secrets propres à la machine et initialise `data/input/replay.csv`. Au premier démarrage, le service moteur génère un historique de 3 072 transactions si `data/input/history.csv` est absent. Pour utiliser PaySim officiel, placer le CSV sous ce nom avant de démarrer. Le [dataset PaySim](https://www.kaggle.com/datasets/ealaxi/paysim1) est disponible auprès de son auteur.

| Service | Adresse locale | Utilisation |
| --- | --- | --- |
| Airflow | http://127.0.0.1:18080 | DAG `fraudshield_lambda` |
| MLflow | http://127.0.0.1:15000 | Paramètres et métriques des candidats |
| Grafana | http://127.0.0.1:13000 | Tableau de bord FraudShield provisionné |
| Superset | http://127.0.0.1:18088 | Profil BI, tableau de bord FraudShield |
| Console | http://127.0.0.1:8765 | Démarrage séparé avec `Demarrer.cmd` à la racine |

Pour Airflow, Grafana et Superset, ouvrir localement `.env` pour retrouver le mot de passe `ADMIN_PASSWORD` du compte `admin`. Kafka, Kafka Connect, PostgreSQL et le moteur de tâches sont accessibles sur le réseau interne Docker. MLflow est exposé sur le loopback pour la démonstration.

## Démonstration et critères d’acceptation

1. Ouvrir Airflow et déclencher le DAG `fraudshield_lambda`. Si une exécution se déroule déjà, suivre son état. Les trois tâches chargent l’historique, entraînent les candidats et publient Gold. Examiner les journaux Airflow et `docker compose logs engine` en cas d’échec.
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

