# Moteur local de détection

Ce répertoire contient deux modèles entraînés et le moteur utilisé par l’interface autonome. Node.js suffit pour reproduire l’expérience. Le calcul distribué MLlib se trouve dans le dossier `cluster`.

## Reproduire les résultats

Depuis ce répertoire, exécuter les commandes suivantes.

```sh
node train.js
node verify.js
node generate.js 32000 transactions.csv 8421
```

L’entraînement régénère les modèles, les métriques et les données de démonstration. La dernière commande permet de créer séparément le CSV d’entraînement. Les scripts utilisent une graine déterministe et les modules standards de Node.js. Le lot livré dans `demo.csv` est indépendant de l’entraînement et du test. Il peut servir à vérifier un parcours d’import ou un rejeu.

## Données et protocole

Le générateur crée un historique synthétique au schéma PaySim, avec un identifiant stable supplémentaire `txId`. Les opérations légitimes et frauduleuses peuvent présenter des montants semblables. La fréquence des fraudes est enrichie pour disposer d’un nombre exploitable de cas au test. Les résultats caractérisent ce générateur. Leur transposition à PaySim officiel ou à des transactions bancaires requiert une nouvelle évaluation.

| Sous-ensemble | Heures du simulateur | Lignes | Fraudes |
| --- | --- | ---: | ---: |
| Entraînement | 1 à 432 | 19 200 | 300 |
| Validation | 433 à 576 | 6 400 | 94 |
| Test final | 577 à 720 | 6 400 | 117 |

Les variables incluent le montant logarithmique, la part du solde d’origine mobilisée (plafonnée à trois), l’indication de solde nul, l’activité cumulée de l’émetteur, sa moyenne historique de montant, l’écart logarithmique par rapport à cette moyenne, l’heure cyclique et le type d’opération. Chaque heure est traitée en bloc. Seules les heures clôturées alimentent les variables historiques d’un émetteur. Une évaluation par préfixe utilise ainsi le même contexte qu’un rejeu chronologique complet. La cible sert à l’entraînement et à l’évaluation. Les deux soldes finaux et le signal du simulateur sont exclus du calcul des variables.

La régression logistique est ajustée par descente de gradient stochastique avec normalisation apprise sur l’entraînement et pénalité L2. La forêt comporte 28 arbres ajustés sur des échantillons bootstrap. Chaque nœud considère cinq variables et minimise l’impureté de Gini. La profondeur maximale est huit, avec au moins 14 observations par feuille. Le lissage des fréquences par feuille évite les scores extrêmes sur les très petits effectifs.

Chaque modèle reçoit son propre seuil, choisi au meilleur F1 sur la validation. Le modèle retenu maximise l’aire sous la courbe précision-rappel sur cette même validation. Le seuil et le modèle restent fixes pendant le test. Le PR-AUC est calculé par intégration trapézoïdale sur les scores distincts, l’average precision par pondération des gains de rappel. Les observations ex æquo sont traitées ensemble.

## Résultat et interprétation

Sur le test indépendant, la forêt détecte 71 fraudes sur 117 et produit 85 fausses alertes, soit 156 alertes à examiner. Sa précision atteint 45,5 % pour un rappel de 60,7 %. Le rappel de la régression logistique atteint 42,7 % sur la même période. Un changement de seuil modifierait la charge des analystes. Toute règle de production nécessite une estimation des coûts métier et une nouvelle validation sur des données représentatives.

| Modèle | Seuil | Exactitude | Précision | Rappel | F1 | ROC-AUC | PR-AUC |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Logistique | 0,29395 | 0,9806 | 0,4673 | 0,4274 | 0,4464 | 0,9388 | 0,3450 |
| Forêt | 0,20711 | 0,9795 | 0,4551 | 0,6068 | 0,5201 | 0,9538 | 0,3685 |

`evaluation.json` fournit les résultats non arrondis, y compris les quatre cellules des matrices de confusion pour les deux périodes. Le score classe les opérations par niveau de risque. Son interprétation comme probabilité bancaire exigerait une calibration indépendante. Les observations affichées par le moteur décrivent les caractéristiques de la transaction. Elles peuvent orienter une revue même lorsque l’opération est légitime.

## Contrat pour l’interface

Charger `runtime.js`, `artifacts.js` et `demo.js`, puis appeler `FraudModel.scoreRows(FraudDemo, FraudArtifacts)`. Chaque sortie conserve les champs d’origine et ajoute `score`, `alert` et `reasons`. Les scores sont calculés dans l’ordre des heures et restitués dans l’ordre d’entrée. Le moteur utilise les antécédents présents dans la collection fournie. Pour un flux incrémental, fournir le contexte historique antérieur ou employer le pipeline distribué. Le seuil est inclusif.
