import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';

import authRoutes from './routes/auth.js';
import flightRoutes from './routes/flights.js';
import passengerRoutes from './routes/passengers.js';
import bookingRoutes from './routes/bookings.js';
import refundRoutes from './routes/refunds.js';
import staffRoutes from './routes/staff.js';
import crewRoutes from './routes/crew.js';
import adminRoutes from './routes/admin.js';
import reportRoutes from './routes/reports.js';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT || 5000);

app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'ARMS API' });
});

app.use('/api/auth', authRoutes);
app.use('/api', flightRoutes);
app.use('/api/passengers', passengerRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api', refundRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/crew', crewRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/reports', reportRoutes);

app.listen(PORT, () => {
  console.log(`ARMS API listening on http://localhost:${PORT}`);
});
