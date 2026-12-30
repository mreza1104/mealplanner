const express = require('express');
const cors    = require('cors');
const path    = require('path');
const fs      = require('fs');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;

const corsOptions = {
    origin: true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
};

app.use(cors(corsOptions));
app.use((req, res, next) => {
    if (req.method === 'OPTIONS') {
        return res.sendStatus(204);
    }
    next();
});

app.use(express.json({ limit: '10mb' }));

// Routes
app.use('/api/auth',            require('./routes/auth'));
app.use('/api/family-members',  require('./routes/family'));
app.use('/api/budgets',         require('./routes/budget'));
app.use('/api/inventory',       require('./routes/inventory'));
app.use('/api/equipment',       require('./routes/equipment'));
app.use('/api/preferences',     require('./routes/preferences'));
app.use('/api/ingredients',     require('./routes/ingredients'));
app.use('/api/recipes',         require('./routes/recipes'));
app.use('/api/recommendations', require('./routes/recommendations'));
app.use('/api/dashboard',       require('./routes/dashboard'));
app.use('/api/admin',           require('./routes/admin'));
app.use('/api/dataset',         require('./routes/dataset'));   // Dataset Management
app.use('/api/nutrition',       require('./routes/nutrition'));  // Nutrition Tracker
app.use('/api/analytics',       require('./routes/analytics')); // Analytics & Reporting

// Ensure tmp_uploads dir exists
const tmpDir = path.join(__dirname, 'tmp_uploads');
if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });

// Health check
app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Global error handler
app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(500).json({ success: false, message: 'Internal server error', error: err.message });
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`✅ Server running on http://0.0.0.0:${PORT}`);
});