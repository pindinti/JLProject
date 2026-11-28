[CmdletBinding()]
param(
  [switch]$StartOfficialDevelopment,
  [switch]$CheckOnly
)

$ErrorActionPreference = "Stop"
$projectId = "rapid-mud-63974868"
$officialBranchId = "br-delicate-glitter-b6mj0051"
$rehearsalBranchId = "br-tiny-flower-b6epr96q"
$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$rehearsalConfigDirectory = Join-Path $repositoryRoot ".wrangler\phase4b7-auth"

if ($CheckOnly -and $StartOfficialDevelopment) {
  throw "Use CheckOnly alone, or omit it to start both local profiles."
}

function Read-IgnoredEnvironmentFile([string]$relativePath) {
  $path = Join-Path $repositoryRoot $relativePath
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
    throw "Required local configuration is missing: $relativePath"
  }

  $gitPath = $relativePath.Replace("\", "/")
  & git -C $repositoryRoot check-ignore --quiet -- $gitPath
  if ($LASTEXITCODE -ne 0) {
    throw "Refusing to read a configuration file that is not ignored by Git: $relativePath"
  }

  $values = @{}
  foreach ($line in [IO.File]::ReadAllLines($path)) {
    if ($line -match '^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$') {
      $value = $matches[2].Trim()
      if ($value.Length -ge 2 -and
          (($value[0] -eq '"' -and $value[$value.Length - 1] -eq '"') -or
           ($value[0] -eq "'" -and $value[$value.Length - 1] -eq "'"))) {
        $value = $value.Substring(1, $value.Length - 2)
      }
      $values[$matches[1]] = $value
    }
  }
  return $values
}

function New-LocalProfile([string]$name, [int]$port, [string]$workerFile, [string]$clientFile,
  [string]$branchId, [string]$viteConfig) {
  $worker = Read-IgnoredEnvironmentFile $workerFile
  $client = Read-IgnoredEnvironmentFile $clientFile
  foreach ($key in @("DATABASE_URL", "NEON_AUTH_BASE_URL")) {
    if (-not $worker.ContainsKey($key) -or [string]::IsNullOrWhiteSpace($worker[$key])) {
      throw "$name Worker configuration is missing a required binding."
    }
  }
  if (-not $client.ContainsKey("VITE_NEON_AUTH_URL") -or
      [string]::IsNullOrWhiteSpace($client["VITE_NEON_AUTH_URL"])) {
    throw "$name frontend configuration is missing its Auth URL."
  }

  try {
    $databaseUri = [Uri]$worker["DATABASE_URL"]
    $workerAuthUri = [Uri]$worker["NEON_AUTH_BASE_URL"]
    $clientAuthUri = [Uri]$client["VITE_NEON_AUTH_URL"]
  } catch {
    throw "$name local configuration contains an invalid URL."
  }
  $role = [Uri]::UnescapeDataString($databaseUri.UserInfo.Split(':')[0])
  if ($role -ne "jlproject_worker") {
    throw "$name Worker must use the limited jlproject_worker role."
  }
  if ($workerAuthUri.Scheme -ne "https" -or $clientAuthUri.Scheme -ne "https" -or
      $workerAuthUri.AbsoluteUri.TrimEnd('/') -ne $clientAuthUri.AbsoluteUri.TrimEnd('/')) {
    throw "$name Worker and frontend Auth configuration do not match."
  }
  if ($viteConfig -and -not (Test-Path -LiteralPath (Join-Path $repositoryRoot $viteConfig) -PathType Leaf)) {
    throw "$name isolated Vite configuration is missing."
  }

  return [pscustomobject]@{
    Name = $name
    Port = $port
    BranchId = $branchId
    DatabaseHost = $databaseUri.Host
    AuthUrl = $workerAuthUri.AbsoluteUri.TrimEnd('/')
    AuthHostPrefix = $workerAuthUri.Host.Split('.')[0]
    Worker = $worker
    ViteConfig = $viteConfig
  }
}

function Get-NeonJson([string[]]$arguments, [string]$description) {
  $output = & npx.cmd neon@latest @arguments 2>$null
  if ($LASTEXITCODE -ne 0) {
    throw "Neon CLI could not read $description. No local server was started."
  }
  try {
    return (($output -join "`n") | ConvertFrom-Json)
  } catch {
    throw "Neon CLI returned an unreadable $description response. No local server was started."
  }
}

function Test-BranchAssociation($records, [string]$marker, [string]$branchId) {
  $matches = @($records | Where-Object {
    $recordText = ConvertTo-Json -InputObject $_ -Depth 20 -Compress
    $recordText.Contains($marker) -and $recordText.Contains($branchId)
  })
  return $matches.Count -eq 1
}

function Assert-ProfileTargetsBranch($profile, $records) {
  if (-not (Test-BranchAssociation $records $profile.DatabaseHost $profile.BranchId)) {
    throw "$($profile.Name) DATABASE_URL does not map to its approved Neon branch. No local server was started."
  }
  if (-not (Test-BranchAssociation $records $profile.AuthHostPrefix $profile.BranchId)) {
    throw "$($profile.Name) Auth endpoint does not map to its approved Neon branch. No local server was started."
  }
}

function Assert-PortAvailable([int]$port) {
  $probe = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::IPv6Any, $port)
  try {
    $probe.Server.DualMode = $true
    $probe.Server.ExclusiveAddressUse = $true
    $probe.Start()
  } catch {
    throw "Port $port is already in use. The existing process was left untouched."
  } finally {
    $probe.Stop()
  }
}

function Start-ViteProfile($profile, [string]$logDirectory, [string]$nodePath) {
  $viteEntry = Join-Path $repositoryRoot "node_modules\vite\bin\vite.js"
  $arguments = @($viteEntry, "--host", "localhost", "--port", [string]$profile.Port, "--strictPort")
  if ($profile.ViteConfig) { $arguments += @("--config", $profile.ViteConfig) }

  return Start-Process -FilePath $nodePath -ArgumentList $arguments -WorkingDirectory $repositoryRoot `
    -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $logDirectory "vite-$($profile.Port).out.log") `
    -RedirectStandardError (Join-Path $logDirectory "vite-$($profile.Port).err.log")
}

function Wait-ForProfile([int]$port, [System.Diagnostics.Process]$process) {
  $healthUrl = "http://localhost:$port/api/health"
  $databaseUrl = "http://localhost:$port/api/internal/database-connectivity"
  for ($attempt = 0; $attempt -lt 120; $attempt++) {
    if ($process.HasExited) { throw "Local Worker on port $port exited during startup." }
    try {
      $health = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 2
      if ($health.status -eq "ok") {
        $database = Invoke-RestMethod -Uri $databaseUrl -TimeoutSec 2
        if ($database.status -eq "ok") { return }
      }
    } catch { }
    Start-Sleep -Milliseconds 500
  }
  throw "Local Worker on port $port did not pass health and database checks."
}

$officialProfile = New-LocalProfile "Official Development" 5174 ".dev.vars" ".env.local" `
  $officialBranchId ""
$rehearsalProfile = New-LocalProfile "Disposable rehearsal" 5175 `
  ".wrangler/phase4b7-auth/.dev.vars" ".wrangler/phase4b7-auth/.env.local" `
  $rehearsalBranchId ".wrangler/phase4b7-auth/vite.config.mjs"

if (-not (Test-Path -LiteralPath (Join-Path $rehearsalConfigDirectory "identities.json") -PathType Leaf)) {
  throw "The existing rehearsal identity manifest is missing. No accounts or fixtures were recreated."
}
& git -C $repositoryRoot check-ignore --quiet -- ".wrangler/phase4b7-auth/identities.json"
if ($LASTEXITCODE -ne 0) { throw "The rehearsal identity manifest is not ignored by Git." }
if ($rehearsalProfile.Worker["DEPENDENCY_ROUTES_ENABLED"] -ne "true" -or
    $rehearsalProfile.Worker["DEPENDENCY_PREVIEW_SIGNING_KEY"].Length -lt 32 -or
    $rehearsalProfile.Worker["JLPROJECT_ENV"] -ne "development") {
  throw "Rehearsal dependency route configuration is incomplete. No local server was started."
}
if ($officialProfile.AuthUrl -eq $rehearsalProfile.AuthUrl -or
    $officialProfile.DatabaseHost -eq $rehearsalProfile.DatabaseHost) {
  throw "The two local profiles are not isolated from one another."
}

$endpointResponse = Get-NeonJson @("api", "/projects/$projectId/endpoints", "--output", "json", "--no-analytics") `
  "project endpoint metadata"
$endpointRecords = @($endpointResponse.endpoints)
if ($endpointRecords.Count -eq 0) { throw "Neon returned no endpoint metadata. No local server was started." }
$rehearsalBranch = Get-NeonJson @("branches", "get", $rehearsalBranchId, "--project-id", $projectId,
  "--output", "json", "--no-analytics") "rehearsal branch metadata"
if ($rehearsalBranch.current_state -ne "ready" -or $rehearsalBranch.parent_id -ne $officialBranchId) {
  throw "The rehearsal branch is not ready with the expected Development parent. No local server was started."
}
Assert-ProfileTargetsBranch $officialProfile $endpointRecords
Assert-ProfileTargetsBranch $rehearsalProfile $endpointRecords

$profilesToStart = if ($StartOfficialDevelopment) { @($officialProfile, $rehearsalProfile) }
  else { @($rehearsalProfile) }
if (-not $CheckOnly) {
  foreach ($profile in $profilesToStart) { Assert-PortAvailable $profile.Port }
}

if ($CheckOnly) {
  Write-Output "Configuration preflight passed: port 5174 maps to official Development; port 5175 maps to the ready disposable child."
  Write-Output "Worker and frontend Auth bindings match within each profile. No server was started."
  return
}

$nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $nodeCommand) { $nodeCommand = Get-Command node -ErrorAction Stop }
$logDirectory = Join-Path $repositoryRoot ".wrangler\local-schedule-logs"
New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
$runId = Get-Date -Format "yyyyMMdd-HHmmss"
$started = @()
try {
  foreach ($profile in $profilesToStart) {
    $profileLogDirectory = Join-Path $logDirectory $runId
    New-Item -ItemType Directory -Path $profileLogDirectory -Force | Out-Null
    $process = Start-ViteProfile $profile $profileLogDirectory $nodeCommand.Source
    $started += $process
  }
  foreach ($index in 0..($profilesToStart.Count - 1)) {
    $profile = $profilesToStart[$index]
    Wait-ForProfile $profile.Port $started[$index]
    Write-Output "$($profile.Name): http://localhost:$($profile.Port)/ (health and database connectivity passed)."
  }
  if ($StartOfficialDevelopment) {
    Write-Output "Both independent profiles are running; no schedule mutation was performed."
  }
} catch {
  foreach ($process in $started) {
    if (-not $process.HasExited) { Stop-Process -Id $process.Id -ErrorAction SilentlyContinue }
  }
  throw
}
