param(
    [string]$Archive = (Join-Path $PSScriptRoot 'data/paysim-kaggle.zip'),
    [string]$Python = 'python'
)
$ErrorActionPreference = 'Stop'
$source = $PSScriptRoot
$stage = Join-Path $source 'data/recette-integrale'
$inputPath = Join-Path $stage 'data/input'
$jobs = Join-Path $stage 'jobs'
New-Item -ItemType Directory -Force -Path $inputPath,$jobs | Out-Null
$manifestPath = Join-Path $inputPath 'source.json'
$historyPath = Join-Path $inputPath 'history.csv'
if (-not (Test-Path -LiteralPath $manifestPath) -or -not (Test-Path -LiteralPath $historyPath)) {
    & $Python (Join-Path $source 'jobs/prepare_paysim.py') $Archive $inputPath --full
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
$provenance = Get-Content -Raw -LiteralPath $manifestPath | ConvertFrom-Json
if ($provenance.input_rows -ne 6362620 -or $provenance.source_rows -ne 6362620) {
    throw 'La recette intégrale exige les 6 362 620 transactions de PaySim.'
}
$configuration = [IO.File]::ReadAllLines((Join-Path $source '.env')) | Where-Object { $_ -notmatch '^FRAUDSHIELD_' }
[IO.File]::WriteAllLines((Join-Path $stage '.env'), [string[]](@($configuration) + @(
    'FRAUDSHIELD_LAKE_VOLUME=fraudshield-full_lake',
    'FRAUDSHIELD_REQUIRE_INPUT=1'
)))
Copy-Item -LiteralPath (Join-Path $source 'docker-compose.yml'),(Join-Path $source 'compose-recette-integrale.yaml') -Destination $stage -Force
Get-ChildItem -File -LiteralPath (Join-Path $source 'jobs') -Filter '*.py' | Copy-Item -Destination $jobs -Force
$compose = @('compose','--project-directory',$stage,'-p','fraudshield-full','-f',
    (Join-Path $stage 'docker-compose.yml'),'-f',(Join-Path $stage 'compose-recette-integrale.yaml'))
& docker @compose up -d --no-build engine
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$timings = @()
foreach ($action in 'ingest','fit','publish') {
    $watch = [Diagnostics.Stopwatch]::StartNew()
    & docker @compose exec -T engine python jobs/run.py $action
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    $timings += [pscustomobject]@{ Action=$action; Secondes=[math]::Round($watch.Elapsed.TotalSeconds,1) }
    $timings | ConvertTo-Json | Set-Content -Encoding utf8 -LiteralPath (Join-Path $stage 'timings.json')
}
$dashboardPath = Join-Path $stage 'data/export/dashboard.json'
$dashboard = Get-Content -Raw -LiteralPath $dashboardPath | ConvertFrom-Json
if ($dashboard.dataset.input_rows -ne $provenance.input_rows -or $dashboard.kpis.transactions -ne $provenance.input_rows) {
    throw 'Les compteurs Gold ne correspondent pas à la volumétrie intégrale.'
}
Write-Host $dashboardPath
