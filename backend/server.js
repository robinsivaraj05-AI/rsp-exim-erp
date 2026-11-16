const app = require('./src/app');
const { testConnection, pool } = require('./src/config/database');
const path = require('path');
const fs = require('fs');

// ── Environment validation ────────────────────────────────────────────────────
// Fail fast in production if any required env var is missing
if (process.env.NODE_ENV === 'production') {
  const REQUIRED = ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME', 'JWT_SECRET', 'JWT_REFRESH_SECRET', 'FRONTEND_URL'];
  const missing = REQUIRED.filter(k => !process.env[k]);
  if (missing.length > 0) {
    console.error(`\n❌ Missing required environment variables: ${missing.join(', ')}`);
    console.error('   Set these in Azure App Service > Configuration > Application Settings.\n');
    process.exit(1);
  }
}

const PORT = process.env.PORT || 5000;

// Ensure uploads directory exists
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

let server;

(async () => {
  await testConnection();
  server = app.listen(PORT, () => {
    console.log(`\n🚀 RSP EXIM ERP Backend running on port ${PORT}`);
    console.log(`   Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`   API URL: http://localhost:${PORT}/api`);
    console.log(`   Health: http://localhost:${PORT}/api/health\n`);
  });
})();

// ── Graceful shutdown ─────────────────────────────────────────────────────────
const shutdown = async (signal) => {
  console.log(`\n${signal} received — shutting down gracefully...`);
  if (server) {
    server.close(async () => {
      console.log('HTTP server closed');
      try { await pool.end(); console.log('Database pool closed'); } catch {}
      process.exit(0);
    });
    // Force exit after 10s if connections hang
    setTimeout(() => { console.error('Forced shutdown after timeout'); process.exit(1); }, 10000);
  } else {
    process.exit(0);
  }
};

process.on('SIGTERM', () => shutdown('SIGTERM'));  // Azure sends SIGTERM on stop/restart
process.on('SIGINT',  () => shutdown('SIGINT'));   // Ctrl+C in dev

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Promise Rejection:', reason);
  process.exit(1);
});
