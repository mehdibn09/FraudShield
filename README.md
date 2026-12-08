# FraudShield

FraudShield est une plateforme décisionnelle pour détecter et examiner des transactions suspectes. Elle combine un traitement historique avec un flux Kafka, entraîne deux modèles Spark MLlib et publie les scores et les indicateurs dans une console web.

**Projet de fin de module · Processus décisionnel Big Data**

Mehdi Benjelloun et Oussama Kamil

[Prise en main](#prise-en-main) · [Fonctionnalités](#fonctionnalités) · [Architecture](#architecture) · [Résultats PaySim](#résultats-paysim) · [Dossier de soutenance](#dossier-de-soutenance)

![Vue d’ensemble FraudShield avec 150 000 transactions PaySim et 206 alertes](docs/screenshots/tableau-de-bord.png)

*Console FraudShield après import de l’instantané Gold de l’échantillon PaySim fourni dans le dépôt.*

## Prise en main

**Démonstration immédiate.** Clonez le dépôt et ouvrez `index.html` dans un navigateur récent. La console démarre avec un jeu de démonstration intégré.

```bash
git clone https://github.com/mehdibn09/FraudShield.git
cd FraudShield
```

**Console sous Docker.** Avec Docker Desktop en mode conteneurs Linux, lancez la commande suivante à la racine du dépôt. Ouvrez ensuite [la console locale](http://127.0.0.1:8765/). Sous Windows, `Demarrer.cmd` lance aussi la console si Node.js est installé.

```bash
docker compose up -d
```

**Explorer PaySim sans lancer Spark.** Dans **Sources de données → Ouvrir un JSON**, importez l’[échantillon Gold](dossier/Instantane-PaySim.json) ou l’[instantané Gold intégral](dossier/Instantane-PaySim-integral.json). Les totaux de l’instantané intégral couvrent **6 362 620 transactions**. Le détail Gold se limite aux dernières alertes exportées.

**Lancer le pipeline.** Dans PowerShell sous Windows, depuis la racine du dépôt.

```powershell
Set-Location cluster
powershell -NoProfile -ExecutionPolicy Bypass -File .\init.ps1
docker compose up -d --build
```

Ouvrez [Airflow](http://127.0.0.1:18080/), puis déclenchez le DAG `fraudshield_lambda`. Retrouvez le mot de passe du compte `admin` dans la variable `ADMIN_PASSWORD` du fichier `cluster/.env` généré par l’initialisation. Une fois Gold publié, utilisez **Sources de données → Suivre le cluster** dans la console lancée sous Docker ou via Node.js. Le [guide du cluster](cluster/README.md) décrit les prérequis, le téléchargement de PaySim, la configuration Kafka et le traitement intégral.

## Fonctionnalités

| Écran ou service | Utilisation |
| --- | --- |
| **Vue d’ensemble** | Suivre le volume, le nombre d’alertes, le taux de suspicion, les montants et leur évolution par période ou type d’opération. |
| **Alertes et transactions** | Rechercher une opération, consulter son score, qualifier une alerte et exporter les résultats en CSV. Les décisions de revue sont enregistrées dans le navigateur. |
| **Évaluation du modèle** | Consulter la matrice de confusion, comparer les modèles sur validation et distinguer les alertes d’apprentissage, de validation et de test. |
| **Sources de données** | Charger un CSV au schéma PaySim (jusqu’à 50 000 lignes dans la console), importer un instantané Gold ou suivre les publications du cluster. |
| **Exploitation et gouvernance** | Orchestrer les traitements dans Airflow, comparer les expériences dans MLflow, superviser avec Grafana et consulter le lignage dans OpenMetadata. |

### Revue d’une alerte

![File d’alertes PaySim et fiche de revue avec score, montant et décision](docs/screenshots/revue-alerte.png)

### Évaluation du modèle

![Matrice de confusion, comparaison des modèles et répartition des alertes par segment](docs/screenshots/evaluation-modele.png)

<details>
<summary>Voir l’écran des sources de données</summary>

![Sélection entre import CSV, instantané Gold, suivi du cluster et données de démonstration](docs/screenshots/sources-donnees.png)

</details>

## Architecture

```mermaid
flowchart LR
    CSV["Historique CSV"] --> Bronze["Delta Lake · Bronze"]
    Replay["Rejeu de transactions"] --> Kafka["Kafka Connect et Kafka"]
    Kafka --> Stream["Spark Structured Streaming"]
    Stream --> Bronze
    Bronze --> Silver["Silver · validation et dédoublonnage"]
    Silver --> ML["Spark MLlib · entraînement et score"]
    ML --> Tracking["MLflow"]
    ML --> Gold["Gold · scores et agrégats"]
    Gold --> Console["Console FraudShield"]
    Gold --> PG["PostgreSQL"]
    PG --> BI["Superset"]
    Airflow["Airflow"] -. orchestre .-> ML
    Airflow -. planifie la rétention .-> Gold
```

**Traitement.** Le flux et le lot partagent la réconciliation par identifiant. Great Expectations valide les données, puis Silver pseudonymise les comptes. La régression logistique et la forêt aléatoire sont entraînées avec une pondération de la classe positive. Les variables excluent les soldes après transaction.

**Services.** [Airflow](http://127.0.0.1:18080/) orchestre les traitements, [MLflow](http://127.0.0.1:15000/) conserve les expériences et [Grafana](http://127.0.0.1:13000/) visualise les métriques Prometheus. Le profil BI expose [Superset](http://127.0.0.1:18088/). Le [guide de gouvernance](cluster/governance/README.md) décrit OpenMetadata et les règles de rétention Delta.

## Résultats PaySim

| Indicateur | Échantillon | Fichier intégral |
| --- | ---: | ---: |
| Transactions traitées | 150 000 | 6 362 620 |
| Alertes Gold, tous segments | 206 | 8 626 |
| Seuil sélectionné pour la forêt | 0,71 | 0,83 |
| Fraudes détectées sur le test indépendant | 50 sur 53 | 1 645 sur 1 654 |
| Faux positifs sur le test indépendant | 0 | 11 |

Le rejeu de **16 transactions historiques PaySim** via Kafka a conservé les **150 000 transactions et 206 alertes** de l’échantillon après dédoublonnage. Sur la validation intégrale, la forêt a obtenu une PR-AUC de **0,9983**, et la régression logistique une PR-AUC de **0,4480**. Le benchmark intégral a été exécuté en mode Spark `local[2]`. PaySim simule des transactions financières et l’échantillonnage réduit l’historique observable par compte. [Jeu de données Kaggle](https://www.kaggle.com/datasets/ealaxi/paysim1) · [Relevé de recette](dossier/Recette-PaySim.json)

Pour vérifier le modèle de démonstration intégré avec Node.js, exécutez `node model/verify.js`. Pour reproduire les mesures Spark, utilisez les [procédures du cluster](cluster/README.md). Le CSV intégral se télécharge depuis Kaggle, et les secrets et volumes Docker se créent sur le poste.

## Dossier de soutenance

- [Cahier des charges renseigné](Cahier-des-charges-FraudShield-renseigne.pdf)
- [Rapport technique](dossier/Rapport-technique.pdf)
- [Présentation de soutenance](dossier/Soutenance.pptx)
- [Proposition de projet](dossier/Proposition-de-projet.pdf) et [fiche de contribution](dossier/Contribution-individuelle.pdf)
- [Modèle de démonstration reproductible](model/README.md) et [scripts du pipeline](cluster/jobs/)
