const mongoose = require('mongoose');

const alertRuleSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true }, // maps to alert_id
  geofence_id: { type: String, required: true, index: true },
  vehicle_id: { type: String, default: null }, // null means all vehicles are monitored
  event_type: { type: String, required: true, enum: ['entry', 'exit', 'both'] },
  status: { type: String, default: 'active' },
  created_at: { type: Date, default: Date.now }
});

module.exports = mongoose.model('AlertRule', alertRuleSchema);
