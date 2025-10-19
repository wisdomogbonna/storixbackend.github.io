const mongoose = require('mongoose');

const storySchema = new mongoose.Schema({
  title: { type: String, required: true },
  description: String,
  cover: String
}, { timestamps: true });

module.exports = mongoose.model('Story', storySchema);