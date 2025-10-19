const mongoose = require('mongoose');

const visitSchema = new mongoose.Schema({
  type: { type: String, default: 'page' },
  ref: { type: String },
  count: { type: Number, default: 0 }
});

module.exports = mongoose.model('Visit', visitSchema);