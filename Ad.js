const mongoose = require('mongoose');

const adSchema = new mongoose.Schema({
  companyName: { type: String, required: true },
  link: { type: String },
  media: { type: String },
  price: { type: Number, default: 0 },
  clicks: { type: Number, default: 0 }
}, { timestamps: true });

module.exports = mongoose.model('Ad', adSchema);