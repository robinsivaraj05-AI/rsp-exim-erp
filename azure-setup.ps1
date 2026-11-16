<#
.SYNOPSIS
    Provisions all Azure resources needed for RSP EXIM ERP.

.DESCRIPTION
    Creates: Resource Group, MySQL Flexible Server, App Service (backend),
    Azure Static Web App (frontend), and configures all App Service settings.

.PARAMETER ResourceGroup
    Azure resource group name. Default: rsp-exim-erp-rg

.PARAMETER Location
    Azure region. Default: uaenorth (Dubai)

.PARAMETER AppName
    Azure App Service name for backend. Must be globally unique.

.PARAMETER StaticWebAppName
    Azure Static Web App name for frontend. Must be globally unique.

.PARAMETER MySQLServerName
    Azure MySQL Flexible Server name. Must be globally unique.

.EXAMPLE
    .\azure-setup.ps1 -AppName "mycompany-erp-api" -StaticWebAppName "mycompany-erp-web" -MySQLServerName "mycompany-erp-mysql"

.NOTES
    Requires: Azure CLI (az) installed and logged in (az login)
    Install Azure CLI: https://aka.ms/installazurecli
#>

param(
    [string]$ResourceGroup    = "rsp-exim-erp-rg",
    [string]$Location         = "uaenorth",
    [string]$AppName          = "rsp-exim-erp-api",
    [string]$StaticWebAppName = "rsp-exim-erp-web",
    [string]$MySQLServerName  = "rsp-exim-mysql",
    [string]$MySQLAdminUser   = "rspadmin",
    [string]$MySQLDBName      = "rsp_exim_erp",
    [string]$AppServicePlan   = "rsp-exim-plan"
)

# ── Preflight checks ──────────────────────────────────────────────────────────
if (-not (Get-Command az -ErrorAction SilentlyContinue)) {
    Write-Error "Azure CLI not found. Install from https://aka.ms/installazurecli"
    exit 1
}

$loginCheck = az account show 2>&1
if ($LASTEXITCODE -ne 0) {
    Write-Error "Not logged in to Azure. Run: az login"
    exit 1
}

# Prompt for MySQL password securely
$MySQLAdminPasswordSecure = Read-Host "Enter MySQL admin password (min 8 chars, uppercase + number + symbol)" -AsSecureString
$MySQLAdminPassword = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
    [Runtime.InteropServices.Marshal]::SecureStringToBSTR($MySQLAdminPasswordSecure)
)

if ($MySQLAdminPassword.Length -lt 8) {
    Write-Error "Password must be at least 8 characters."
    exit 1
}

Write-Host ""
Write-Host "==========================================" -ForegroundColor Green
Write-Host "  RSP EXIM ERP — Azure Resource Setup" -ForegroundColor Green
Write-Host "==========================================" -ForegroundColor Green
Write-Host "  Resource Group : $ResourceGroup"
Write-Host "  Location       : $Location"
Write-Host "  Backend App    : $AppName"
Write-Host "  Frontend App   : $StaticWebAppName"
Write-Host "  MySQL Server   : $MySQLServerName"
Write-Host ""

# ── 1. Resource Group ─────────────────────────────────────────────────────────
Write-Host "[1/7] Creating resource group '$ResourceGroup'..." -ForegroundColor Cyan
az group create --name $ResourceGroup --location $Location --output none
Write-Host "      Done." -ForegroundColor Green

# ── 2. MySQL Flexible Server ──────────────────────────────────────────────────
Write-Host ""
Write-Host "[2/7] Creating MySQL Flexible Server '$MySQLServerName' (~5 min)..." -ForegroundColor Cyan
az mysql flexible-server create `
    --resource-group $ResourceGroup `
    --name $MySQLServerName `
    --location $Location `
    --admin-user $MySQLAdminUser `
    --admin-password $MySQLAdminPassword `
    --sku-name Standard_B1ms `
    --tier Burstable `
    --storage-size 20 `
    --version 8.0.21 `
    --high-availability Disabled `
    --public-access 0.0.0.0 `
    --output none

# Create the application database
Write-Host "      Creating database '$MySQLDBName'..." -ForegroundColor Cyan
az mysql flexible-server db create `
    --resource-group $ResourceGroup `
    --server-name $MySQLServerName `
    --database-name $MySQLDBName `
    --output none

# Allow Azure services to connect (for App Service)
az mysql flexible-server firewall-rule create `
    --resource-group $ResourceGroup `
    --name $MySQLServerName `
    --rule-name AllowAzureServices `
    --start-ip-address 0.0.0.0 `
    --end-ip-address 0.0.0.0 `
    --output none

Write-Host "      Done." -ForegroundColor Green

# ── 3. App Service Plan ───────────────────────────────────────────────────────
Write-Host ""
Write-Host "[3/7] Creating App Service Plan '$AppServicePlan' (Linux B1)..." -ForegroundColor Cyan
az appservice plan create `
    --name $AppServicePlan `
    --resource-group $ResourceGroup `
    --location $Location `
    --is-linux `
    --sku B1 `
    --output none
Write-Host "      Done." -ForegroundColor Green

# ── 4. App Service (Node.js backend) ─────────────────────────────────────────
Write-Host ""
Write-Host "[4/7] Creating App Service '$AppName' (Node 20 LTS)..." -ForegroundColor Cyan
az webapp create `
    --resource-group $ResourceGroup `
    --plan $AppServicePlan `
    --name $AppName `
    --runtime "NODE:20-lts" `
    --output none

# Enable logging
az webapp log config `
    --resource-group $ResourceGroup `
    --name $AppName `
    --application-logging filesystem `
    --level information `
    --output none

Write-Host "      Done." -ForegroundColor Green

# ── 5. Static Web App (React frontend) ───────────────────────────────────────
Write-Host ""
Write-Host "[5/7] Creating Azure Static Web App '$StaticWebAppName'..." -ForegroundColor Cyan
$staticAppJson = az staticwebapp create `
    --name $StaticWebAppName `
    --resource-group $ResourceGroup `
    --location $Location `
    --sku Free `
    --output json
$staticApp = $staticAppJson | ConvertFrom-Json
$frontendUrl = "https://$($staticApp.defaultHostname)"
Write-Host "      Done. URL: $frontendUrl" -ForegroundColor Green

# ── 6. Generate JWT secrets ───────────────────────────────────────────────────
Write-Host ""
Write-Host "[6/7] Generating secure JWT secrets..." -ForegroundColor Cyan
$jwtSecret = -join ((65..90) + (97..122) + (48..57) | Get-Random -Count 64 | ForEach-Object { [char]$_ })
$jwtRefreshSecret = -join ((65..90) + (97..122) + (48..57) | Get-Random -Count 64 | ForEach-Object { [char]$_ })
Write-Host "      Done." -ForegroundColor Green

# ── 7. Configure App Service environment variables ────────────────────────────
Write-Host ""
Write-Host "[7/7] Setting App Service environment variables..." -ForegroundColor Cyan
$mysqlHost = "$MySQLServerName.mysql.database.azure.com"

az webapp config appsettings set `
    --resource-group $ResourceGroup `
    --name $AppName `
    --settings `
        NODE_ENV=production `
        PORT=8080 `
        DB_HOST="$mysqlHost" `
        DB_PORT=3306 `
        DB_USER="$MySQLAdminUser" `
        DB_PASSWORD="$MySQLAdminPassword" `
        DB_NAME="$MySQLDBName" `
        DB_SSL=true `
        DB_POOL_LIMIT=10 `
        JWT_SECRET="$jwtSecret" `
        JWT_EXPIRES_IN=8h `
        JWT_REFRESH_SECRET="$jwtRefreshSecret" `
        JWT_REFRESH_EXPIRES_IN=7d `
        FRONTEND_URL="$frontendUrl" `
        COMPANY_NAME="RSP EXIM" `
        COMPANY_EMAIL="info@rspexim.com" `
        UPLOAD_PATH=uploads `
        MAX_FILE_SIZE=10485760 `
        WEBSITE_NODE_DEFAULT_VERSION="~20" `
    --output none

$backendUrl = "https://$AppName.azurewebsites.net"
Write-Host "      Done." -ForegroundColor Green

# ── Summary ───────────────────────────────────────────────────────────────────
Write-Host ""
Write-Host "==========================================" -ForegroundColor Green
Write-Host "  Azure Setup Complete!" -ForegroundColor Green
Write-Host "==========================================" -ForegroundColor Green
Write-Host ""
Write-Host "  Backend API  : $backendUrl" -ForegroundColor Yellow
Write-Host "  Frontend     : $frontendUrl" -ForegroundColor Yellow
Write-Host "  MySQL Host   : $mysqlHost" -ForegroundColor Yellow
Write-Host ""
Write-Host "NEXT STEPS:" -ForegroundColor Cyan
Write-Host ""
Write-Host "  1. Run database migrations from your local machine:" -ForegroundColor White
Write-Host "     Set .env with Azure DB values, then run:" -ForegroundColor Gray
Write-Host "     npm run migrate" -ForegroundColor Gray
Write-Host ""
Write-Host "  2. Push code to GitHub (create repo if needed):" -ForegroundColor White
Write-Host "     git init && git remote add origin <your-github-repo>" -ForegroundColor Gray
Write-Host "     git add . && git commit -m 'Initial commit'" -ForegroundColor Gray
Write-Host "     git push -u origin main" -ForegroundColor Gray
Write-Host ""
Write-Host "  3. Set GitHub Secrets (repo Settings > Secrets > Actions):" -ForegroundColor White
Write-Host "     AZURE_WEBAPP_NAME          = $AppName" -ForegroundColor Gray
Write-Host "     AZURE_WEBAPP_PUBLISH_PROFILE  = (download from Azure Portal)" -ForegroundColor Gray
Write-Host "       Portal: $AppName > Deployment Center > Manage publish profile" -ForegroundColor Gray
Write-Host "     AZURE_STATIC_WEB_APPS_API_TOKEN = (from Portal: $StaticWebAppName > Manage token)" -ForegroundColor Gray
Write-Host "     REACT_APP_API_URL          = $backendUrl/api" -ForegroundColor Gray
Write-Host ""
Write-Host "  4. After GitHub push, Actions will deploy automatically." -ForegroundColor White
Write-Host ""
Write-Host "  Health check: $backendUrl/api/health" -ForegroundColor Yellow
