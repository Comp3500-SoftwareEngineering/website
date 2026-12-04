# Restart the local stack on Windows (PowerShell 5.1 or 7): MongoDB, API, local sign-in issuer (Docker Desktop) and the site dev server.
# With SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY set (deploy/.env or the environment) it signs in with Supabase instead of the local issuer.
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

if (Get-Command git -ErrorAction SilentlyContinue) {
	git config core.hooksPath .githooks 2>$null
	if ($LASTEXITCODE -eq 0) { Write-Host '==> git hook on: each commit runs ./unit-checking.sh (needs Go and Docker)' }
}

function New-Password {
	$bytes = New-Object byte[] 24
	[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
	return -join ($bytes | ForEach-Object { $_.ToString('x2') })
}
if (-not (Test-Path deploy/.env)) {
	docker volume inspect deploy_mongo-data *> $null
	if ($LASTEXITCODE -eq 0) { throw 'deploy/.env is missing but the database already exists. Restore the old file, or delete the data first: docker volume rm deploy_mongo-data' }
	$lines = Get-Content deploy/.env.example | ForEach-Object {
		if ($_ -like 'MONGO_ROOT_PASSWORD=*') { "MONGO_ROOT_PASSWORD=$(New-Password)" }
		elseif ($_ -like 'MONGO_APP_PASSWORD=*') { "MONGO_APP_PASSWORD=$(New-Password)" }
		else { $_ }
	}
	[System.IO.File]::WriteAllLines((Join-Path $PSScriptRoot 'deploy/.env'), [string[]]$lines)
	Write-Host '==> wrote deploy/.env with new random passwords'
}
function Get-Setting([string]$Name) {
	$value = [Environment]::GetEnvironmentVariable($Name)
	if (-not $value) {
		foreach ($line in Get-Content deploy/.env) {
			if ($line.StartsWith("$Name=")) { $value = $line.Substring($Name.Length + 1) }
		}
	}
	return ("$value" -replace '["'']', '').Trim().TrimEnd('/')
}
$SupabaseUrl = Get-Setting 'SUPABASE_URL'
$SupabaseKey = Get-Setting 'SUPABASE_PUBLISHABLE_KEY'
$Supabase = [bool]($SupabaseUrl -or $SupabaseKey)
if ($Supabase) {
	if (-not ($SupabaseUrl -and $SupabaseKey)) { throw 'set both SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY, or neither' }
	if (-not $SupabaseKey.StartsWith('sb_publishable_')) { throw 'SUPABASE_PUBLISHABLE_KEY must be the publishable key (sb_publishable_...), never a secret key' }
} elseif (-not (Test-Path deploy/docker-compose.override.yml)) {
	throw 'no sign-in is set up yet. For real sign-in, put SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in deploy/.env (see src/pages/guide/index.md). For local test sign-in, copy deploy/docker-compose.override.example.yml to deploy/docker-compose.override.yml and set DEV_ALLOWED_EMAILS.'
}

function Wait-For([string]$Url, [string]$Label) {
	for ($i = 0; $i -lt 60; $i++) {
		try { Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec 2 | Out-Null; return } catch { Start-Sleep -Seconds 1 }
	}
	throw "timed out waiting for $Label at $Url"
}

if ($Supabase) {
	Write-Host "==> MongoDB and API, signing in with Supabase ($SupabaseUrl)"
	$env:SUPABASE_ISSUER = "$SupabaseUrl/auth/v1"
	$env:ALLOWED_ORIGINS = $Site
	Invoke-Checked { docker compose -f docker-compose.yml up -d --build --remove-orphans }
	Wait-For "$Api/healthz" 'the API'
} else {
	Write-Host '==> MongoDB, API and local issuer (an empty database loads the example catalogue by itself)'
	Invoke-Checked { docker compose up -d --build }
	Wait-For "$Api/healthz" 'the API'
	Wait-For "$Issuer/.well-known/jwks.json" 'the local issuer'
}

Write-Host '==> site'
Stop-Site
bun install --frozen-lockfile
if ($LASTEXITCODE -ne 0) { throw 'bun install failed' }
$env:PUBLIC_API_URL = $Api
$env:PUBLIC_DEV_ISSUER_URL = if ($Supabase) { '' } else { $Issuer }
$env:PUBLIC_SUPABASE_URL = $SupabaseUrl
$env:PUBLIC_SUPABASE_PUBLISHABLE_KEY = $SupabaseKey
bun run astro dev --background
if ($LASTEXITCODE -ne 0) { throw 'the site did not start' }
Wait-For $Site 'the site'

Write-Host ''
Write-Host "site    $Site   (sign in at $Site/login/)"
Write-Host "api     $Api/v1/products"
Write-Host 'stop    .\restart-windows.ps1 stop'
