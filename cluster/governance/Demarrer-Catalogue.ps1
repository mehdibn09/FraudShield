$ErrorActionPreference = 'Stop'
$cluster = Split-Path -Parent $PSScriptRoot
$data = Join-Path $cluster 'data/openmetadata'
New-Item -ItemType Directory -Path $data -Force | Out-Null
$upstream = Join-Path $data 'compose-upstream.yaml'
if (-not (Test-Path -LiteralPath $upstream)) {
    $url = 'https://github.com/open-metadata/OpenMetadata/releases/download/1.12.15-release/docker-compose-postgres.yml'
    Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile "$upstream.tmp"
    Move-Item -LiteralPath "$upstream.tmp" -Destination $upstream
}
$local = Join-Path $PSScriptRoot 'compose-local.yaml'
docker compose -p fraudshield-catalogue -f $upstream -f $local config --quiet
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
docker compose -p fraudshield-catalogue -f $upstream -f $local up -d openmetadata-server
exit $LASTEXITCODE
