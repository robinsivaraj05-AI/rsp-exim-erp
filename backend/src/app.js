const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
require('dotenv').config();

const errorHandler = require('./middleware/errorHandler');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const roleRoutes = require('./routes/roleRoutes');
const masterRoutes = require('./routes/masterRoutes');
const financeRoutes = require('./routes/financeRoutes');
const purchaseRoutes = require('./routes/purchaseRoutes');
const inventoryRoutes = require('./routes/inventoryRoutes');
const salesRoutes = require('./routes/salesRoutes');
const logisticsRoutes = require('./routes/logisticsRoutes');
const productionRoutes = require('./routes/productionRoutes');
const hrRoutes = require('./routes/hrRoutes');
const sellerRoutes = require('./routes/sellerRoutes');
const managementRoutes = require('./routes/managementRoutes');
const orgChartRoutes   = require('./routes/orgChartRoutes');
const projectRoutes    = require('./routes/projectRoutes');
const searchRoutes     = require('./routes/searchRoutes');
const assetRoutes      = require('./routes/assetRoutes');
const dynamicsRoutes   = require('./routes/dynamicsRoutes');

const app = express();

// Trust Azure's load balancer / reverse proxy (required for real client IP in rate limiting)
app.set('trust proxy', 1);

// Security headers (strengthened for production)
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: process.env.NODE_ENV === 'production' ? {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'blob:'],
      connectSrc: ["'self'"],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      upgradeInsecureRequests: [],
    },
  } : false,
  hsts: process.env.NODE_ENV === 'production' ? { maxAge: 31536000, includeSubDomains: true } : false,
}));

// CORS
const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:3001')
  .split(',').map(s => s.trim());
app.use(cors({
  origin: (origin, callback) => {
    // Allow no-origin requests (Postman, mobile)
    if (!origin) return callback(null, true);
    // In development, also allow any ngrok tunnel URL
    if (process.env.NODE_ENV === 'development' &&
        (origin.includes('.ngrok') || origin.includes('.ngrok-free.app'))) {
      return callback(null, true);
    }
    if (allowedOrigins.some(o => origin === o || origin.startsWith(o))) {
      return callback(null, true);
    }
    callback(new Error('Not allowed by CORS'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests. Please wait and try again.' },
});
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many login attempts. Please try again in 15 minutes.' },
});
app.use('/api/', limiter);
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/microsoft', authLimiter);

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Static files for uploads
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/roles', roleRoutes);
app.use('/api/master', masterRoutes);
app.use('/api/finance', financeRoutes);
app.use('/api/purchase', purchaseRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/sales', salesRoutes);
app.use('/api/logistics', logisticsRoutes);
app.use('/api/production', productionRoutes);
app.use('/api/hr', hrRoutes);
app.use('/api/sellers', sellerRoutes);
app.use('/api/management', managementRoutes);
app.use('/api/org-chart',  orgChartRoutes);
app.use('/api/projects',   projectRoutes);
app.use('/api/search',     searchRoutes);
app.use('/api/assets',     assetRoutes);
app.use('/api/dynamics',   dynamicsRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ success: true, message: 'RSP EXIM ERP API is running', timestamp: new Date().toISOString() });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ success: false, message: `Route ${req.originalUrl} not found` });
});

// Global error handler
app.use(errorHandler);

module.exports = app;
