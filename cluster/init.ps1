$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (-not (Test-Path -LiteralPath '.env')) {
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $settings = foreach ($name in 'DB_PASSWORD','BI_PASSWORD','PSEUDONYM_KEY','ADMIN_PASSWORD','APP_KEY') {
            $bytes = New-Object byte[] 32
            $rng.GetBytes($bytes)
            "$name=" + ([BitConverter]::ToString($bytes) -replace '-','').ToLowerInvariant()
        }
        [IO.File]::WriteAllLines((Join-Path $PSScriptRoot '.env'), [string[]]$settings)
    } finally { $rng.Dispose() }
}
New-Item -ItemType Directory -Force -Path 'data/input','data/export' | Out-Null
if (-not (Test-Path 'data/input/replay.csv')) { New-Item -ItemType File 'data/input/replay.csv' | Out-Null }
Write-Host 'Configuration locale prête. Les secrets de démonstration se trouvent dans .env.'
