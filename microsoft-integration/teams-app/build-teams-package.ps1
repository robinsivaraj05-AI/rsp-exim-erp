# ============================================================
# Builds the Microsoft Teams app package (rsp-exim-erp-teams.zip)
# ============================================================
# Usage (PowerShell, from this folder):
#   .\build-teams-package.ps1 `
#     -FrontendDomain "rsp-exim-erp-web.azurestaticapps.net" `
#     -ClientId       "<Application (client) ID from Entra ID>"
#
# Then upload rsp-exim-erp-teams.zip in the Teams admin center
# (Teams apps > Manage apps > Upload new app).
# ============================================================
param(
  [Parameter(Mandatory = $true)] [string] $FrontendDomain,
  [Parameter(Mandatory = $true)] [string] $ClientId,
  # Keep the same Teams app ID for every update; it is saved in teams-app-id.txt
  [string] $TeamsAppId
)

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$FrontendDomain = $FrontendDomain -replace '^https?://', '' -replace '/+$', ''

if (-not $TeamsAppId) {
  if (Test-Path 'teams-app-id.txt') { $TeamsAppId = (Get-Content 'teams-app-id.txt' -Raw).Trim() }
  else { $TeamsAppId = [guid]::NewGuid().ToString(); Set-Content 'teams-app-id.txt' $TeamsAppId }
}

$manifest = (Get-Content 'manifest.template.json' -Raw) `
  -replace '{{FRONTEND_DOMAIN}}', $FrontendDomain `
  -replace '{{CLIENT_ID}}', $ClientId `
  -replace '{{TEAMS_APP_ID}}', $TeamsAppId

$build = Join-Path $PSScriptRoot 'build'
if (Test-Path $build) { Remove-Item $build -Recurse -Force }
New-Item -ItemType Directory $build | Out-Null
Set-Content (Join-Path $build 'manifest.json') $manifest -Encoding UTF8
Copy-Item 'color.png', 'outline.png' $build

$zip = Join-Path $PSScriptRoot 'rsp-exim-erp-teams.zip'
if (Test-Path $zip) { Remove-Item $zip }
Compress-Archive -Path (Join-Path $build '*') -DestinationPath $zip

Write-Host "Teams package created: $zip" -ForegroundColor Green
Write-Host "Teams app ID: $TeamsAppId (saved in teams-app-id.txt, keep it for updates)"
