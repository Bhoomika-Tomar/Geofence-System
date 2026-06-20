const mongoose = require('mongoose');

const geofenceSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  description: { type: String },
  category: { 
    type: String, 
    required: true, 
    enum: ['delivery_zone', 'restricted_zone', 'toll_zone', 'customer_area'] 
  },
  status: { type: String, default: 'active' },
  boundary: {
    type: {
      type: String,
      enum: ['Polygon'],
      required: true
    },
    coordinates: {
      type: [[[Number]]], // [[[lng, lat], [lng, lat], ...]]
      required: true
    }
  },
  created_at: { type: Date, default: Date.now }
});

geofenceSchema.index({ boundary: '2dsphere' });

module.exports = mongoose.model('Geofence', geofenceSchema);
