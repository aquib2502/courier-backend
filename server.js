import express from 'express';
import compression from 'compression';
import cors from 'cors';
import dotenv from 'dotenv';
import connectDb from './db_config/dbConfig.js';
import userRoutes from './routes/userRoutes.js';
import orderRoutes from './routes/orderRoutes.js'; // Import the order routes
import manifestRoutes from './routes/manifestRoutes.js'; // Import the manifest routes
import adminRoutes from './routes/adminRoutes.js'; // Import the admin routes
import path from 'path'
import { fileURLToPath } from 'url';
import roleRoutes from './routes/roleRoutes.js'
import rateRoutes from './routes/rateRoutes.js'
import { initializeSocket } from './utils/socket.js';
import http, { Server } from 'http';
import notificationRoutes from './routes/notificationRoutes.js';
import cookieParser from 'cookie-parser';
import adminAuth from './middlewares/adminAuth.js';
import walletRoutes from './routes/walletRoutes.js'
import trackingRoutes from './routes/trackingRoutes.js';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
import cron from 'node-cron';
import { cleanupOldLabels } from './utils/cleanupLabels.js';
// import bookingRoutes from './src/api/v1/routes/bookingRoutes.js'
import blogRoutes from './routes/blogs.routes.js';
dotenv.config();

connectDb();

// Create HTTP server


const app = express();

const server = http.createServer(app); // ✅ CORRECT

// Initialize Socket.IO with the actual server instance
initializeSocket(server); // ✅ Pass the instance, not the class

const allowedOrigins = [
  'http://localhost:3000',
  'http://localhost:3001',
  'https://thetraceexpress.com',
  'https://www.thetraceexpress.com',
  'https://admin.thetraceexpress.com',
  'https://www.tracking.thetraceexpress.com',
  'https://tracking.thetraceexpress.com',
  'https://4563h03s-3000.inc1.devtunnels.ms'
];

app.use(cors({
  origin: function (origin, callback) {
    // allow requests with no origin (like mobile apps or curl)
    if (!origin) return callback(null, true);
    if (allowedOrigins.indexOf(origin) === -1) {
      const msg = 'The CORS policy for this site does not allow access from the specified Origin.';
      return callback(new Error(msg), false);
    }
    return callback(null, true);
  },
  credentials: true, // allow cookies to be sent
}));

app.use(compression());
app.use(cookieParser());
app.use(express.json());

app.get('/', (req, res) => {
  res.send('Api is running...');
});

import domesticAdminRoutes from './modules/domestic/routes/domesticAdminRoutes.js';

app.use('/api/domestic-admin', adminAuth, domesticAdminRoutes);

app.use('/api/user', userRoutes )
app.use("/uploads", express.static(path.join(__dirname, "uploads")));
app.use("/uploads", express.static(path.join(__dirname, "uploads/blogs")));

// Use the order routes
app.use('/api/orders', orderRoutes);

app.use('/api/manifests', manifestRoutes); // Use the manifest routes

app.use('/api/admin', adminRoutes)

app.use('/api/roles',roleRoutes )

app.use('/api/rates',rateRoutes )

app.use('/api/wallet', walletRoutes)

app.use('/api/tracking', trackingRoutes )

// API Routes
app.use("/api/notifications", notificationRoutes);

app.use("/api/blogs", blogRoutes)


import domesticRoutes from './modules/domestic/routes/domesticRoutes.js';
app.use('/api/domestic', domesticRoutes);



console.log("🧾 Serving labels from:", path.join(process.cwd(), "uploads/labels"));


app.use(
  "/label",
  express.static(path.join(__dirname, "uploads/labels"))
);


// Express example — /api/admin/proxy-pdf?url=<encoded_url>
app.get('/api/admin/proxy-pdf', async (req, res) => {
  const { url } = req.query;
  try {
    const response = await axios.get(url, { responseType: 'arraybuffer' });
    res.set('Content-Type', 'application/pdf');
    res.set('Access-Control-Allow-Origin', '*');
    res.send(response.data);
  } catch (err) {
    res.status(500).send('Failed to fetch PDF');
  }
});


// Run every day at midnight
cron.schedule("0 0 * * *", () => {
  console.log("🕛 Running daily label cleanup...");
  cleanupOldLabels();
});

// Global Error Handling Middleware
app.use((err, req, res, next) => {
  console.error("Unhandled API Error:", err);
  const statusCode = err.statusCode || (res.statusCode >= 400 ? res.statusCode : 400);
  res.status(statusCode).json({
    message: err.message || "An unexpected error occurred. Please try again."
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => console.log(`Server is running on port ${PORT}`));