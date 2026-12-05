# Catalogue OpenMetadata et rétention

## Catalogue

Depuis ce dossier, exécuter `powershell -NoProfile -ExecutionPolicy Bypass -File .\Demarrer-Catalogue.ps1`. Le script déploie OpenMetadata 1.12.15, PostgreSQL et Elasticsearch. Ouvrir `http://127.0.0.1:8585/` après les migrations. Seule l’interface OpenMetadata est publiée sur le loopback. La configuration provient de la [distribution officielle](https://github.com/open-metadata/OpenMetadata/releases/tag/1.12.15-release).

Avec un jeton OpenMetadata autorisé à créer des actifs et leur lignage, lancer `python publier_catalogue.py`. Le script demande le jeton sans l’afficher. Il déclare six actifs et cinq liens, des sources CSV et Kafka au cube Gold. Les exécutions suivantes mettent à jour les mêmes actifs. Le catalogue contient le schéma et le lignage déclarés et exclut les valeurs transactionnelles.

L’inscription libre est désactivée. Lors du premier accès local, modifier le mot de passe administrateur livré par la distribution dans **Settings → Members → Admins**. La documentation OpenMetadata décrit la gestion du compte initial et des clés JWT pour un déploiement partagé. [Authentification OpenMetadata](https://docs.open-metadata.org/v1.12.x/deployment/security/basic-auth)

## Maintenance planifiée

La tâche `maintenance_delta` du DAG tourne après publication. Docker Compose active le mode `apply` pour les tables Bronze, Silver, quarantaine, Gold et cube du volume actif. Pour une simulation, définir `FRAUDSHIELD_RETENTION_MODE=dry-run` dans `.env`, puis recréer le service `engine`. Les deux modes écrivent leur résultat dans `/data/monitor/retention.json` et conservent les garde-fous de Delta Lake.

En mode simulation, `result_rows` indique le nombre de chemins candidats renvoyés par Delta. En mode application, cette valeur compte les lignes de retour de la commande SQL.

| Données | Règle du projet |
| --- | --- |
| Fichiers Delta obsolètes | VACUUM après 30 jours. Les fichiers nécessaires à la version active sont conservés. |
| Rejets | Expiration logique après 90 jours, puis éligibilité à VACUUM après 30 jours. Un rejet ancien sans horodatage démarre son délai de 90 jours lors de la première maintenance en mode application. |
| CSV PaySim et tables actives | Conservation dans le volume de recette tant que nécessaire à la reproduction. |
| Journaux et sauvegardes | La procédure Delta couvre les fichiers de données obsolètes. La durée de conservation des sauvegardes et des exports reste à définir pour tout futur déploiement. |

L’environnement de soutenance utilise des transactions simulées. Les comptes Silver sont pseudonymisés et le rôle PostgreSQL BI accède uniquement aux tables publiées en lecture. L’introduction de données personnelles exigerait notamment une finalité autorisée, une politique de conservation approuvée et un contrôle des accès et des sauvegardes.

[Documentation officielle de la rétention Delta](https://docs.delta.io/delta-utility/)
