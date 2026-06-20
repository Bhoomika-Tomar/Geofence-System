const mongoose = require('mongoose');

const vehicleSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  vehicle_number: { type: String, required: true, unique: true },
  driver_name: { type: String, required: true },
  vehicle_type: { type: String, required: true },
  phone: { type: String, required: true },
  status: { type: String, default: 'active' },
  created_at: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Vehicle', vehicleSchema);
