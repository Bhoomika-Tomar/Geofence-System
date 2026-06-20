const mongoose = require('mongoose');

const locationUpdateSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  vehicle_id: { type: String, required: true, index: true },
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

locationUpdateSchema.index({ location: '2dsphere' });

module.exports = mongoose.model('LocationUpdate', locationUpdateSchema);
