const express = require('express');
const mongoose = require('mongoose');
require('dotenv').config();
const errorHandler = require('./src/middleware/errorHandler');
const authRoutes = require('./src/routes/auth');
const bookingRoutes = require('./src/routes/bookings');
const roomRoutes = require('./src/routes/rooms');
const userRoutes = require('./src/routes/users');

const app = express();
const port = process.env.PORT || 3000;

// Connect to MongoDB Atlas
mongoose
  .connect(process.env.MONGO_URI, {
    serverSelectionTimeoutMS: 10000, // fail fast if Atlas unreachable
    connectTimeoutMS: 10000
  })
  .then(() => {
    console.log('Connected to MongoDB Atlas successfully!');
  })
  .catch((err) => {
    console.error('MongoDB connection error:', err.message);
    process.exit(1);
  });

app.use(express.json());

// Global block for all DELETE requests
app.use((req, res, next) => {
  if (req.method === 'DELETE') {
    return res.status(405).json({ error: 'DELETE is not allowed' });
  }
  next();
});

app.get('/health', (req, res) => {
  return res.status(200).json({ message: 'ok' });
});

app.use('/api/auth', authRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/rooms', roomRoutes);
app.use('/api/users', userRoutes);

app.use(errorHandler);

app.listen(port, () => {
  console.log(`Server is running on http://localhost:${port}`);
});
