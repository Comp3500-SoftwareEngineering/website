# Restart the local stack on Windows (PowerShell 5.1 or 7): MongoDB, API, local sign-in issuer (Docker Desktop) and the site dev server.
#   .\restart-windows.ps1         rebuild and restart everything
#   .\restart-windows.ps1 stop    stop the site and the containers (data is kept)
param([string]$Action = 'start')
# Windows PowerShell 5.1 turns anything a native command writes to stderr (docker prints progress there) into an error, so check $LASTEXITCODE instead.
$ErrorActionPreference = 'Continue'
Set-Location $PSScriptRoot

$Api = 'http://localhost:8080'
$Issuer = 'http://localhost:9999'
$Site = 'http://localhost:4321'

foreach ($tool in 'docker', 'bun') {
	if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { throw "missing: $tool (install Docker Desktop and Bun, https://bun.sh)" }
}
docker info *> $null
if ($LASTEXITCODE -ne 0) { throw 'Docker Desktop is not running. Start it and run this again.' }

function Invoke-Checked([scriptblock]$Command) {
	Push-Location deploy
	try { & $Command } finally { Pop-Location }
	if ($LASTEXITCODE -ne 0) { throw "failed: $Command" }
}
function Stop-Site { try { bun run astro dev stop *> $null } catch { } }

if ($Action -eq 'stop') {
	Stop-Site
	Invoke-Checked { docker compose down }
	Write-Host 'stopped'
	return
}

if (-not (Test-Path deploy/.env)) { throw 'deploy/.env is missing: Copy-Item deploy/.env.example deploy/.env and put random passwords in it' }
if (-not (Test-Path deploy/docker-compose.override.yml)) { throw 'deploy/docker-compose.override.yml is missing: copy deploy/docker-compose.override.example.yml to it and set DEV_ALLOWED_EMAILS' }

function Wait-For([string]$Url, [string]$Label) {
	for ($i = 0; $i -lt 60; $i++) {
		try { Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec 2 | Out-Null; return } catch { Start-Sleep -Seconds 1 }
	}
	throw "timed out waiting for $Label at $Url"
}

Write-Host '==> MongoDB'
Invoke-Checked { docker compose up -d --build --wait mongo }
Write-Host '==> catalogue (a collection that already has products is left alone)'
$seed = (bun scripts/seed-products.mjs) -join "`n"
if ($LASTEXITCODE -ne 0) { throw 'could not build the seed script' }
Push-Location deploy
try { $seed | docker compose exec -T mongo sh -c 'mongosh --quiet --file /dev/stdin -u "$MONGO_APP_USER" -p "$MONGO_APP_PASSWORD" --authenticationDatabase "$MONGO_DB" "$MONGO_DB"' } finally { Pop-Location }
if ($LASTEXITCODE -ne 0) { throw 'seeding failed' }
Write-Host '==> API and local issuer'
Invoke-Checked { docker compose up -d --build }
Wait-For "$Api/healthz" 'the API'
Wait-For "$Issuer/.well-known/jwks.json" 'the local issuer'

Write-Host '==> site'
Stop-Site
$env:PUBLIC_API_URL = $Api
$env:PUBLIC_DEV_ISSUER_URL = $Issuer
bun run astro dev --background
if ($LASTEXITCODE -ne 0) { throw 'the site did not start' }
Wait-For $Site 'the site'

Write-Host ''
Write-Host "site    $Site   (sign in at $Site/login/)"
Write-Host "api     $Api/v1/products"
Write-Host 'stop    .\restart-windows.ps1 stop'
