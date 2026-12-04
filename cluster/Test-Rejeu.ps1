param([int]$Nombre = 100, [int]$Attente = 240)
$ErrorActionPreference = 'Stop'
if ($Nombre -lt 1 -or $Attente -lt 1) { throw 'Nombre et Attente doivent être positifs.' }
Push-Location -LiteralPath $PSScriptRoot
try {
    $export = 'data/export/dashboard.json'
    if (-not (Test-Path -LiteralPath $export)) { throw 'Lancer le DAG et attendre sa première publication Gold.' }
    $avant = Get-Content -Raw -Encoding UTF8 -LiteralPath $export | ConvertFrom-Json
    docker compose exec -T engine python jobs/generate.py replay --limit $Nombre --delay 0
    if ($LASTEXITCODE -ne 0) { throw 'Le rejeu a échoué.' }

    $deadline = (Get-Date).AddSeconds($Attente)
    do {
        Start-Sleep -Seconds 3
        $apres = Get-Content -Raw -Encoding UTF8 -LiteralPath $export | ConvertFrom-Json
        if ($avant.generated_at -ne $apres.generated_at) { break }
    } while ((Get-Date) -lt $deadline)

    if ($avant.generated_at -eq $apres.generated_at) { throw 'Aucun nouvel export Gold pendant la fenêtre de test.' }
    if ($avant.model_version -ne $apres.model_version) { throw 'Le modèle a changé pendant le test. Rejouer après le réentraînement.' }
    foreach ($k in 'transactions','alerts','suspicious_amount') {
        if ($avant.kpis.$k -ne $apres.kpis.$k) { throw "Le rejeu a modifié l’indicateur $k." }
    }
    Write-Host "Réconciliation confirmée sur les agrégats Gold. Transactions : $($apres.kpis.transactions). Alertes : $($apres.kpis.alerts)."
} finally {
    Pop-Location
}

