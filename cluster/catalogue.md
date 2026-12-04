# Catalogue de données FraudShield

| Actif | Grain | Source et destination | Accès |
| --- | --- | --- | --- |
| Bronze batch | Ligne reçue | CSV vers Delta Bronze | Exploitant |
| Bronze stream | Partition et offset Kafka | Kafka Connect vers Delta Bronze | Exploitant |
| Silver | Transaction dédupliquée | Bronze contrôlé par Great Expectations vers préparation ML et Gold | Ingénierie |
| Rejets | Enregistrement rejeté et motif | Contrôles Silver vers diagnostic | Exploitant |
| Gold | Transaction et score actif | Silver et modèle MLlib vers agrégats | Ingénierie |
| Cube | Heure, type et sous-totaux Spark SQL | Gold vers PostgreSQL et Superset | Lecteur BI sur la table de détail |
| Alertes | Transaction signalée et score | Gold vers PostgreSQL et JSON | Analyste |
| Modèle actif | Version, seuil et métriques | MLlib et MLflow vers Gold | Exploitant |

Le brut est conservé dans les volumes locaux réservés au traitement. Les comptes sont pseudonymisés dans le chemin Silver avec une clé locale. Les agrégats publiés exposent le type, le pas de simulation et les mesures. Les détails d’alertes utilisent un identifiant de transaction sans les identifiants de comptes. Les identifiants et scores ne doivent pas entrer dans les exports de soutenance si une source non synthétique est utilisée.

Le rôle PostgreSQL `bi_reader` dispose d’un accès en lecture aux tables de restitution. Airflow, Grafana et Superset utilisent des identifiants générés au premier démarrage. Les ports des interfaces servent uniquement le loopback. Les fichiers de données, les secrets et les checkpoints sont exclus du dépôt. Le catalogue statique décrit le lignage du déploiement pédagogique. L’intégration OpenMetadata et la purge automatique par politique de rétention restent à ajouter pour un déploiement gouverné.

