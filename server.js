// server.js - Storix Backend (React-ready version)
const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const session = require('express-session');
const MongoStore = require('connect-mongo');
const multer = require('multer');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const app = express();

// ===== CONFIGURATION =====
const MONGO_URI = process.env.MONGO_URI; 
const PORT = process.env.PORT || 5000;
const SESSION_SECRET = process.env.SESSION_SECRET;
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN;

const OPAY_INFO = {
  account: process.env.OPAY_ACCOUNT_NUMBER,
  bank: process.env.OPAY_BANK_NAME,
  name: process.env.OPAY_ACCOUNT_NAME,
};

// ===== MIDDLEWARE =====
app.use(cors({
  origin: FRONTEND_ORIGIN,
  credentials: true,
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(path.join(__dirname, 'public/uploads')));

app.use(session({
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  store: MongoStore.create({ mongoUrl: MONGO_URI }),
  cookie: { maxAge: 1000 * 60 * 60 * 24 } // 1 day
}));

// ===== FILE UPLOAD CONFIG =====
const upload = multer({ dest: path.join(__dirname, '/public/uploads/') });

// ===== MODELS =====
const User = require('./models/User');
const Story = require('./models/Story');
const Episode = require('./models/Episode');
const Visit = require('./models/Visit');
const Ad = require('./models/Ad');
const Payment = require('./models/Payment');

// ===== UTILITIES =====
const asyncHandler = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

async function incrementVisit(type='page', ref=null) {
  let visit = await Visit.findOne({ type, ref });
  if (!visit) visit = new Visit({ type, ref, count: 0 });
  visit.count += 1;
  await visit.save();
}

// ===== AUTH ROUTES =====

// Register
app.post('/api/auth/register', asyncHandler(async (req, res) => {
  const { name, email, password } = req.body;
  const exists = await User.findOne({ email });
  if (exists) return res.status(400).json({ error: 'User already exists' });

  const hash = await bcrypt.hash(password, 10);
  const user = new User({ name, email, password: hash });
  await user.save();

  req.session.user = { id: user._id, email: user.email, premium: user.premium, role: user.role };
  res.json({ message: 'Registration successful', user });
}));

// Login
app.post('/api/auth/login', asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  // Owner login (from .env)
  if ((email === process.env.OWNER_EMAIL || email === 'storix') && password === process.env.OWNER_PASSWORD) {
    let owner = await User.findOne({ email: process.env.OWNER_EMAIL });
    if (!owner) {
      const hash = await bcrypt.hash(password, 10);
      owner = new User({
        name: 'StorixOwner',
        email: process.env.OWNER_EMAIL,
        password: hash,
        premium: true,
        role: 'owner'
      });
      await owner.save();
    }
    req.session.user = { id: owner._id, email: owner.email, role: owner.role, premium: true };
    return res.json({ message: 'Owner login successful', user: req.session.user });
  }

  const user = await User.findOne({ email });
  if (!user) return res.status(404).json({ error: 'User not found' });

  const match = await bcrypt.compare(password, user.password);
  if (!match) return res.status(401).json({ error: 'Invalid password' });

  req.session.user = { id: user._id, email: user.email, role: user.role, premium: user.premium };
  res.json({ message: 'Login successful', user: req.session.user });
}));

// Logout
app.post('/api/auth/logout', (req, res) => {
  req.session.destroy(() => res.json({ message: 'Logged out' }));
});

// Current user
app.get('/api/auth/me', (req, res) => {
  res.json({ user: req.session.user || null });
});

// ===== STORIES =====
app.get('/api/stories', asyncHandler(async (req, res) => {
  await incrementVisit('page', 'stories');
  const stories = await Story.find().sort({ createdAt: -1 });
  res.json(stories);
}));

app.post('/api/stories', upload.single('cover'), asyncHandler(async (req, res) => {
  if (!req.session.user || req.session.user.role !== 'owner') return res.status(403).json({ error: 'Forbidden' });
  const { title, description } = req.body;
  const cover = req.file ? `/uploads/${req.file.filename}` : null;
  const story = new Story({ title, description, cover });
  await story.save();
  res.json(story);
}));

// ===== EPISODES =====
app.get('/api/stories/:id', asyncHandler(async (req, res) => {
  const story = await Story.findById(req.params.id);
  if (!story) return res.status(404).json({ error: 'Story not found' });
  const episodes = await Episode.find({ story: story._id }).sort({ order: 1 });
  res.json({ story, episodes });
}));

app.get('/api/episodes/:id', asyncHandler(async (req, res) => {
  const ep = await Episode.findById(req.params.id).populate('story');
  if (!ep) return res.status(404).json({ error: 'Episode not found' });
  await incrementVisit('episode', String(ep._id));

  const user = req.session.user;
  if (ep.locked && (!user || !user.premium)) {
    return res.status(403).json({
      locked: true,
      message: 'This episode is locked for premium users.',
      opay: OPAY_INFO
    });
  }
  res.json(ep);
}));

// Create episode (Owner only)
app.post('/api/stories/:storyId/episodes', asyncHandler(async (req, res) => {
  if (!req.session.user || req.session.user.role !== 'owner') return res.status(403).json({ error: 'Forbidden' });
  const { title, content, locked, price, order } = req.body;
  const ep = new Episode({
    story: req.params.storyId,
    title, content,
    locked: !!locked,
    price: Number(price || 0),
    order: Number(order || 0)
  });
  await ep.save();
  res.json(ep);
}));

// ===== ADS =====
app.get('/api/ads', asyncHandler(async (req, res) => {
  const ads = await Ad.find().sort({ createdAt: -1 });
  res.json(ads);
}));

app.post('/api/ads', upload.single('media'), asyncHandler(async (req, res) => {
  if (!req.session.user || req.session.user.role !== 'owner') return res.status(403).json({ error: 'Forbidden' });
  const { companyName, link, price } = req.body;
  const media = req.file ? `/uploads/${req.file.filename}` : null;
  const ad = new Ad({ companyName, link, media, price });
  await ad.save();
  res.json(ad);
}));

app.get('/api/ads/click/:id', asyncHandler(async (req, res) => {
  const ad = await Ad.findById(req.params.id);
  if (!ad) return res.status(404).json({ error: 'Ad not found' });
  ad.clicks = (ad.clicks || 0) + 1;
  await ad.save();
  res.redirect(ad.link || '/');
}));

// ===== PAYMENTS =====
app.post('/api/payments', upload.single('proof'), asyncHandler(async (req, res) => {
  const { userEmail, amount } = req.body;
  const proof = req.file ? `/uploads/${req.file.filename}` : null;
  const payment = new Payment({ userEmail, amount, proof, status: 'pending' });
  await payment.save();
  res.json({ message: 'Payment submitted', payment });
}));

app.get('/api/payments', asyncHandler(async (req, res) => {
  if (!req.session.user || req.session.user.role !== 'owner') return res.status(403).json({ error: 'Forbidden' });
  const payments = await Payment.find().sort({ createdAt: -1 });
  res.json(payments);
}));

app.post('/api/payments/:id/approve', asyncHandler(async (req, res) => {
  if (!req.session.user || req.session.user.role !== 'owner') return res.status(403).json({ error: 'Forbidden' });
  const payment = await Payment.findById(req.params.id);
  if (!payment) return res.status(404).json({ error: 'Not found' });

  payment.status = 'approved';
  await payment.save();

  const user = await User.findOne({ email: payment.userEmail });
  if (user) {
    user.premium = true;
    await user.save();
  }

  res.json({ message: 'Payment approved', payment });
}));

// ===== OWNER DASHBOARD =====
app.get('/api/owner/dashboard', asyncHandler(async (req, res) => {
  if (!req.session.user || req.session.user.role !== 'owner') return res.status(403).json({ error: 'Forbidden' });

  const visits = await Visit.aggregate([{ $group: { _id: null, total: { $sum: "$count" } } }]);
  const totalVisits = visits[0] ? visits[0].total : 0;
  const payments = await Payment.find();
  const totalApproved = payments.filter(p => p.status === 'approved')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);

  res.json({ totalVisits, totalApproved, payments });
}));

// ===== CONTACT INFO =====
app.get('/api/contact', (req, res) => {
  res.json({
    email: process.env.CONTACT_EMAIL,
    payment: OPAY_INFO
  });
});

// ===== ERROR HANDLER =====
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Server error', details: err.message });
});

// ===== START SERVER =====
mongoose.connect(MONGO_URI)
  .then(() => {
    app.listen(PORT, () => console.log(`✅ Storix API running on port ${PORT}`));
  })
  .catch(err => console.error('❌ Database connection failed:', err.message));