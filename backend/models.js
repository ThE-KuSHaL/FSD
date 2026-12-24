const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const RESOURCE_TYPES = [
  'Classroom',
  'Laboratory',
  'Seminar Hall',
  'Projector',
  'Computer',
  'Equipment',
  'Auditorium',
];

async function connectDB() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is missing in .env');
  await mongoose.connect(process.env.MONGO_URI);
  console.log('[DB] Connected:', mongoose.connection.name);
}

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, minlength: 6, select: false },
    role: { type: String, enum: ['student', 'faculty', 'admin'], default: 'student' },
    department: { type: String, default: 'General', trim: true },
  },
  { timestamps: true }
);

const resourceSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: RESOURCE_TYPES, required: true },
    location: { type: String, required: true, trim: true },
    capacity: { type: Number, required: true, min: 1 },
    status: { type: String, enum: ['available', 'maintenance', 'unavailable'], default: 'available' },
  },
  { timestamps: true }
);

const bookingSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    resourceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Resource', required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    startTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    endTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    purpose: { type: String, required: true, trim: true },
    status: { type: String, enum: ['pending', 'approved', 'rejected', 'cancelled'], default: 'pending' },
    remarks: { type: String, default: '', trim: true },
  },
  { timestamps: true }
);

const User = mongoose.model('User', userSchema);
const Resource = mongoose.model('Resource', resourceSchema);
const Booking = mongoose.model('Booking', bookingSchema);

async function seedData() {
  const users = [
    ['Admin User', 'admin@sampada.edu', 'Admin@12345', 'admin', 'Administration'],
    ['Dr. Meera Nair', 'faculty@sampada.edu', 'Password@123', 'faculty', 'Computer Science'],
    ['Aarav Sharma', 'student@sampada.edu', 'Password@123', 'student', 'Computer Science'],
  ];
  for (const [name, email, pw, role, department] of users) {
    if (!(await User.findOne({ email }))) {
      await User.create({ name, email, password: await bcrypt.hash(pw, 10), role, department });
    }
  }

  const resources = [
    { name: 'Smart Classroom A-101', type: 'Classroom', location: 'Block A, 1st Floor', capacity: 60 },
    { name: 'Smart Classroom A-102', type: 'Classroom', location: 'Block A, 1st Floor', capacity: 65 },
    { name: 'AI & Systems Lab 302', type: 'Laboratory', location: 'Computing Wing, 3rd Floor', capacity: 40 },
    { name: 'Cloud & Network Lab 304', type: 'Laboratory', location: 'Computing Wing, 3rd Floor', capacity: 45 },
    { name: 'Ramanujan Seminar Hall', type: 'Seminar Hall', location: 'Central Block, 2nd Floor', capacity: 150 },
    { name: 'Epson 4K Projector #1', type: 'Projector', location: 'AV Center, Block B', capacity: 1 },
    { name: 'Epson 4K Projector #2', type: 'Projector', location: 'AV Center, Block B', capacity: 1 },
    { name: 'Main Auditorium', type: 'Auditorium', location: 'Activity Center', capacity: 400, status: 'maintenance' },
  ];
  for (const r of resources) {
    if (!(await Resource.findOne({ name: r.name }))) await Resource.create(r);
  }

  if ((await Booking.countDocuments()) === 0) {
    const faculty = await User.findOne({ email: 'faculty@sampada.edu' });
    const lab = await Resource.findOne({ name: 'AI & Systems Lab 302' });
    const hall = await Resource.findOne({ name: 'Ramanujan Seminar Hall' });
    const room = await Resource.findOne({ name: 'Smart Classroom A-101' });
    const d = (n) => {
      const x = new Date();
      x.setDate(x.getDate() + n);
      return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    };
    await Booking.insertMany([
      { userId: faculty._id, resourceId: lab._id, date: d(2), startTime: '09:00', endTime: '11:00', purpose: 'ML Lab Workshop', status: 'approved' },
      { userId: faculty._id, resourceId: lab._id, date: d(2), startTime: '11:00', endTime: '13:00', purpose: 'Algorithms Tutorial', status: 'pending' },
      { userId: faculty._id, resourceId: hall._id, date: d(4), startTime: '14:00', endTime: '16:00', purpose: 'Cloud Guest Lecture', status: 'approved' },
      { userId: faculty._id, resourceId: room._id, date: d(3), startTime: '10:00', endTime: '12:00', purpose: 'Capstone Review', status: 'pending' },
    ]);
  }
  console.log('[SEED] Ready! admin@sampada.edu / Admin@12345 | faculty@sampada.edu / Password@123 | student@sampada.edu / Password@123');
}

module.exports = { connectDB, User, Resource, Booking, RESOURCE_TYPES, seedData };
