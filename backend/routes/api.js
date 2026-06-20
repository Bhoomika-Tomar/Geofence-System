const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');

const Geofence = require('../models/Geofence');
const Vehicle = require('../models/Vehicle');
const LocationUpdate = require('../models/LocationUpdate');
const AlertRule = require('../models/AlertRule');
const Violation = require('../models/Violation');
const { broadcastAlert } = require('../websocket/socket');

// Helper to generate IDs matching assessment formats
const genId = (prefix) => `${prefix}_${uuidv4().split('-')[0]}`;

// Helper to format responses with exact nanosecond execution time
const sendResponse = (res, status, data, hrstart) => {
  const hrend = process.hrtime.bigint();
  const elapsedNs = (hrend - hrstart).toString();
  res.status(status).json({
    ...data,
    time_ns: elapsedNs
  });
};

// Helper for error responses with nanosecond profiling
const sendError = (res, status, message, hrstart) => {
  const hrend = process.hrtime.bigint();
  const elapsedNs = (hrend - hrstart).toString();
  res.status(status).json({
    error: message,
    time_ns: elapsedNs
  });
};

// 1. POST /geofences - Create a new geofence
router.post('/geofences', async (req, res) => {
  const hrstart = process.hrtime.bigint();
  try {
    const { name, description, coordinates, category } = req.body;

    // Validation Rules
    if (!name || typeof name !== 'string') {
      return sendError(res, 400, "name is required and must be a string", hrstart);
    }
    if (!category || !['delivery_zone', 'restricted_zone', 'toll_zone', 'customer_area'].includes(category)) {
      return sendError(res, 400, "category is required and must be one of: delivery_zone, restricted_zone, toll_zone, customer_area", hrstart);
    }
    if (!Array.isArray(coordinates) || coordinates.length < 4) {
      return sendError(res, 400, "coordinates must be an array with at least 4 points", hrstart);
    }

    const first = coordinates[0];
    const last = coordinates[coordinates.length - 1];
    if (!Array.isArray(first) || !Array.isArray(last) || first.length !== 2 || last.length !== 2) {
      return sendError(res, 400, "each coordinate point must be a [latitude, longitude] pair", hrstart);
    }
    if (first[0] !== last[0] || first[1] !== last[1]) {
      return sendError(res, 400, "First and last coordinates must be identical (closed polygon)", hrstart);
    }

    for (let i = 0; i < coordinates.length; i++) {
      const pt = coordinates[i];
      if (!Array.isArray(pt) || pt.length !== 2) {
        return sendError(res, 400, `coordinate point at index ${i} is invalid`, hrstart);
      }
      const [lat, lng] = pt;
      if (typeof lat !== 'number' || typeof lng !== 'number') {
        return sendError(res, 400, `coordinate point at index ${i} must contain float numbers`, hrstart);
      }
      if (lat < -90 || lat > 90) {
        return sendError(res, 400, "Latitude must be between -90 and 90", hrstart);
      }
      if (lng < -180 || lng > 180) {
        return sendError(res, 400, "Longitude must be between -180 and 180", hrstart);
      }
    }

    // Map API coordinates [lat, lng] to GeoJSON polygon [lng, lat]
    const geoJsonCoords = coordinates.map(([lat, lng]) => [lng, lat]);

    const newGeofence = new Geofence({
      id: genId('geo'),
      name,
      description: description || '',
      category,
      boundary: {
        type: 'Polygon',
        coordinates: [geoJsonCoords]
      }
    });

    await newGeofence.save();

    sendResponse(res, 201, {
      id: newGeofence.id,
      name: newGeofence.name,
      status: newGeofence.status
    }, hrstart);

  } catch (err) {
    sendError(res, 500, err.message, hrstart);
  }
});

// 2. GET /geofences - Retrieve all geofences
router.get('/geofences', async (req, res) => {
  const hrstart = process.hrtime.bigint();
  try {
    const filter = {};
    if (req.query.category) {
      filter.category = req.query.category;
    }

    const list = await Geofence.find(filter);

    const geofences = list.map(g => {
      // Convert MongoDB [lng, lat] back to [lat, lng] for client responses
      const apiCoords = g.boundary.coordinates[0].map(([lng, lat]) => [lat, lng]);
      return {
        id: g.id,
        name: g.name,
        description: g.description,
        coordinates: apiCoords,
        category: g.category,
        created_at: g.created_at.toISOString()
      };
    });

    sendResponse(res, 200, { geofences }, hrstart);

  } catch (err) {
    sendError(res, 500, err.message, hrstart);
  }
});

// 3. POST /vehicles - Register a new vehicle
router.post('/vehicles', async (req, res) => {
  const hrstart = process.hrtime.bigint();
  try {
    const { vehicle_number, driver_name, vehicle_type, phone } = req.body;

    if (!vehicle_number || typeof vehicle_number !== 'string') {
      return sendError(res, 400, "vehicle_number is required", hrstart);
    }
    if (!driver_name || typeof driver_name !== 'string') {
      return sendError(res, 400, "driver_name is required", hrstart);
    }
    if (!vehicle_type || typeof vehicle_type !== 'string') {
      return sendError(res, 400, "vehicle_type is required", hrstart);
    }
    if (!phone || typeof phone !== 'string') {
      return sendError(res, 400, "phone is required", hrstart);
    }

    // Check if vehicle number already exists
    const existing = await Vehicle.findOne({ vehicle_number });
    if (existing) {
      return sendError(res, 409, "Vehicle number already registered", hrstart);
    }

    const newVehicle = new Vehicle({
      id: genId('veh'),
      vehicle_number,
      driver_name,
      vehicle_type,
      phone
    });

    await newVehicle.save();

    sendResponse(res, 201, {
      id: newVehicle.id,
      vehicle_number: newVehicle.vehicle_number,
      status: newVehicle.status
    }, hrstart);

  } catch (err) {
    sendError(res, 500, err.message, hrstart);
  }
});

// 4. GET /vehicles - Retrieve all registered vehicles
router.get('/vehicles', async (req, res) => {
  const hrstart = process.hrtime.bigint();
  try {
    const list = await Vehicle.find({});

    const vehicles = list.map(v => ({
      id: v.id,
      vehicle_number: v.vehicle_number,
      driver_name: v.driver_name,
      vehicle_type: v.vehicle_type,
      phone: v.phone,
      status: v.status,
      created_at: v.created_at.toISOString()
    }));

    sendResponse(res, 200, { vehicles }, hrstart);

  } catch (err) {
    sendError(res, 500, err.message, hrstart);
  }
});

// 5. POST /vehicles/location - Update location and check geofences
router.post('/vehicles/location', async (req, res) => {
  const hrstart = process.hrtime.bigint();
  try {
    const { vehicle_id, latitude, longitude, timestamp } = req.body;

    if (!vehicle_id || typeof vehicle_id !== 'string') {
      return sendError(res, 400, "vehicle_id is required", hrstart);
    }
    if (typeof latitude !== 'number' || latitude < -90 || latitude > 90) {
      return sendError(res, 400, "latitude must be a number between -90 and 90", hrstart);
    }
    if (typeof longitude !== 'number' || longitude < -180 || longitude > 180) {
      return sendError(res, 400, "longitude must be a number between -180 and 180", hrstart);
    }
    if (!timestamp || isNaN(Date.parse(timestamp))) {
      return sendError(res, 400, "timestamp must be a valid ISO 8601 string", hrstart);
    }

    const vehicle = await Vehicle.findOne({ id: vehicle_id });
    if (!vehicle) {
      return sendError(res, 404, "Vehicle not found", hrstart);
    }

    // 1. Fetch previous location to check previous geofence state
    const lastUpdate = await LocationUpdate.findOne({ vehicle_id }).sort({ timestamp: -1 });
    let prevGeofenceIds = new Set();

    if (lastUpdate) {
      const [prevLng, prevLat] = lastUpdate.location.coordinates;
      const prevContainingGeofences = await Geofence.find({
        boundary: {
          $geoIntersects: {
            $geometry: {
              type: "Point",
              coordinates: [prevLng, prevLat]
            }
          }
        }
      });
      prevGeofenceIds = new Set(prevContainingGeofences.map(g => g.id));
    }

    // 2. Fetch current containing geofences
    const currGeofences = await Geofence.find({
      boundary: {
        $geoIntersects: {
          $geometry: {
            type: "Point",
            coordinates: [longitude, latitude] // [lng, lat]
          }
        }
      }
    });
    const currGeofenceIds = new Set(currGeofences.map(g => g.id));

    // 3. Save new location update
    const updateRecord = new LocationUpdate({
      id: genId('loc'),
      vehicle_id,
      location: {
        type: 'Point',
        coordinates: [longitude, latitude]
      },
      timestamp: new Date(timestamp)
    });
    await updateRecord.save();

    // 4. Detect entry / exit events
    const entryGeofences = currGeofences.filter(g => !prevGeofenceIds.has(g.id));
    // Retrieve previous containing geofence records to get their details for exit event logging
    let exitGeofences = [];
    if (prevGeofenceIds.size > 0) {
      const exitedIds = Array.from(prevGeofenceIds).filter(id => !currGeofenceIds.has(id));
      if (exitedIds.length > 0) {
        exitGeofences = await Geofence.find({ id: { $in: exitedIds } });
      }
    }

    // Handle Entry Violations / Alerts (Asynchronous / Non-blocking response)
    const handleEvents = async () => {
      // Process Entries
      for (const geofence of entryGeofences) {
        await processEvent(vehicle, geofence, 'entry', latitude, longitude, timestamp);
      }
      // Process Exits
      for (const geofence of exitGeofences) {
        await processEvent(vehicle, geofence, 'exit', latitude, longitude, timestamp);
      }
    };
    // Trigger asynchronously so it does not block the HTTP response
    setImmediate(handleEvents);

    // 5. Build response object
    const currentGeofencesResponse = currGeofences.map(g => ({
      geofence_id: g.id,
      geofence_name: g.name,
      status: "inside"
    }));

    sendResponse(res, 200, {
      vehicle_id,
      location_updated: true,
      current_geofences: currentGeofencesResponse
    }, hrstart);

  } catch (err) {
    sendError(res, 500, err.message, hrstart);
  }
});

// Helper function to match rules, create violation, and broadcast WebSocket alerts
async function processEvent(vehicle, geofence, eventType, lat, lng, timestampStr) {
  try {
    // Check for configured alert rules matching this geofence & event type
    // Rule matches if it's active AND geofence matches AND (vehicle_id is null OR matches vehicle_id) AND (event_type matches eventType OR 'both')
    const matchingRules = await AlertRule.find({
      geofence_id: geofence.id,
      $or: [
        { vehicle_id: vehicle.id },
        { vehicle_id: null }
      ],
      event_type: { $in: [eventType, 'both'] },
      status: 'active'
    });

    // If there is a matching rule or if the zone is a restricted_zone (restricted zone violations are always logged & alerted)
    if (matchingRules.length > 0 || geofence.category === 'restricted_zone') {
      const violationId = genId('viol');
      const eventTimestamp = new Date(timestampStr);

      const newViolation = new Violation({
        id: violationId,
        vehicle_id: vehicle.id,
        vehicle_number: vehicle.vehicle_number,
        geofence_id: geofence.id,
        geofence_name: geofence.name,
        event_type: eventType,
        location: {
          type: 'Point',
          coordinates: [lng, lat]
        },
        timestamp: eventTimestamp
      });

      await newViolation.save();

      // Send WebSocket message payload
      const alertPayload = {
        event_id: genId('evt'),
        event_type: eventType,
        timestamp: eventTimestamp.toISOString(),
        vehicle: {
          vehicle_id: vehicle.id,
          vehicle_number: vehicle.vehicle_number,
          driver_name: vehicle.driver_name
        },
        geofence: {
          geofence_id: geofence.id,
          geofence_name: geofence.name,
          category: geofence.category
        },
        location: {
          latitude: lat,
          longitude: lng
        }
      };

      broadcastAlert(alertPayload);
    }
  } catch (err) {
    console.error('Error processing geofence event:', err);
  }
}

// 6. GET /vehicles/location/{vehicle_id} - Get current location and geofence status
router.get('/vehicles/location/:vehicle_id', async (req, res) => {
  const hrstart = process.hrtime.bigint();
  try {
    const { vehicle_id } = req.params;

    const vehicle = await Vehicle.findOne({ id: vehicle_id });
    if (!vehicle) {
      return sendError(res, 404, "Vehicle not found", hrstart);
    }

    const lastUpdate = await LocationUpdate.findOne({ vehicle_id }).sort({ timestamp: -1 });

    let currentLocation = null;
    let currentGeofences = [];

    if (lastUpdate) {
      const [lng, lat] = lastUpdate.location.coordinates;
      currentLocation = {
        latitude: lat,
        longitude: lng,
        timestamp: lastUpdate.timestamp.toISOString()
      };

      const geofences = await Geofence.find({
        boundary: {
          $geoIntersects: {
            $geometry: {
              type: "Point",
              coordinates: [lng, lat]
            }
          }
        }
      });

      currentGeofences = geofences.map(g => ({
        geofence_id: g.id,
        geofence_name: g.name,
        category: g.category
      }));
    }

    sendResponse(res, 200, {
      vehicle_id: vehicle.id,
      vehicle_number: vehicle.vehicle_number,
      current_location: currentLocation,
      current_geofences: currentGeofences
    }, hrstart);

  } catch (err) {
    sendError(res, 500, err.message, hrstart);
  }
});

// 7. POST /alerts/configure - Configure alert rules for geofence events
router.post('/alerts/configure', async (req, res) => {
  const hrstart = process.hrtime.bigint();
  try {
    const { geofence_id, vehicle_id, event_type } = req.body;

    if (!geofence_id || typeof geofence_id !== 'string') {
      return sendError(res, 400, "geofence_id is required", hrstart);
    }
    if (!event_type || !['entry', 'exit', 'both'].includes(event_type)) {
      return sendError(res, 400, "event_type is required and must be one of: entry, exit, both", hrstart);
    }

    const geofence = await Geofence.findOne({ id: geofence_id });
    if (!geofence) {
      return sendError(res, 404, "Geofence not found", hrstart);
    }

    if (vehicle_id) {
      const vehicle = await Vehicle.findOne({ id: vehicle_id });
      if (!vehicle) {
        return sendError(res, 404, "Vehicle not found", hrstart);
      }
    }

    const newRule = new AlertRule({
      id: genId('alert'),
      geofence_id,
      vehicle_id: vehicle_id || null, // null maps to all vehicles
      event_type
    });

    await newRule.save();

    sendResponse(res, 201, {
      alert_id: newRule.id,
      geofence_id: newRule.geofence_id,
      vehicle_id: newRule.vehicle_id,
      event_type: newRule.event_type,
      status: newRule.status
    }, hrstart);

  } catch (err) {
    sendError(res, 500, err.message, hrstart);
  }
});

// 8. GET /alerts - Retrieve all configured alert rules
router.get('/alerts', async (req, res) => {
  const hrstart = process.hrtime.bigint();
  try {
    const filter = {};
    if (req.query.geofence_id) {
      filter.geofence_id = req.query.geofence_id;
    }
    if (req.query.vehicle_id) {
      filter.vehicle_id = req.query.vehicle_id;
    }

    const list = await AlertRule.find(filter);

    const alerts = [];
    for (const rule of list) {
      const geofence = await Geofence.findOne({ id: rule.geofence_id });
      let vehicle = null;
      if (rule.vehicle_id) {
        vehicle = await Vehicle.findOne({ id: rule.vehicle_id });
      }

      alerts.push({
        alert_id: rule.id,
        geofence_id: rule.geofence_id,
        geofence_name: geofence ? geofence.name : 'Unknown Geofence',
        vehicle_id: rule.vehicle_id,
        vehicle_number: vehicle ? vehicle.vehicle_number : 'All Vehicles',
        event_type: rule.event_type,
        status: rule.status,
        created_at: rule.created_at.toISOString()
      });
    }

    sendResponse(res, 200, { alerts }, hrstart);

  } catch (err) {
    sendError(res, 500, err.message, hrstart);
  }
});

// 9. GET /violations/history - Retrieve historical geofence events
router.get('/violations/history', async (req, res) => {
  const hrstart = process.hrtime.bigint();
  try {
    const filter = {};
    if (req.query.vehicle_id) {
      filter.vehicle_id = req.query.vehicle_id;
    }
    if (req.query.geofence_id) {
      filter.geofence_id = req.query.geofence_id;
    }
    if (req.query.start_date || req.query.end_date) {
      filter.timestamp = {};
      if (req.query.start_date) {
        filter.timestamp.$gte = new Date(req.query.start_date);
      }
      if (req.query.end_date) {
        filter.timestamp.$lte = new Date(req.query.end_date);
      }
    }

    let limit = parseInt(req.query.limit, 10) || 50;
    if (limit > 500) limit = 500;
    if (limit < 1) limit = 50;

    const total_count = await Violation.countDocuments(filter);
    const list = await Violation.find(filter).sort({ timestamp: -1 }).limit(limit);

    const violations = list.map(v => ({
      id: v.id,
      vehicle_id: v.vehicle_id,
      vehicle_number: v.vehicle_number,
      geofence_id: v.geofence_id,
      geofence_name: v.geofence_name,
      event_type: v.event_type,
      latitude: v.location.coordinates[1],
      longitude: v.location.coordinates[0],
      timestamp: v.timestamp.toISOString()
    }));

    sendResponse(res, 200, {
      violations,
      total_count
    }, hrstart);

  } catch (err) {
    sendError(res, 500, err.message, hrstart);
  }
});

module.exports = router;
