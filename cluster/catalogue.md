# Catalogue de données FraudShield

| Actif | Grain | Source et destination | Accès |
| --- | --- | --- | --- |
| Bronze | Ligne CSV ou message Kafka avec partition et offset | Historique et Kafka Connect vers Delta Bronze | Exploitant |
| Silver | Transaction dédupliquée | Bronze contrôlé par Great Expectations vers préparation ML et Gold | Ingénierie |
| Rejets | Enregistrement rejeté et motif | Contrôles Silver vers diagnostic | Exploitant |
| Gold | Transaction et score actif | Silver et modèle MLlib vers agrégats | Ingénierie |
| Cube | Heure, type et sous-totaux Spark SQL | Gold vers PostgreSQL et Superset | Lecteur BI sur la table de détail |
| Alertes | Transaction signalée et score | Gold vers PostgreSQL et JSON | Analyste |
| Modèle actif | Version, seuil et métriques | MLlib et MLflow vers Gold | Exploitant |

Le brut est conservé dans les volumes locaux réservés au traitement. Les comptes sont pseudonymisés dans le chemin Silver avec une clé locale. Les agrégats publiés exposent le type, le pas de simulation et les mesures. Les détails d’alertes utilisent un identifiant de transaction sans les identifiants de comptes. Les identifiants et scores ne doivent pas entrer dans les exports de soutenance si une source non synthétique est utilisée.

Le rôle PostgreSQL `bi_reader` dispose d’un accès en lecture aux tables de restitution. Airflow, Grafana et Superset utilisent des identifiants générés au premier démarrage. Les ports des interfaces servent uniquement le loopback. Les fichiers de données, les secrets et les checkpoints sont exclus du dépôt.

Le [déploiement OpenMetadata et la politique de rétention](governance/README.md) complètent ce registre. Le script de catalogue décrit les sources, les tables et leurs relations. La tâche planifiée dans Airflow contrôle les fichiers Delta obsolètes à 30 jours et les rejets horodatés à 90 jours.

