require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./src/models/User');
const Room = require('./src/models/Room');
const Booking = require('./src/models/Booking');
const CreditLedger = require('./src/models/CreditLedger');
const IdempotencyKey = require('./src/models/IdempotencyKey');
const AuditLog = require('./src/models/AuditLog');

const BASE_URL = 'http://localhost:3000';

async function setupDatabase() {
  console.log('Connecting to database to clean/seed...');
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(process.env.MONGO_URI);
  }
  
  // Clear collections
  await User.deleteMany({});
  await Room.deleteMany({});
  await Booking.deleteMany({});
  await CreditLedger.deleteMany({});
  await IdempotencyKey.deleteMany({});
  await AuditLog.deleteMany({});
  
  // Seed rooms
  const rooms = await Room.insertMany([
    { name: 'Alpha', capacity: 4 },
    { name: 'Beta',  capacity: 8 },
    { name: 'Gamma', capacity: 15 }
  ]);
  
  console.log('Database cleaned and seeded.');
  return rooms;
}

async function runTests() {
  const rooms = await setupDatabase();
  const alphaRoomId = rooms.find(r => r.name === 'Alpha')._id.toString();
  const betaRoomId = rooms.find(r => r.name === 'Beta')._id.toString();
  const gammaRoomId = rooms.find(r => r.name === 'Gamma')._id.toString();

  // Start the server
  console.log('Starting server...');
  require('./server');
  
  // Wait 3 seconds for Express to start and mongoose to connect
  await new Promise(resolve => setTimeout(resolve, 3000));

  let userToken = '';
  let adminToken = '';
  let bookingId = '';
  let waitlistId = '';
  let seriesId = '';
  
  // Test case runner helper
  async function request(path, options = {}) {
    const url = `${BASE_URL}${path}`;
    const response = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options.headers
      }
    });
    const status = response.status;
    let body;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    return { status, body };
  }

  console.log('\n--- STARTING 20 INTEGRATION TESTS ---\n');

  // 1. Register User
  {
    console.log('Test 1: Register User...');
    const { status, body } = await request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: 'john_doe',
        email: 'john@example.com',
        password: 'password123',
        role: 'user'
      })
    });
    console.log(`Status: ${status}`, body);
    if (status !== 201) throw new Error('Test 1 failed');
  }

  // 2. Register Admin
  {
    console.log('Test 2: Register Admin...');
    const { status, body } = await request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: 'admin_user',
        email: 'admin@example.com',
        password: 'admin123',
        role: 'admin'
      })
    });
    console.log(`Status: ${status}`, body);
    if (status !== 201) throw new Error('Test 2 failed');
  }

  // 3. Login User
  {
    console.log('Test 3: Login User...');
    const { status, body } = await request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'john@example.com',
        password: 'password123'
      })
    });
    console.log(`Status: ${status}`, body);
    if (status !== 200 || !body.token) throw new Error('Test 3 failed');
    userToken = body.token;
  }

  // Login Admin to get Admin Token
  {
    console.log('Login Admin...');
    const { status, body } = await request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'admin@example.com',
        password: 'admin123'
      })
    });
    console.log(`Status: ${status}`);
    if (status !== 200 || !body.token) throw new Error('Admin login failed');
    adminToken = body.token;
  }

  // 4. Create Simple Booking
  {
    console.log('Test 4: Create Simple Booking (Alpha room)...');
    const { status, body } = await request('/api/bookings', {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        roomId: alphaRoomId,
        date: '2026-06-20',
        startTime: '10:00',
        endTime: '11:00',
        attendees: 3,
        purpose: 'Team standup'
      })
    });
    console.log(`Status: ${status}`, body);
    if (status !== 201 || !body._id) throw new Error('Test 4 failed');
    bookingId = body._id;
  }

  // 5. Create Booking — Overlap Conflict Test
  {
    console.log('Test 5: Create Booking — Overlap Conflict Test (Expected 409)...');
    const { status, body } = await request('/api/bookings', {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        roomId: alphaRoomId,
        date: '2026-06-20',
        startTime: '10:30',
        endTime: '11:30',
        attendees: 2,
        purpose: 'Overlap test'
      })
    });
    console.log(`Status: ${status}`, body);
    if (status !== 409) throw new Error('Test 5 failed');
  }

  // 6. Create Booking — Join Waitlist
  {
    console.log('Test 6: Create Booking — Join Waitlist (Expected 201 waitlisted)...');
    const { status, body } = await request('/api/bookings', {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        roomId: alphaRoomId,
        date: '2026-06-20',
        startTime: '10:00',
        endTime: '11:00',
        attendees: 2,
        purpose: 'Waiting for slot',
        joinWaitlist: true
      })
    });
    console.log(`Status: ${status}`, body);
    if (status !== 201 || body.status !== 'waitlisted') throw new Error('Test 6 failed');
    waitlistId = body._id;
  }

  // 7. Create Recurring Weekly Booking
  {
    console.log('Test 7: Create Recurring Weekly Booking (Beta room)...');
    const { status, body } = await request('/api/bookings', {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        roomId: betaRoomId,
        date: '2026-06-20',
        startTime: '14:00',
        endTime: '15:00',
        attendees: 5,
        purpose: 'Weekly sync',
        recurrence: {
          type: 'weekly',
          count: 3
        }
      })
    });
    console.log(`Status: ${status}`, `Bookings count: ${Array.isArray(body) ? body.length : 1}`);
    if (status !== 201 || !Array.isArray(body) || body.length !== 3) throw new Error('Test 7 failed');
    seriesId = body[0].seriesId;
  }

  // 8. Create Booking — With Idempotency Key
  {
    console.log('Test 8: Create Booking — With Idempotency Key...');
    const headers = {
      Authorization: `Bearer ${userToken}`,
      'Idempotency-Key': 'unique-key-abc-123'
    };
    const payload = {
      roomId: gammaRoomId,
      date: '2026-06-21',
      startTime: '09:00',
      endTime: '10:00',
      attendees: 10,
      purpose: 'Idempotency test'
    };

    console.log('Sending first time (should create)...');
    const res1 = await request('/api/bookings', { method: 'POST', headers, body: JSON.stringify(payload) });
    console.log(`Res 1 status: ${res1.status}`, res1.body);
    if (res1.status !== 201) throw new Error('Test 8.1 failed');

    console.log('Sending second time (should return cached response)...');
    const res2 = await request('/api/bookings', { method: 'POST', headers, body: JSON.stringify(payload) });
    console.log(`Res 2 status: ${res2.status}`, res2.body);
    if (res2.status !== 201 || res2.body._id !== res1.body._id) throw new Error('Test 8.2 failed');

    console.log('Sending third time with different body (should conflict 409)...');
    const res3 = await request('/api/bookings', {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...payload, purpose: 'Different body' })
    });
    console.log(`Res 3 status: ${res3.status}`, res3.body);
    if (res3.status !== 409) throw new Error('Test 8.3 failed');
  }

  // 9. List Bookings (with filters + pagination)
  {
    console.log('Test 9: List Bookings (with filter/pagination)...');
    const { status, body } = await request(`/api/bookings?date=2026-06-20&page=1&limit=5`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${userToken}` }
    });
    console.log(`Status: ${status}`, `Total bookings found: ${body.totalCount}`);
    if (status !== 200 || body.totalCount === undefined) throw new Error('Test 9 failed');
  }

  // 10. Cancel a Booking (Promotes Waitlisted)
  {
    console.log(`Test 10: Cancel Booking #${bookingId} (Waitlist should promote)...`);
    const { status, body } = await request(`/api/bookings/${bookingId}/cancel`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${userToken}` }
    });
    console.log(`Status: ${status}`, body);
    if (status !== 200) throw new Error('Test 10 failed');

    // Verify waitlisted booking was promoted
    const promoted = await Booking.findById(waitlistId);
    console.log('Promoted booking status:', promoted.status);
    if (promoted.status !== 'confirmed') throw new Error('Waitlist was not promoted correctly');
  }

  // 11. Cancel Recurring Series
  {
    console.log(`Test 11: Cancel Recurring Series #${seriesId} from 2026-06-27...`);
    const { status, body } = await request(`/api/bookings/series/${seriesId}/cancel?from=2026-06-27`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${userToken}` }
    });
    console.log(`Status: ${status}`, body);
    if (status !== 200) throw new Error('Test 11 failed');
  }

  // 12. Get Room Availability
  {
    console.log('Test 12: Get Room Availability for 2026-06-20...');
    const { status, body } = await request(`/api/rooms/availability?date=2026-06-20`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${userToken}` }
    });
    console.log(`Status: ${status}`, JSON.stringify(body, null, 2));
    if (status !== 200) throw new Error('Test 12 failed');
  }

  // 13. Get My Credit Ledger
  {
    console.log('Test 13: Get My Credit Ledger for week containing 2026-06-20...');
    const { status, body } = await request(`/api/users/me/credits?week=2026-06-20`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${userToken}` }
    });
    console.log(`Status: ${status}`, JSON.stringify(body, null, 2));
    if (status !== 200 || body.startingBalance !== 600) throw new Error('Test 13 failed');
  }

  // 14. Exceed Room Capacity
  {
    console.log('Test 14: Exceed Room Capacity (Expected 400)...');
    const { status, body } = await request('/api/bookings', {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        roomId: alphaRoomId,
        date: '2026-06-22',
        startTime: '10:00',
        endTime: '11:00',
        attendees: 10,
        purpose: 'Too many people'
      })
    });
    console.log(`Status: ${status}`, body);
    if (status !== 400) throw new Error('Test 14 failed');
  }

  // 15. Outside Working Hours
  {
    console.log('Test 15: Outside Working Hours (Expected 400)...');
    const { status, body } = await request('/api/bookings', {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        roomId: betaRoomId,
        date: '2026-06-22',
        startTime: '08:00',
        endTime: '09:00',
        attendees: 3,
        purpose: 'Early bird'
      })
    });
    console.log(`Status: ${status}`, body);
    if (status !== 400) throw new Error('Test 15 failed');
  }

  // 16. Booking Too Short (under 30 min)
  {
    console.log('Test 16: Booking Too Short (Expected 400)...');
    const { status, body } = await request('/api/bookings', {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        roomId: betaRoomId,
        date: '2026-06-22',
        startTime: '10:00',
        endTime: '10:20',
        attendees: 3,
        purpose: 'Quick chat'
      })
    });
    console.log(`Status: ${status}`, body);
    if (status !== 400) throw new Error('Test 16 failed');
  }

  // 17. Booking Too Long (over 3 hours)
  {
    console.log('Test 17: Booking Too Long (Expected 400)...');
    const { status, body } = await request('/api/bookings', {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        roomId: betaRoomId,
        date: '2026-06-22',
        startTime: '10:00',
        endTime: '14:00',
        attendees: 3,
        purpose: 'All day'
      })
    });
    console.log(`Status: ${status}`, body);
    if (status !== 400) throw new Error('Test 17 failed');
  }

  // 18. Past Date
  {
    console.log('Test 18: Past Date (Expected 400)...');
    const { status, body } = await request('/api/bookings', {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        roomId: betaRoomId,
        date: '2024-01-01',
        startTime: '10:00',
        endTime: '11:00',
        attendees: 3,
        purpose: 'Time travel'
      })
    });
    console.log(`Status: ${status}`, body);
    if (status !== 400) throw new Error('Test 18 failed');
  }

  // 19. More than 30 Days in Advance
  {
    console.log('Test 19: More than 30 Days in Advance (Expected 400)...');
    const { status, body } = await request('/api/bookings', {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        roomId: betaRoomId,
        date: '2026-09-01',
        startTime: '10:00',
        endTime: '11:00',
        attendees: 3,
        purpose: 'Far future'
      })
    });
    console.log(`Status: ${status}`, body);
    if (status !== 400) throw new Error('Test 19 failed');
  }

  // 20. DELETE anywhere (should always fail)
  {
    console.log('Test 20: DELETE anywhere (Expected 405)...');
    const { status, body } = await request(`/api/bookings/${bookingId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${userToken}` }
    });
    console.log(`Status: ${status}`, body);
    if (status !== 405) throw new Error('Test 20 failed');
  }

  console.log('\n✅ ALL 20 TESTS PASSED SUCCESSFULLY! ✅\n');
  process.exit(0);
}

runTests().catch(err => {
  console.error('❌ Test execution failed:', err);
  process.exit(1);
});
