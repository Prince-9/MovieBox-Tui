$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$secretPath = Join-Path $root '.local/vercel-web-password.txt'
if (-not (Test-Path -LiteralPath $secretPath)) {
    throw "Create $secretPath with the frontend login password first."
}
Set-Location -LiteralPath $root
$env:MOVIEBOX_WEB_BASIC_PASSWORD = [System.IO.File]::ReadAllText($secretPath).Trim()
if (-not $env:MOVIEBOX_WEB_BASIC_PASSWORD) { throw 'The password file is empty.' }
$env:MOVIEBOX_WEB_BIND = '127.0.0.1:18787'
$env:MOVIEBOX_CONFIG_DIR = Join-Path $root '.local/config'
$env:MOVIEBOX_DATA_DIR = Join-Path $root '.local/data'
& cargo run --locked --no-default-features --bin moviebox-web
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
