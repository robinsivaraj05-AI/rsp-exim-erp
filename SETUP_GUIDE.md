# RSP EXIM ERP — Setup & Getting Started Guide

## Phase 1 Complete: Core Architecture, Authentication, User Management

---

## Prerequisites

Before starting, ensure the following are installed on your computer:

1. **Node.js** (v18 or higher) — https://nodejs.org
2. **MySQL** (v8.0 or higher) — https://dev.mysql.com/downloads/
3. A terminal / command prompt

---

## Step 1: Configure the Database

1. Open MySQL Workbench or the MySQL command line.
2. Make sure MySQL is running on your computer.
3. Note down your MySQL root password (or the password you set during installation).

---

## Step 2: Configure the Backend

1. Open the file: `backend/.env`
2. Update the `DB_PASSWORD` field with your MySQL password:
   ```
   DB_PASSWORD=your_actual_mysql_password
   ```
3. (Optional) Change the `JWT_SECRET` to a strong random string.

---

## Step 3: Run the Database Migration

This creates the database, all tables, and inserts the initial data.

Open a terminal in the `RSP-EXIM ERP` folder and run:

```bash
cd backend
npm run migrate
```

You should see:
```
✅ Connected to MySQL server
✅ Schema created
✅ Seed data inserted
✅ Admin password set

🎉 Database setup complete!
   Admin login: admin / Admin@1234
```

---

## Step 4: Start the Backend Server

In a terminal:
```bash
cd backend
npm run dev
```

The API server will start at: http://localhost:5000
- Health check: http://localhost:5000/api/health

---

## Step 5: Start the Frontend

Open a **second terminal**:
```bash
cd frontend
npm start
```

The app will open at: http://localhost:3000

---

## Step 6: First Login

1. Go to http://localhost:3000
2. Login with:
   - **Username:** `admin`
   - **Password:** `Admin@1234`
3. You will be prompted to change your password on first login.

---

## Default System Users & Roles

| Role | Description |
|------|-------------|
| Super Administrator | Full access to all modules |
| Managing Director | Full view + approve |
| Finance Manager | Finance module access |
| HR Manager | HR module access |
| Sales Manager | Sales & CRM access |
| Purchase Manager | Purchase module access |
| Logistics Manager | Logistics module access |
| Warehouse Manager | Inventory module access |
| Viewer / Auditor | Read-only access |

---

## Project Structure

```
RSP-EXIM ERP/
├── backend/
│   ├── src/
│   │   ├── config/        — Database connection
│   │   ├── controllers/   — Business logic
│   │   ├── middleware/    — Auth & error handling
│   │   ├── migrations/    — Database schema & seed data
│   │   ├── routes/        — API endpoints
│   │   └── utils/         — Helpers & audit logger
│   ├── .env               — Environment variables
│   └── server.js          — Entry point
│
├── frontend/
│   ├── src/
│   │   ├── api/           — API client functions
│   │   ├── components/    — Reusable UI components
│   │   ├── contexts/      — React context (Auth)
│   │   ├── pages/         — Page components
│   │   └── App.js         — Router
│   └── .env               — Frontend environment
│
└── SETUP_GUIDE.md
```

---

## API Endpoints (Phase 1)

### Authentication
- `POST /api/auth/login` — Login
- `POST /api/auth/logout` — Logout
- `POST /api/auth/refresh-token` — Refresh JWT
- `POST /api/auth/change-password` — Change password
- `GET  /api/auth/profile` — Get current user profile

### Users
- `GET    /api/users` — List users (paginated, searchable)
- `GET    /api/users/:id` — Get user by ID
- `POST   /api/users` — Create user
- `PUT    /api/users/:id` — Update user
- `POST   /api/users/:id/reset-password` — Reset password
- `PATCH  /api/users/:id/toggle-status` — Activate/deactivate

### Roles & Permissions
- `GET  /api/roles` — List roles
- `POST /api/roles` — Create role
- `PUT  /api/roles/:id` — Update role
- `GET  /api/roles/:id/permissions` — Get permissions
- `PUT  /api/roles/:id/permissions` — Update permissions

### Master Data
- `GET/PUT /api/master/company` — Company settings
- `GET/POST /api/master/departments` — Departments
- `GET     /api/master/currencies` — Currencies
- `GET/POST /api/master/uom` — Units of measure
- `GET     /api/master/countries` — Countries
- `GET     /api/master/audit-logs` — Audit trail
- `GET     /api/master/notifications` — User notifications

---

## Development Phases

| Phase | Module | Status |
|-------|--------|--------|
| 1 | Core Architecture, Auth, Users, Master Data | ✅ Complete |
| 2 | Finance & Accounting (COA, GL, AP, AR) | 🔜 Next |
| 3 | Purchase & Supplier Management | 🔜 Planned |
| 4 | Inventory & Warehouse | 🔜 Planned |
| 5 | Sales, CRM & Invoicing | 🔜 Planned |
| 6 | Logistics & Shipment | 🔜 Planned |
| 7 | Production & Costing | 🔜 Planned |
| 8 | HR & Payroll | 🔜 Planned |
| 9 | Seller & Distributor Management | 🔜 Planned |
| 10 | Management Dashboard & Analytics | 🔜 Planned |
| 11 | Integration Testing & Deployment | 🔜 Planned |

---

## Security Notes

- Passwords are hashed using bcrypt (10 rounds)
- JWT tokens expire after 8 hours; refresh tokens after 7 days
- Failed login attempts trigger account lockout (5 attempts = 15 min lockout)
- All actions are recorded in the audit log
- Role-based access control enforced on every API endpoint

---

## Support

For issues or questions about this ERP system, refer to the in-app documentation or contact your system administrator.
