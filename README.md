# FraudShield

Plateforme décisionnelle de détection des fraudes sur transactions financières synthétiques. Le projet comporte une console d’analyse autonome, une chaîne distribuée et un dossier de soutenance.

## Ouvrir la démonstration

1. Extraire toute l’archive dans un dossier local.
2. Ouvrir `index.html` dans Edge, Chrome ou Firefox. La démonstration fonctionne hors ligne et démarre avec 2 016 transactions synthétiques indépendantes de l’évaluation.
3. Examiner une alerte et modifier sa décision de revue. Filtrer les transactions par période de simulation, type ou identifiant, puis exporter la sélection.
4. Ouvrir **Sources de données** pour importer un CSV au schéma PaySim ou un instantané Gold. Le modèle local traite jusqu’à 50 000 lignes par fichier. L’export Gold contient les agrégats et les dernières alertes détaillées.

Sous Windows, `Demarrer.cmd` lance la console en loopback lorsque Node.js est disponible. Avec ce serveur, **Sources de données → Suivre le cluster** actualise toutes les 15 secondes l’instantané produit par la pile Docker. Les données importées et les décisions locales sont stockées par le navigateur pour l’origine courante. Pour retrouver ses revues, ouvrir la console avec la même adresse.

Depuis le serveur web local, la console utilise par défaut la publication Gold dès qu’elle est disponible. Elle affiche les données de démonstration pendant l’attente et respecte un choix manuel de source. Utiliser **Suivre le cluster** pour revenir à l’actualisation automatique après un import ou un passage en démonstration.

## Retrouver la console dans Docker Desktop

À la racine du projet, lancer `docker compose up -d` pour créer le projet **fraudshield**. Dans **Containers**, développer **fraudshield**, puis cliquer sur le port **8765** du service **console**. Le fichier `Ouvrir-FraudShield.url` ouvre la même adresse. Si le projet est arrêté, le bouton ▶ de Docker Desktop le redémarre. Docker relance le conteneur au redémarrage du moteur si vous l’avez laissé tourner.

## Exécuter la chaîne distribuée

Le [guide du cluster](cluster/README.md) contient les commandes Docker Compose, les adresses des services et le protocole de démonstration. Le fichier [docker-compose.yml](cluster/docker-compose.yml) est situé dans ce même dossier.

La chaîne peut aussi traiter un [échantillon reproductible du jeu PaySim de Kaggle](cluster/README.md#charger-un-échantillon-paysim-issu-de-kaggle). La console indique la provenance et le nombre de lignes sélectionnées. La configuration Kaggle utilise un volume Delta et un sujet Kafka dédiés.

Le [résultat du traitement PaySim](dossier/Instantane-PaySim.json) provient du CSV publié sur Kaggle. Les **206 alertes** de la console couvrent les **150 000 transactions** de l’échantillon, dont 108 alertes en apprentissage, 48 en validation et 50 en test. Le rejeu Kafka de 16 transactions historiques PaySim a conservé les totaux Gold. La [recette intégrale](cluster/README.md#recette-sur-le-fichier-intégral) utilise un environnement séparé. Cet instantané peut également être importé dans la console hors ligne.

Le [catalogue de gouvernance](cluster/governance/README.md) décrit le lignage OpenMetadata et le déclenchement de la rétention Delta dans Airflow.

Le [relevé de recette PaySim](dossier/Recette-PaySim.json) réunit les compteurs Delta, les mesures du rejeu Kafka, les résultats par modèle et les contrôles de gouvernance. L’[instantané Gold intégral](dossier/Instantane-PaySim-integral.json) contient les agrégats des 6 362 620 transactions. Il s’ouvre dans la console via **Sources de données → Ouvrir un JSON**.

```mermaid
flowchart LR
  CSV[Historique CSV] --> B[Delta Bronze]
  Replay[Rejeu CSV] --> Connect[Kafka Connect]
  Connect --> Kafka --> B
  B --> Q[Great Expectations et Spark]
  Q --> Silver[Delta Silver]
  Silver --> ML[Spark MLlib]
  ML --> MF[MLflow]
  Silver --> Gold[Delta Gold et cube Spark SQL]
  ML --> Gold
  Gold --> Console[Console FraudShield]
  Gold --> BI[PostgreSQL et Superset]
  Airflow --> Q
  Airflow --> ML
  Engine[Pipeline] --> Monitoring[Prometheus et Grafana]
```

En mode Lambda, le chargement historique et le flux écrivent dans la table Bronze avec une provenance distincte. Silver réconcilie les opérations par identifiant. La couche Gold consolide les transactions qualifiées et leurs prédictions pour servir les indicateurs. Le retour analyste de la console est stocké dans le navigateur et reste indépendant de l’entraînement.

## Vérifier les résultats locaux

```powershell
node model/verify.js
```

La forêt aléatoire a été sélectionnée sur la validation chronologique. Sur les 6 400 observations du test synthétique final, elle a signalé 156 transactions, dont 71 fraudes. Le test contient 117 fraudes. Le rappel est de 60,68 %, la précision de 45,51 %, le F1 de 0,5201 et l’aire sous la courbe précision-rappel de 0,3685. Les montants sont exprimés en unités monétaires du simulateur. Les résultats concernent le générateur livré. L’entraînement distribué suit son propre protocole et produit son propre export.

[Description du modèle local et protocole de reproduction](model/README.md)

## Résultats de la démonstration Docker

Le premier DAG a terminé avec succès. Great Expectations a validé quatre contrôles et MLflow a enregistré les deux candidats Spark. Le rejeu de 16 opérations historiques conserve le total de 3 072 transactions. Une opération inédite fait passer Gold à 3 073 transactions et 582 alertes. Le premier micro-lot a pris 46,7 secondes sur le poste de test. Cette recette porte sur le générateur distribué à petite échelle.

Dans la console, importer l’[instantané Gold vérifié](dossier/Instantane-Gold.json) depuis **Sources de données** pour consulter les agrégats et les métriques Spark de cette exécution. Les deux pipelines MLlib entraînés sont livrés dans `model/mllib-recette`, avec leur [manifeste de sélection](model/mllib-recette/active.json). Un nouveau DAG entraîne et publie les candidats à partir du jeu configuré sur le cluster.

## Dossier de soutenance

- [Rapport technique](dossier/Rapport-technique.pdf)
- [Présentation](dossier/Soutenance.pptx)
- [Proposition de projet](dossier/Proposition-de-projet.pdf)
- [Fiche individuelle à renseigner](dossier/Contribution-individuelle.pdf)

Le dossier de code peut être placé dans un dépôt Git du trinôme. La fiche de proposition et les contributions demandent la validation du professeur et les renseignements du groupe.


