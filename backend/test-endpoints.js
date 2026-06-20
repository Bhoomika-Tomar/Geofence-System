const PORT = process.env.PORT || 5000;
const BASE_URL = `http://localhost:${PORT}`;

async function runTests() {
  console.log('=== Starting API Endpoint Verification Tests ===');
  let testCount = 0;
  let passCount = 0;

  const assert = (condition, message) => {
    testCount++;
    if (condition) {
      passCount++;
      console.log(`\x1b[32m✔ PASS\x1b[0m: ${message}`);
    } else {
      console.error(`\x1b[31m✘ FAIL\x1b[0m: ${message}`);
    }
  };

  try {
    // 1. Verify health check
    const healthRes = await fetch(`${BASE_URL}/health`);
    const healthData = await healthRes.json();
    assert(healthRes.status === 200 && healthData.status === 'OK', 'Health check endpoint works');

    // 2. Test Geofence Validations (Invalid Category)
    const invalidCatGeo = {
      name: "Test Restricted Zone",
      description: "Should fail due to invalid category",
      category: "invalid_category",
      coordinates: [
        [37.77, -122.41],
        [37.78, -122.41],
        [37.78, -122.40],
        [37.77, -122.41]
      ]
    };
    const badGeoRes1 = await fetch(`${BASE_URL}/geofences`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(invalidCatGeo)
    });
    const badGeoData1 = await badGeoRes1.json();
    assert(badGeoRes1.status === 400 && badGeoData1.error && badGeoData1.time_ns, 'Geofence rejects invalid category with 400 and returns time_ns');

    // 3. Test Geofence Validations (Unclosed Polygon)
    const unclosedGeo = {
      name: "Unclosed Test Zone",
      category: "restricted_zone",
      coordinates: [
        [37.77, -122.41],
        [37.78, -122.41],
        [37.78, -122.40],
        [37.79, -122.39] // First and last coordinates not identical
      ]
    };
    const badGeoRes2 = await fetch(`${BASE_URL}/geofences`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(unclosedGeo)
    });
    const badGeoData2 = await badGeoRes2.json();
    assert(badGeoRes2.status === 400 && badGeoData2.error && badGeoData2.time_ns, 'Geofence rejects unclosed polygon with 400 and returns time_ns');

    // 4. Test Geofence Creation (Success)
    const validRestrictedGeo = {
      name: "Restricted Zone Testing",
      description: "A restricted testing boundaries",
      category: "restricted_zone",
      coordinates: [
        [37.7749, -122.4194],
        [37.7849, -122.4194],
        [37.7849, -122.4094],
        [37.7749, -122.4094],
        [37.7749, -122.4194]
      ]
    };
    const geoRes = await fetch(`${BASE_URL}/geofences`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validRestrictedGeo)
    });
    const geoData = await geoRes.json();
    assert(geoRes.status === 201 && geoData.id && geoData.name === "Restricted Zone Testing" && geoData.time_ns, 'Geofence created successfully with 201 and returns time_ns');
    const testGeofenceId = geoData.id;

    // 5. Test GET /geofences with filtering
    const listGeoRes = await fetch(`${BASE_URL}/geofences?category=restricted_zone`);
    const listGeoData = await listGeoRes.json();
    assert(listGeoRes.status === 200 && Array.isArray(listGeoData.geofences) && listGeoData.geofences.length > 0 && listGeoData.time_ns, 'Retrieve geofences returns a list matching filter and returns time_ns');

    // 6. Test POST /vehicles (Success)
    const vehicleNum = `TST-${Math.floor(1000 + Math.random() * 9000)}`;
    const testVehicle = {
      vehicle_number: vehicleNum,
      driver_name: "Test Driver Alice",
      vehicle_type: "van",
      phone: "+1555555555"
    };
    const vehRes = await fetch(`${BASE_URL}/vehicles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(testVehicle)
    });
    const vehData = await vehRes.json();
    assert(vehRes.status === 201 && vehData.id && vehData.vehicle_number === vehicleNum && vehData.time_ns, 'Vehicle registered successfully with 201 and returns time_ns');
    const testVehicleId = vehData.id;

    // 7. Test GET /vehicles
    const listVehRes = await fetch(`${BASE_URL}/vehicles`);
    const listVehData = await listVehRes.json();
    assert(listVehRes.status === 200 && Array.isArray(listVehData.vehicles) && listVehData.vehicles.length > 0 && listVehData.time_ns, 'Retrieve vehicles list returns vehicles and returns time_ns');

    // 8. Test POST /vehicles/location (Simulating Inside)
    // 37.7800, -122.4150 is inside the coordinates we specified above: [37.7749 to 37.7849] and [-122.4194 to -122.4094]
    const locationPayload = {
      vehicle_id: testVehicleId,
      latitude: 37.7800,
      longitude: -122.4150,
      timestamp: new Date().toISOString()
    };
    const locUpdateRes = await fetch(`${BASE_URL}/vehicles/location`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(locationPayload)
    });
    const locUpdateData = await locUpdateRes.json();
    assert(locUpdateRes.status === 200 && locUpdateData.location_updated && Array.isArray(locUpdateData.current_geofences) && locUpdateData.time_ns, 'Vehicle location updated and geofence state evaluated successfully');
    
    // Check if vehicle is detected inside our newly created geofence
    const isInsideTestGeo = locUpdateData.current_geofences.some(g => g.geofence_id === testGeofenceId && g.status === 'inside');
    assert(isInsideTestGeo, 'Vehicle correctly detected inside the restricted geofence');

    // 9. Test GET /vehicles/location/{vehicle_id}
    const curLocRes = await fetch(`${BASE_URL}/vehicles/location/${testVehicleId}`);
    const curLocData = await curLocRes.json();
    assert(
      curLocRes.status === 200 && 
      curLocData.vehicle_id === testVehicleId && 
      curLocData.current_location && 
      curLocData.current_location.latitude === 37.7800 &&
      curLocData.current_geofences &&
      curLocData.current_geofences.some(g => g.geofence_id === testGeofenceId && g.category === 'restricted_zone') &&
      curLocData.time_ns, 
      'Get vehicle location details returns current coordinates and containing geofence category, along with time_ns'
    );

    // 10. Test POST /alerts/configure
    const alertConfigPayload = {
      geofence_id: testGeofenceId,
      vehicle_id: testVehicleId,
      event_type: "both"
    };
    const alertConfigRes = await fetch(`${BASE_URL}/alerts/configure`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(alertConfigPayload)
    });
    const alertConfigData = await alertConfigRes.json();
    assert(
      alertConfigRes.status === 201 && 
      alertConfigData.alert_id && 
      alertConfigData.geofence_id === testGeofenceId && 
      alertConfigData.vehicle_id === testVehicleId && 
      alertConfigData.event_type === 'both' &&
      alertConfigData.time_ns, 
      'Alert rule configured successfully with 201 and returns time_ns'
    );

    // 11. Test GET /alerts
    const listAlertsRes = await fetch(`${BASE_URL}/alerts?geofence_id=${testGeofenceId}`);
    const listAlertsData = await listAlertsRes.json();
    assert(
      listAlertsRes.status === 200 && 
      Array.isArray(listAlertsData.alerts) && 
      listAlertsData.alerts.length > 0 &&
      listAlertsData.time_ns, 
      'Alert rules list retrieved successfully and returns time_ns'
    );

    // 12. Test GET /violations/history (Filter by vehicle)
    const historyRes = await fetch(`${BASE_URL}/violations/history?vehicle_id=${testVehicleId}`);
    const historyData = await historyRes.json();
    assert(
      historyRes.status === 200 && 
      Array.isArray(historyData.violations) && 
      historyData.total_count >= 1 &&
      historyData.violations.some(v => v.vehicle_id === testVehicleId && v.geofence_id === testGeofenceId && v.event_type === 'entry') &&
      historyData.time_ns, 
      'Historical violation list retrieved successfully and verifies entry log is present, with time_ns'
    );

  } catch (err) {
    console.error('\x1b[31mCritical Test failure:\x1b[0m', err.message);
  }

  console.log(`\n=== Verification Results: ${passCount} / ${testCount} passed ===`);
  if (passCount === testCount) {
    console.log('\x1b[32m✔ ALL ENDPOINTS OPERATING SUCCESSFULLY IN SPECIFICATION!\x1b[0m');
    process.exit(0);
  } else {
    console.error('\x1b[31m✘ SOME ENDPOINT CHECKS FAILED!\x1b[0m');
    process.exit(1);
  }
}

// Introduce short delay before executing to make sure server and db are connected
setTimeout(runTests, 1500);
