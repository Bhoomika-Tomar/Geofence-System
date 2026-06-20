const mongoose = require('mongoose');

const violationSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  vehicle_id: { type: String, required: true, index: true },
  vehicle_number: { type: String, required: true },
  geofence_id: { type: String, required: true, index: true },
  geofence_name: { type: String, required: true },
  event_type: { type: String, required: true, enum: ['entry', 'exit'] },
  location: {
    type: {
      type: String,
      enum: ['Point'],
      required: true
    },
    coordinates: {
      type: [Number], // [lng, lat]
      required: true
    }
  },
  timestamp: { type: Date, required: true }
});

module.exports = mongoose.model('Violation', violationSchema);
