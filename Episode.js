const mongoose = require('mongoose');

const episodeSchema = new mongoose.Schema({
  story: { type: mongoose.Schema.Types.ObjectId, ref: 'Story', required: true },
  title: { type: String, required: true },
  content: { type: String, required: true },
  locked: { type: Boolean, default: false },
  price: { type: Number, default: 0 },
  order: { type: Number, default: 0 }
}, { timestamps: true });

module.exports = mongoose.model('Episode', episodeSchema);