const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema({
  userEmail: { type: String, required: true },
  amount: { type: Number, required: true },
  proof: { type: String }, // Uploaded image of payment proof
  status: { type: String, default: 'pending' } // pending | approved
}, { timestamps: true });

module.exports = mongoose.model('Payment', paymentSchema);