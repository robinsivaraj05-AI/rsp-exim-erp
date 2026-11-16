# RSP EXIM ERP — Deployment Guide

## Architecture

```
Browser
  └─► Azure Static Web Apps (React frontend)
        └─► Azure App Service B1 Linux (Node.js backend)
              └─► Azure Database for MySQL Flexible Server
```

**All services in region: UAE North (Dubai)**

---

## Prerequisites

| Tool | Purpose | Install |
|------|---------|---------|
| Azure CLI | Provision Azure resources | https://aka.ms/installazurecli |
| Git | Source control + CI/CD trigger | https://git-scm.com |
| GitHub account | Host repo + run Actions | https://github.com |
| Node.js 20 LTS | Local development | https://nodejs.org |
| Docker Desktop *(optional)* | Local full-stack dev | https://www.docker.com |

---

## Step 1 — Set Up GitHub Repository

```powershell
# From project root
git init
git add .
git commit -m "Initial commit"

# Create repo on github.com, then:
git remote add origin https://github.com/YOUR_USERNAME/rsp-exim-erp.git
git branch -M main
git push -u origin main
```

---

## Step 2 — Provision Azure Resources

Log in to Azure CLI and run the provisioning script:

```powershell
az login

# Run with your preferred names (all names must be globally unique in Azure)
.\azure-setup.ps1 `
  -AppName        "rsp-exim-erp-api" `
  -StaticWebAppName "rsp-exim-erp-web" `
  -MySQLServerName  "rsp-exim-mysql" `
  -ResourceGroup  "rsp-exim-erp-rg" `
  -Location       "uaenorth"
```

The script creates:
- Resource group
- MySQL 8 Flexible Server (Standard_B1ms, 20 GB)
- App Service Plan B1 Linux
- Node.js App Service (backend)
- Azure Static Web App (frontend)
- All App Service environment variables (auto-generated JWT secrets)

**Save the output** — it shows your backend URL, frontend URL, and MySQL host.

---

## Step 3 — Run Database Migrations

Migrations must be run once from your **local machine** connecting to Azure MySQL.

> Azure MySQL must allow your local IP. Add a firewall rule:
> ```powershell
> az mysql flexible-server firewall-rule create `
>   --resource-group rsp-exim-erp-rg `
>   --name rsp-exim-mysql `
>   --rule-name MyLocalIP `
>   --start-ip-address YOUR.IP.ADDRESS `
>   --end-ip-address YOUR.IP.ADDRESS
> ```

Create `backend/.env` with Azure values:

```env
PORT=5000
NODE_ENV=production
DB_HOST=rsp-exim-mysql.mysql.database.azure.com
DB_PORT=3306
DB_USER=rspadmin
DB_PASSWORD=YourStrongPassword123!
DB_NAME=rsp_exim_erp
DB_SSL=true
JWT_SECRET=any_value_just_for_migration
JWT_REFRESH_SECRET=any_value_just_for_migration
FRONTEND_URL=https://your-app.azurestaticapps.net
```

Then run migrations:

```powershell
npm run migrate
```

Expected output:
```
✅ Connected to MySQL server
✅ Phase 1: Core schema
✅ Phase 1: Seed data
...
✅ Admin password set

🎉 Database setup complete!
   Admin: admin / Admin@1234
```

**Change the admin password immediately after first login.**

---

## Step 4 — Configure GitHub Secrets

In your GitHub repo: **Settings → Secrets and variables → Actions**

Add these secrets:

| Secret Name | Value | Where to Find |
|-------------|-------|---------------|
| `AZURE_WEBAPP_NAME` | `rsp-exim-erp-api` | The App Service name you chose |
| `AZURE_WEBAPP_PUBLISH_PROFILE` | XML content | Portal: App Service → Deployment Center → Manage publish profile → Download |
| `AZURE_STATIC_WEB_APPS_API_TOKEN` | Token string | Portal: Static Web App → Manage deployment token |
| `REACT_APP_API_URL` | `https://rsp-exim-erp-api.azurewebsites.net/api` | Your App Service URL + `/api` |

---

## Step 5 — Deploy via GitHub Actions

Push any change to `main` to trigger deployment:

```powershell
git add .
git commit -m "Deploy to Azure"
git push
```

**GitHub Actions workflows:**
- Changes in `backend/` → triggers `backend-deploy.yml`
- Changes in `frontend/` → triggers `frontend-deploy.yml`
- Both can be triggered manually from GitHub Actions UI

Monitor deployments at: `https://github.com/YOUR_USERNAME/rsp-exim-erp/actions`

---

## Step 6 — Verify Deployment

```powershell
# Backend health check
curl https://rsp-exim-erp-api.azurewebsites.net/api/health

# Expected response:
# { "success": true, "message": "RSP EXIM ERP API is running", "timestamp": "..." }
```

Then open your frontend URL in a browser and log in with `admin / Admin@1234`.

---

## Local Development with Docker

Run the entire stack locally (requires Docker Desktop):

```powershell
# First time — copy env template
cp backend\.env.example backend\.env
# Edit backend\.env with your desired dev passwords

# Start all services
npm run docker:up

# Or just backend + MySQL (run frontend with npm start separately for hot reload)
docker-compose up mysql backend

# Frontend dev server (separate terminal)
cd frontend && npm start
```

Services:
- Frontend: http://localhost:3000
- Backend API: http://localhost:5000/api
- MySQL: localhost:3306

---

## Environment Variables Reference

### Backend (Azure App Service → Configuration → Application Settings)

| Variable | Required | Description |
|----------|----------|-------------|
| `NODE_ENV` | Yes | `production` |
| `PORT` | Yes | `8080` (Azure sets this automatically) |
| `DB_HOST` | Yes | Azure MySQL FQDN |
| `DB_PORT` | Yes | `3306` |
| `DB_USER` | Yes | MySQL admin username |
| `DB_PASSWORD` | Yes | MySQL admin password |
| `DB_NAME` | Yes | `rsp_exim_erp` |
| `DB_SSL` | Yes | `true` (Azure MySQL requires SSL) |
| `DB_POOL_LIMIT` | No | `10` (keep low for B1 tier) |
| `JWT_SECRET` | Yes | Min 64 random characters |
| `JWT_EXPIRES_IN` | No | `8h` |
| `JWT_REFRESH_SECRET` | Yes | Min 64 random characters (different from JWT_SECRET) |
| `JWT_REFRESH_EXPIRES_IN` | No | `7d` |
| `FRONTEND_URL` | Yes | Azure Static Web App URL (for CORS) |
| `COMPANY_NAME` | No | `RSP EXIM` |
| `COMPANY_EMAIL` | No | `info@rspexim.com` |

### Frontend (GitHub Secret → baked into build)

| Variable | Description |
|----------|-------------|
| `REACT_APP_API_URL` | Full backend API URL: `https://your-app.azurewebsites.net/api` |

---

## Updating JWT Secrets

If you need to rotate JWT secrets (security best practice every 90 days):

```powershell
# Generate new secrets
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"

# Update in Azure
az webapp config appsettings set `
  --resource-group rsp-exim-erp-rg `
  --name rsp-exim-erp-api `
  --settings JWT_SECRET="NEW_SECRET" JWT_REFRESH_SECRET="NEW_REFRESH_SECRET"
```

> All active sessions will be invalidated. Users will need to log in again.

---

## Scaling Up

The app is provisioned on **B1 (Basic)** tier — suitable for up to ~20 concurrent users.

To scale for more users:

```powershell
# Scale up App Service Plan (B2 = 2 cores, 3.5 GB RAM)
az appservice plan update `
  --name rsp-exim-plan `
  --resource-group rsp-exim-erp-rg `
  --sku B2

# Scale up MySQL (increase storage or tier)
az mysql flexible-server update `
  --resource-group rsp-exim-erp-rg `
  --name rsp-exim-mysql `
  --sku-name Standard_D2ds_v4
```

---

## Backups

**MySQL:** Azure MySQL Flexible Server automatically backs up every 24 hours with 7-day retention on the Basic tier.

```powershell
# Manual backup (export to SQL file)
mysqldump -h rsp-exim-mysql.mysql.database.azure.com `
  -u rspadmin -p rsp_exim_erp > backup_$(Get-Date -Format 'yyyyMMdd').sql
```

**Uploads folder:** App Service local disk is ephemeral (lost on restart).
For production file persistence, migrate `uploads/` to **Azure Blob Storage**.

---

## Monitoring

```powershell
# View backend live logs
az webapp log tail --resource-group rsp-exim-erp-rg --name rsp-exim-erp-api

# View deployment logs
az webapp log deployment list --resource-group rsp-exim-erp-rg --name rsp-exim-erp-api
```

---

## Troubleshooting

| Problem | Cause | Fix |
|---------|-------|-----|
| Backend 500 on startup | Missing env var | Check App Service → Configuration → Application Settings |
| Backend 500 database errors | MySQL SSL issue | Ensure `DB_SSL=true` is set |
| Frontend blank / 404 on refresh | SPA routing | Verify `staticwebapp.config.json` is in `frontend/` |
| Login works but API calls fail | CORS | Ensure `FRONTEND_URL` exactly matches your Static Web App URL (no trailing slash) |
| `DB_HOST` connection refused | MySQL firewall | Add App Service outbound IP to MySQL firewall rules |
| Slow first request | Cold start (B1) | Expected — B1 tier has cold starts. Upgrade to B2 to avoid. |
