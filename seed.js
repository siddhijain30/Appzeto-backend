require('dotenv').config();
const mongoose = require('mongoose');
const Room = require('./src/models/Room');

async function seed() {
  await mongoose.connect(process.env.MONGO_URI);
  await Room.deleteMany({});
  await Room.insertMany([
    { name: 'Alpha', capacity: 4 },
    { name: 'Beta',  capacity: 8 },
    { name: 'Gamma', capacity: 15 }
  ]);
  console.log('Rooms seeded');
  process.exit(0);
}

seed();