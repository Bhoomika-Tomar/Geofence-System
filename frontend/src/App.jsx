import React, { useState, useEffect, useRef } from 'react';
import L from 'leaflet';
import { 
  MapPin, 
  ShieldAlert, 
  Truck, 
  Layers, 
  Settings, 
  History, 
  Plus, 
  Play, 
  AlertTriangle, 
  CheckCircle, 
  X,
  Clock,
  Filter,
  User,
  Phone
} from 'lucide-react';

const API_BASE = 'http://localhost:5000';

export default function App() {
  // Tabs State
  const [activeTab, setActiveTab] = useState('geofences'); // geofences, vehicles, rules, simulator

  // Data States
  const [geofences, setGeofences] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [alertRules, setAlertRules] = useState([]);
  const [violations, setViolations] = useState([]);
  const [alertsStream, setAlertsStream] = useState([]);

  // Form Input States
  const [geoForm, setGeoForm] = useState({ name: '', description: '', category: 'delivery_zone' });
  const [vehicleForm, setVehicleForm] = useState({ vehicle_number: '', driver_name: '', vehicle_type: 'truck', phone: '' });
  const [ruleForm, setRuleForm] = useState({ geofence_id: '', vehicle_id: '', event_type: 'entry' });
  const [simForm, setSimForm] = useState({ vehicle_id: '', latitude: '', longitude: '' });

  // Map Drawing / Selection States
  const [mode, setMode] = useState('normal'); // normal, draw_geofence, place_vehicle
  const [drawingCoordinates, setDrawingCoordinates] = useState([]);
  const [selectedVehicleForSim, setSelectedVehicleForSim] = useState(null);

  // Filters & Pagination States
  const [violationFilters, setViolationFilters] = useState({ vehicle_id: '', geofence_id: '', start_date: '', end_date: '' });
  const [violationPage, setViolationPage] = useState(1);
  const [violationLimit] = useState(5);
  const [totalViolationsCount, setTotalViolationsCount] = useState(0);
  const [geofenceCategoryFilter, setGeofenceCategoryFilter] = useState('all');

  // WebSocket & Toast Notifications
  const [wsConnected, setWsConnected] = useState(false);
  const [reconnectTrigger, setReconnectTrigger] = useState(0);
  const [toasts, setToasts] = useState([]);

  // Performance metrics (last execution times in ns)
  const [executionTimes, setExecutionTimes] = useState({});

  // Leaflet Map Refs
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const layersRef = useRef([]);

  // Callback ref to avoid stale closures in Leaflet events
  const mapClickCallbackRef = useRef(null);

  // Fetch functions
  const fetchGeofences = async () => {
    try {
      const url = geofenceCategoryFilter === 'all' 
        ? `${API_BASE}/geofences` 
        : `${API_BASE}/geofences?category=${geofenceCategoryFilter}`;
      const res = await fetch(url);
      const data = await res.json();
      setGeofences(data.geofences || []);
      setExecutionTimes(prev => ({ ...prev, getGeofences: data.time_ns }));
    } catch (err) {
      console.error('Error fetching geofences:', err);
    }
  };

  const fetchVehicles = async () => {
    try {
      const res = await fetch(`${API_BASE}/vehicles`);
      const data = await res.json();
      setExecutionTimes(prev => ({ ...prev, getVehicles: data.time_ns }));

      // Fetch location and geofence state for each vehicle
      const vehiclesWithState = await Promise.all((data.vehicles || []).map(async (v) => {
        try {
          const locRes = await fetch(`${API_BASE}/vehicles/location/${v.id}`);
          const locData = await locRes.json();
          return {
            ...v,
            current_location: locData.current_location,
            current_geofences: locData.current_geofences
          };
        } catch (e) {
          return v;
        }
      }));
      setVehicles(vehiclesWithState);
    } catch (err) {
      console.error('Error fetching vehicles:', err);
    }
  };

  const fetchAlertRules = async () => {
    try {
      const res = await fetch(`${API_BASE}/alerts`);
      const data = await res.json();
      setAlertRules(data.alerts || []);
      setExecutionTimes(prev => ({ ...prev, getAlertRules: data.time_ns }));
    } catch (err) {
      console.error('Error fetching alert rules:', err);
    }
  };

  const fetchViolations = async () => {
    try {
      const queryParams = new URLSearchParams();
      if (violationFilters.vehicle_id) queryParams.append('vehicle_id', violationFilters.vehicle_id);
      if (violationFilters.geofence_id) queryParams.append('geofence_id', violationFilters.geofence_id);
      if (violationFilters.start_date) queryParams.append('start_date', new Date(violationFilters.start_date).toISOString());
      if (violationFilters.end_date) queryParams.append('end_date', new Date(violationFilters.end_date).toISOString());
      
      // Calculate offset limit
      queryParams.append('limit', violationLimit);
      // Backend doesn't support offset directly in query, but we can do local pagination
      // For this assessment, let's grab up to 500 records and paginate locally
      queryParams.append('limit', 500);

      const res = await fetch(`${API_BASE}/violations/history?${queryParams.toString()}`);
      const data = await res.json();
      
      const allViolations = data.violations || [];
      setTotalViolationsCount(data.total_count || allViolations.length);
      setExecutionTimes(prev => ({ ...prev, getViolations: data.time_ns }));

      // Paginate locally
      const startIndex = (violationPage - 1) * violationLimit;
      const paginated = allViolations.slice(startIndex, startIndex + violationLimit);
      setViolations(paginated);
    } catch (err) {
      console.error('Error fetching violations:', err);
    }
  };

  // Initial Fetches
  useEffect(() => {
    fetchGeofences();
    fetchVehicles();
    fetchAlertRules();
    fetchViolations();
  }, [geofenceCategoryFilter]);

  // Update violations when filters or page changes
  useEffect(() => {
    fetchViolations();
  }, [violationFilters, violationPage]);

  // Setup WebSocket connection
  useEffect(() => {
    const wsUrl = `ws://${window.location.hostname === 'localhost' ? '127.0.0.1' : window.location.hostname}:5000/ws/alerts`;
    const socket = new WebSocket(wsUrl);

    socket.onopen = () => {
      console.log('WebSocket Connection Opened');
      setWsConnected(true);
    };

    socket.onmessage = (event) => {
      const alertData = JSON.parse(event.data);
      console.log('Real-time Alert Received:', alertData);
      
      // Add to Alerts Feed
      setAlertsStream(prev => [alertData, ...prev]);

      // Add Toast Notification
      const toastId = Math.random().toString();
      const toastMsg = `${alertData.vehicle.vehicle_number} (${alertData.vehicle.driver_name}) ${alertData.event_type.toUpperCase()}ed ${alertData.geofence.geofence_name}`;
      
      setToasts(prev => [
        {
          id: toastId,
          message: toastMsg,
          category: alertData.geofence.category,
          eventType: alertData.event_type,
          location: alertData.location,
          timestamp: alertData.timestamp
        },
        ...prev
      ]);

      // Auto clear toast
      setTimeout(() => {
        setToasts(prev => prev.filter(t => t.id !== toastId));
      }, 7000);

      // Trigger hot reload of state
      fetchVehicles();
      fetchViolations();
    };

    socket.onclose = () => {
      console.log('WebSocket Connection Closed. Reconnecting...');
      setWsConnected(false);
      const timer = setTimeout(() => {
        setReconnectTrigger(prev => prev + 1);
      }, 5000);
      return () => clearTimeout(timer);
    };

    socket.onerror = (err) => {
      console.error('WebSocket Error:', err);
      socket.close();
    };

    return () => {
      socket.close();
    };
  }, [reconnectTrigger]);

  // Initialize Map
  useEffect(() => {
    if (!mapRef.current && mapContainerRef.current) {
      mapRef.current = L.map(mapContainerRef.current).setView([37.7749, -122.4194], 13);
      
      L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
        maxZoom: 20
      }).addTo(mapRef.current);

      mapRef.current.on('click', (e) => {
        const { lat, lng } = e.latlng;
        if (mapClickCallbackRef.current) {
          mapClickCallbackRef.current(lat, lng);
        }
      });
    }
  }, []);

  // Update map click handler ref to prevent stale closures
  mapClickCallbackRef.current = (lat, lng) => {
    if (mode === 'draw_geofence') {
      setDrawingCoordinates(prev => [...prev, [lat, lng]]);
    } else if (mode === 'place_vehicle' && selectedVehicleForSim) {
      // Simulate location update
      setSimForm({
        vehicle_id: selectedVehicleForSim.id,
        latitude: parseFloat(lat.toFixed(6)),
        longitude: parseFloat(lng.toFixed(6))
      });
    }
  };

  // Map overlays updating (Geofences, Vehicle markers, drawing lines)
  useEffect(() => {
    if (!mapRef.current) return;

    // Clear old layers
    layersRef.current.forEach(layer => mapRef.current.removeLayer(layer));
    layersRef.current = [];

    // 1. Draw Geofences
    geofences.forEach(g => {
      let color = '#b155ff'; // delivery_zone
      if (g.category === 'restricted_zone') color = '#ff4d4d';
      else if (g.category === 'toll_zone') color = '#ffb300';
      else if (g.category === 'customer_area') color = '#00e676';

      const poly = L.polygon(g.coordinates, {
        color: color,
        fillColor: color,
        fillOpacity: 0.12,
        weight: 2
      }).addTo(mapRef.current);

      poly.bindPopup(`
        <div style="color: #f8fafc; font-family: 'Inter', sans-serif; padding: 4px; border-radius: 4px;">
          <strong style="font-size: 14px; font-family: 'Outfit'; display: block; margin-bottom: 2px;">${g.name}</strong>
          <span style="font-size: 10px; text-transform: uppercase; color: ${color}; font-weight: 700; border: 1px solid ${color}40; padding: 2px 6px; border-radius: 4px; display: inline-block; margin-bottom: 6px;">${g.category.replace('_', ' ')}</span>
          <p style="font-size: 12px; color: #94a3b8; line-height: 1.4;">${g.description || 'No description provided.'}</p>
        </div>
      `, {
        className: 'custom-leaflet-popup'
      });

      layersRef.current.push(poly);
    });

    // 2. Draw active vehicle markers
    vehicles.forEach(v => {
      if (v.current_location) {
        const { latitude, longitude, timestamp } = v.current_location;
        const color = v.status === 'active' ? '#00f2fe' : '#64748b';

        const icon = L.divIcon({
          className: 'vehicle-marker-icon',
          html: `<div class="vehicle-marker-glow" style="background-color: ${color}; box-shadow: 0 0 10px ${color}, 0 0 20px ${color};"></div>`,
          iconSize: [14, 14],
          iconAnchor: [7, 7]
        });

        const marker = L.marker([latitude, longitude], { icon }).addTo(mapRef.current);

        const insideZones = v.current_geofences && v.current_geofences.length > 0
          ? v.current_geofences.map(g => `<span style="font-size: 11px; background: rgba(0,242,254,0.1); border: 1px solid rgba(0,242,254,0.3); color: #00f2fe; padding: 2px 6px; border-radius: 4px; margin-right: 4px; display: inline-block; margin-top: 4px;">${g.geofence_name}</span>`).join('')
          : '<span style="font-size: 12px; color: #64748b;">None</span>';

        marker.bindPopup(`
          <div style="color: #f8fafc; font-family: 'Inter', sans-serif; padding: 4px; min-width: 180px;">
            <strong style="font-size: 14px; font-family: 'Outfit'; display: block; margin-bottom: 2px;">${v.vehicle_number}</strong>
            <span style="font-size: 12px; color: #94a3b8; display: block; margin-bottom: 4px;">Driver: ${v.driver_name}</span>
            <span style="font-size: 11px; color: #64748b; display: block; margin-bottom: 8px;">Type: ${v.vehicle_type} | ${v.phone}</span>
            <div style="border-top: 1px solid rgba(255,255,255,0.08); padding-top: 8px; margin-top: 8px;">
              <span style="font-size: 11px; font-weight: 700; color: #00f2fe; display: block;">Active Geofences:</span>
              <div style="margin-top: 4px;">${insideZones}</div>
            </div>
            <div style="font-size: 10px; color: #64748b; margin-top: 8px; text-align: right;">
              Updated: ${new Date(timestamp).toLocaleTimeString()}
            </div>
          </div>
        `);

        layersRef.current.push(marker);
      }
    });

    // 3. Draw temporary coordinates for Geofence drawing
    if (mode === 'draw_geofence' && drawingCoordinates.length > 0) {
      if (drawingCoordinates.length === 1) {
        const marker = L.circleMarker(drawingCoordinates[0], {
          radius: 6,
          color: '#00f2fe',
          fillColor: '#00f2fe',
          fillOpacity: 1
        }).addTo(mapRef.current);
        layersRef.current.push(marker);
      } else {
        const line = L.polyline(drawingCoordinates, {
          color: '#00f2fe',
          weight: 3,
          dashArray: '5, 8'
        }).addTo(mapRef.current);
        layersRef.current.push(line);

        drawingCoordinates.forEach((c, index) => {
          const marker = L.circleMarker(c, {
            radius: 4,
            color: '#00f2fe',
            fillColor: '#0b0f19',
            fillOpacity: 1,
            weight: 2
          }).addTo(mapRef.current);
          layersRef.current.push(marker);
        });
      }
    }

    // 4. Draw temporary marker for placing vehicle
    if (mode === 'place_vehicle' && simForm.latitude && simForm.longitude) {
      const simMarker = L.marker([simForm.latitude, simForm.longitude], {
        icon: L.divIcon({
          className: 'sim-placement-icon',
          html: `<div style="width: 18px; height: 18px; border-radius: 50%; border: 3px solid #ffb300; background: transparent; animation: pulse 1s infinite;"></div>`,
          iconSize: [18, 18],
          iconAnchor: [9, 9]
        })
      }).addTo(mapRef.current);
      layersRef.current.push(simMarker);
    }

  }, [geofences, vehicles, drawingCoordinates, mode, simForm.latitude, simForm.longitude]);

  // Zoom map to show a vehicle
  const focusOnVehicle = (v) => {
    if (v.current_location && mapRef.current) {
      mapRef.current.setView([v.current_location.latitude, v.current_location.longitude], 16);
    }
  };

  // Submit Handlers
  const handleGeoSubmit = async (e) => {
    e.preventDefault();
    const hrstart = Date.now();
    
    if (drawingCoordinates.length < 3) {
      alert("Please click at least 3 points on the map to define a geofence.");
      return;
    }

    // API rule: First and last coordinates must be identical
    const closedCoordinates = [...drawingCoordinates, drawingCoordinates[0]];

    const payload = {
      name: geoForm.name,
      description: geoForm.description,
      coordinates: closedCoordinates,
      category: geoForm.category
    };

    try {
      const res = await fetch(`${API_BASE}/geofences`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      setExecutionTimes(prev => ({ ...prev, createGeofence: data.time_ns }));

      if (res.ok) {
        setGeoForm({ name: '', description: '', category: 'delivery_zone' });
        setDrawingCoordinates([]);
        setMode('normal');
        fetchGeofences();
      } else {
        alert(`Failed: ${data.error || 'Server error'}`);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleVehicleSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API_BASE}/vehicles`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(vehicleForm)
      });
      const data = await res.json();
      setExecutionTimes(prev => ({ ...prev, createVehicle: data.time_ns }));

      if (res.ok) {
        setVehicleForm({ vehicle_number: '', driver_name: '', vehicle_type: 'truck', phone: '' });
        fetchVehicles();
      } else {
        alert(`Failed: ${data.error || 'Server error'}`);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleRuleSubmit = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        geofence_id: ruleForm.geofence_id,
        event_type: ruleForm.event_type
      };
      if (ruleForm.vehicle_id) {
        payload.vehicle_id = ruleForm.vehicle_id;
      }

      const res = await fetch(`${API_BASE}/alerts/configure`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      setExecutionTimes(prev => ({ ...prev, createRule: data.time_ns }));

      if (res.ok) {
        setRuleForm({ geofence_id: '', vehicle_id: '', event_type: 'entry' });
        fetchAlertRules();
      } else {
        alert(`Failed: ${data.error || 'Server error'}`);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleLocationSubmit = async (e) => {
    e.preventDefault();
    if (!simForm.vehicle_id) return;
    
    const payload = {
      vehicle_id: simForm.vehicle_id,
      latitude: parseFloat(simForm.latitude),
      longitude: parseFloat(simForm.longitude),
      timestamp: new Date().toISOString()
    };

    try {
      const res = await fetch(`${API_BASE}/vehicles/location`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      setExecutionTimes(prev => ({ ...prev, updateLocation: data.time_ns }));

      if (res.ok) {
        setSimForm(prev => ({ ...prev, latitude: '', longitude: '' }));
        setMode('normal');
        fetchVehicles();
      } else {
        alert(`Failed: ${data.error || 'Server error'}`);
      }
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="app-container">
      {/* Toast Alert Popups */}
      <div className="toast-container">
        {toasts.map(toast => (
          <div key={toast.id} className={`toast ${toast.category === 'restricted_zone' ? 'restricted-entry' : ''}`}>
            <AlertTriangle size={18} color="#ff4d4d" />
            <div>
              <div style={{ fontWeight: 'bold', fontSize: '13px' }}>ZONE BREACH ALERT</div>
              <div style={{ fontSize: '12px', color: '#cbd5e1', marginTop: '2px' }}>{toast.message}</div>
            </div>
            <button className="toast-close-btn" onClick={() => setToasts(prev => prev.filter(t => t.id !== toast.id))}>
              <X size={14} />
            </button>
          </div>
        ))}
      </div>

      {/* Main Header */}
      <header className="app-header glass-panel">
        <div className="app-title-wrapper">
          <ShieldAlert size={28} color="#00f2fe" />
          <h1 className="app-logo">GeoGuard</h1>
        </div>
        <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
          {/* WS Connection Status indicator */}
          <div className={`ws-status-badge ${wsConnected ? '' : 'disconnected'}`}>
            <div className="ws-status-indicator" />
            {wsConnected ? 'LIVE FEED ACTIVE' : 'DISCONNECTED'}
          </div>
        </div>
      </header>

      {/* Dashboard Panels */}
      <div className="dashboard-grid">
        {/* Left Side Control Panel */}
        <section className="control-panel glass-panel">
          <nav className="tabs-navigation">
            <button 
              className={`tab-btn ${activeTab === 'geofences' ? 'active' : ''}`}
              onClick={() => { setActiveTab('geofences'); setMode('normal'); }}
            >
              <Layers size={14} /> Geofences
            </button>
            <button 
              className={`tab-btn ${activeTab === 'vehicles' ? 'active' : ''}`}
              onClick={() => { setActiveTab('vehicles'); setMode('normal'); }}
            >
              <Truck size={14} /> Vehicles
            </button>
            <button 
              className={`tab-btn ${activeTab === 'rules' ? 'active' : ''}`}
              onClick={() => { setActiveTab('rules'); setMode('normal'); }}
            >
              <Settings size={14} /> Rules
            </button>
            <button 
              className={`tab-btn ${activeTab === 'simulator' ? 'active' : ''}`}
              onClick={() => { setActiveTab('simulator'); setMode('normal'); }}
            >
              <Play size={14} /> Simulator
            </button>
          </nav>

          {/* TAB CONTENT: GEOFENCES */}
          {activeTab === 'geofences' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <div className="panel-header">
                  <Plus size={16} />
                  <h2>Create Geofence</h2>
                </div>
                {mode !== 'draw_geofence' ? (
                  <button 
                    className="btn-primary" 
                    style={{ width: '100%', marginBottom: '12px' }}
                    onClick={() => {
                      setMode('draw_geofence');
                      setDrawingCoordinates([]);
                    }}
                  >
                    Draw Boundary on Map
                  </button>
                ) : (
                  <form onSubmit={handleGeoSubmit}>
                    <div style={{ background: 'rgba(0,242,254,0.04)', border: '1px dashed var(--color-primary)', borderRadius: '8px', padding: '10px', fontSize: '12px', color: 'var(--color-primary)', marginBottom: '12px' }}>
                      <strong>Drawing Mode Active:</strong> Click points on the map to define the polygon vertices. When finished, fill the form below and click save.
                      <div style={{ marginTop: '8px', display: 'flex', gap: '8px' }}>
                        <span>Points: {drawingCoordinates.length}</span>
                        <span>•</span>
                        <button type="button" style={{ background: 'transparent', border: 'none', color: '#ff4d4d', cursor: 'pointer', fontSize: '11px', fontWeight: 'bold' }} onClick={() => setDrawingCoordinates([])}>Clear Points</button>
                        <span>•</span>
                        <button type="button" style={{ background: 'transparent', border: 'none', color: '#cbd5e1', cursor: 'pointer', fontSize: '11px', fontWeight: 'bold' }} onClick={() => setMode('normal')}>Cancel</button>
                      </div>
                    </div>

                    <div className="form-group">
                      <label>Name</label>
                      <input 
                        type="text" 
                        required 
                        className="form-input" 
                        placeholder="e.g. Restricted Industrial Area"
                        value={geoForm.name} 
                        onChange={(e) => setGeoForm({ ...geoForm, name: e.target.value })}
                      />
                    </div>
                    <div className="form-group">
                      <label>Category</label>
                      <select 
                        className="form-input form-select"
                        value={geoForm.category}
                        onChange={(e) => setGeoForm({ ...geoForm, category: e.target.value })}
                      >
                        <option value="delivery_zone">Delivery Zone</option>
                        <option value="restricted_zone">Restricted Zone</option>
                        <option value="toll_zone">Toll Zone</option>
                        <option value="customer_area">Customer Area</option>
                      </select>
                    </div>
                    <div className="form-group">
                      <label>Description</label>
                      <textarea 
                        className="form-input" 
                        rows="2"
                        placeholder="Purpose of this boundary..."
                        value={geoForm.description}
                        onChange={(e) => setGeoForm({ ...geoForm, description: e.target.value })}
                      />
                    </div>
                    <button type="submit" className="btn-primary" style={{ width: '100%' }}>Save Geofence</button>
                  </form>
                )}
              </div>

              <div>
                <div className="panel-header" style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-color)', paddingBottom: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Layers size={16} />
                    <h2>Geofences ({geofences.length})</h2>
                  </div>
                </div>
                
                {/* Category Filter */}
                <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '8px', marginBottom: '8px' }}>
                  {['all', 'delivery_zone', 'restricted_zone', 'toll_zone', 'customer_area'].map(cat => (
                    <button 
                      key={cat}
                      className={`btn-secondary ${geofenceCategoryFilter === cat ? 'active' : ''}`}
                      style={{ 
                        fontSize: '10px', 
                        whiteSpace: 'nowrap',
                        background: geofenceCategoryFilter === cat ? 'var(--color-primary)' : 'rgba(255,255,255,0.03)',
                        color: geofenceCategoryFilter === cat ? 'var(--bg-main)' : 'var(--text-secondary)'
                      }}
                      onClick={() => setGeofenceCategoryFilter(cat)}
                    >
                      {cat === 'all' ? 'All' : cat.replace('_', ' ')}
                    </button>
                  ))}
                </div>

                <div className="list-container">
                  {geofences.map(g => (
                    <div key={g.id} className="list-item">
                      <div className="list-item-header">
                        <span className="list-item-title">{g.name}</span>
                        <span className={`badge badge-${g.category.split('_')[0]}`}>
                          {g.category.replace('_', ' ')}
                        </span>
                      </div>
                      <div className="list-item-subtitle">{g.description || 'No description'}</div>
                      <div className="list-item-meta">
                        <span>Points: {g.coordinates.length}</span>
                        <span>{new Date(g.created_at).toLocaleDateString()}</span>
                      </div>
                    </div>
                  ))}
                  {geofences.length === 0 && (
                    <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
                      No geofences found.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB CONTENT: VEHICLES */}
          {activeTab === 'vehicles' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <div className="panel-header">
                  <Plus size={16} />
                  <h2>Register Vehicle</h2>
                </div>
                <form onSubmit={handleVehicleSubmit}>
                  <div className="form-group">
                    <label>Vehicle Number</label>
                    <input 
                      type="text" 
                      required 
                      className="form-input" 
                      placeholder="e.g. KA-01-AB-1234"
                      value={vehicleForm.vehicle_number}
                      onChange={(e) => setVehicleForm({ ...vehicleForm, vehicle_number: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Driver Name</label>
                    <input 
                      type="text" 
                      required 
                      className="form-input" 
                      placeholder="Driver's Full Name"
                      value={vehicleForm.driver_name}
                      onChange={(e) => setVehicleForm({ ...vehicleForm, driver_name: e.target.value })}
                    />
                  </div>
                  <div className="form-row">
                    <div className="form-group">
                      <label>Vehicle Type</label>
                      <select 
                        className="form-input form-select"
                        value={vehicleForm.vehicle_type}
                        onChange={(e) => setVehicleForm({ ...vehicleForm, vehicle_type: e.target.value })}
                      >
                        <option value="truck">Truck</option>
                        <option value="car">Car</option>
                        <option value="van">Van</option>
                        <option value="motorcycle">Motorcycle</option>
                      </select>
                    </div>
                    <div className="form-group">
                      <label>Phone Number</label>
                      <input 
                        type="text" 
                        required 
                        className="form-input" 
                        placeholder="+1234567890"
                        value={vehicleForm.phone}
                        onChange={(e) => setVehicleForm({ ...vehicleForm, phone: e.target.value })}
                      />
                    </div>
                  </div>
                  <button type="submit" className="btn-primary" style={{ width: '100%' }}>Register Vehicle</button>
                </form>
              </div>

              <div>
                <div className="panel-header">
                  <Truck size={16} />
                  <h2>Registered Vehicles ({vehicles.length})</h2>
                </div>
                <div className="list-container">
                  {vehicles.map(v => {
                    const hasLocation = !!v.current_location;
                    const insideZonesCount = v.current_geofences ? v.current_geofences.length : 0;
                    
                    return (
                      <div key={v.id} className="list-item" style={{ cursor: hasLocation ? 'pointer' : 'default' }} onClick={() => hasLocation && focusOnVehicle(v)}>
                        <div className="list-item-header">
                          <span className="list-item-title" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <Truck size={14} color={hasLocation ? '#00f2fe' : '#64748b'} />
                            {v.vehicle_number}
                          </span>
                          <span className="badge badge-delivery" style={{ background: v.status === 'active' ? 'rgba(0, 230, 118, 0.1)' : 'rgba(255,255,255,0.05)', color: v.status === 'active' ? '#00e676' : '#64748b', borderColor: v.status === 'active' ? 'rgba(0, 230, 118, 0.2)' : 'transparent' }}>
                            {v.status}
                          </span>
                        </div>
                        <div className="list-item-subtitle" style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '11px', marginTop: '4px' }}>
                          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><User size={10} /> {v.driver_name} ({v.vehicle_type})</span>
                          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><Phone size={10} /> {v.phone}</span>
                        </div>
                        <div style={{ marginTop: '6px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid rgba(255,255,255,0.04)', paddingTop: '6px' }}>
                          <span style={{ fontSize: '10px', color: '#64748b' }}>
                            {hasLocation ? `Inside ${insideZonesCount} geofences` : 'No location logged'}
                          </span>
                          {hasLocation && (
                            <span style={{ fontSize: '10px', color: 'var(--color-primary)', textDecoration: 'underline' }}>View on Map</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {vehicles.length === 0 && (
                    <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
                      No vehicles registered yet.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB CONTENT: ALERT RULES */}
          {activeTab === 'rules' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <div className="panel-header">
                  <Plus size={16} />
                  <h2>Configure Alert Rule</h2>
                </div>
                <form onSubmit={handleRuleSubmit}>
                  <div className="form-group">
                    <label>Select Geofence</label>
                    <select 
                      required
                      className="form-input form-select"
                      value={ruleForm.geofence_id}
                      onChange={(e) => setRuleForm({ ...ruleForm, geofence_id: e.target.value })}
                    >
                      <option value="">-- Choose Geofence --</option>
                      {geofences.map(g => (
                        <option key={g.id} value={g.id}>{g.name} ({g.category.replace('_', ' ')})</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Select Vehicle (Optional)</label>
                    <select 
                      className="form-input form-select"
                      value={ruleForm.vehicle_id}
                      onChange={(e) => setRuleForm({ ...ruleForm, vehicle_id: e.target.value })}
                    >
                      <option value="">All Vehicles (Global Alert)</option>
                      {vehicles.map(v => (
                        <option key={v.id} value={v.id}>{v.vehicle_number} - {v.driver_name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Event Trigger Type</label>
                    <select 
                      className="form-input form-select"
                      value={ruleForm.event_type}
                      onChange={(e) => setRuleForm({ ...ruleForm, event_type: e.target.value })}
                    >
                      <option value="entry">On Entry</option>
                      <option value="exit">On Exit</option>
                      <option value="both">Both (Entry & Exit)</option>
                    </select>
                  </div>
                  <button type="submit" className="btn-primary" style={{ width: '100%' }}>Create Rule</button>
                </form>
              </div>

              <div>
                <div className="panel-header">
                  <Settings size={16} />
                  <h2>Active Alert Rules ({alertRules.length})</h2>
                </div>
                <div className="list-container">
                  {alertRules.map(r => (
                    <div key={r.alert_id} className="list-item">
                      <div className="list-item-header">
                        <span className="list-item-title" style={{ color: '#ffb300' }}>{r.geofence_name}</span>
                        <span className={`badge badge-${r.event_type}`}>
                          {r.event_type}
                        </span>
                      </div>
                      <div className="list-item-subtitle" style={{ fontSize: '11px', marginTop: '2px' }}>
                        Applies to: <strong style={{ color: '#fff' }}>{r.vehicle_number}</strong>
                      </div>
                      <div className="list-item-meta" style={{ marginTop: '4px' }}>
                        <span>Status: {r.status}</span>
                        <span>{new Date(r.created_at).toLocaleDateString()}</span>
                      </div>
                    </div>
                  ))}
                  {alertRules.length === 0 && (
                    <div style={{ padding: '16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
                      No alert rules configured yet.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB CONTENT: SIMULATOR */}
          {activeTab === 'simulator' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <div className="panel-header">
                  <Play size={16} />
                  <h2>Simulate Vehicle Movement</h2>
                </div>
                <form onSubmit={handleLocationSubmit}>
                  <div className="form-group">
                    <label>Select Vehicle</label>
                    <select 
                      required
                      className="form-input form-select"
                      value={simForm.vehicle_id}
                      onChange={(e) => {
                        const vId = e.target.value;
                        setSimForm({ ...simForm, vehicle_id: vId });
                        const vehicle = vehicles.find(v => v.id === vId);
                        setSelectedVehicleForSim(vehicle);
                        if (vehicle && vehicle.current_location) {
                          setSimForm(prev => ({
                            ...prev,
                            latitude: vehicle.current_location.latitude,
                            longitude: vehicle.current_location.longitude
                          }));
                        }
                      }}
                    >
                      <option value="">-- Select Vehicle --</option>
                      {vehicles.map(v => (
                        <option key={v.id} value={v.id}>{v.vehicle_number} - {v.driver_name}</option>
                      ))}
                    </select>
                  </div>

                  {simForm.vehicle_id && (
                    <div style={{ background: 'rgba(255,179,0,0.04)', border: '1px dashed #ffb300', borderRadius: '8px', padding: '10px', fontSize: '12px', color: '#ffb300', marginBottom: '12px' }}>
                      <strong>Simulator Map Placement:</strong> Click anywhere on the map to set coordinates automatically, or input them below.
                      <button 
                        type="button" 
                        className="btn-secondary" 
                        style={{ width: '100%', marginTop: '8px', fontSize: '11px' }}
                        onClick={() => setMode('place_vehicle')}
                      >
                        {mode === 'place_vehicle' ? 'Listening for map click...' : 'Click map to set location'}
                      </button>
                    </div>
                  )}

                  <div className="form-row">
                    <div className="form-group">
                      <label>Latitude</label>
                      <input 
                        type="number" 
                        step="any"
                        required 
                        className="form-input" 
                        placeholder="37.7749"
                        value={simForm.latitude}
                        onChange={(e) => setSimForm({ ...simForm, latitude: e.target.value })}
                      />
                    </div>
                    <div className="form-group">
                      <label>Longitude</label>
                      <input 
                        type="number" 
                        step="any"
                        required 
                        className="form-input" 
                        placeholder="-122.4194"
                        value={simForm.longitude}
                        onChange={(e) => setSimForm({ ...simForm, longitude: e.target.value })}
                      />
                    </div>
                  </div>
                  <button type="submit" disabled={!simForm.vehicle_id} className="btn-primary" style={{ width: '100%' }}>Send Location Update</button>
                </form>
              </div>

              {/* Simulation Help Panel */}
              <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '14px', fontSize: '12px', color: 'var(--text-secondary)' }}>
                <h3 style={{ color: '#fff', fontSize: '13px', fontWeight: '700', marginBottom: '6px' }}>How to trigger alerts:</h3>
                <ol style={{ paddingLeft: '16px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <li>Create a Geofence (e.g. Restricted Zone category).</li>
                  <li>Register a vehicle.</li>
                  <li>By default, restricted zone crossings always trigger alerts. If using other categories, configure an Alert Rule first.</li>
                  <li>Use this Simulator to submit coordinates inside the boundary. The real-time toast alert should fire instantly!</li>
                </ol>
              </div>
            </div>
          )}
        </section>

        {/* Center Map Panel */}
        <section className="map-panel glass-panel" style={{ padding: '16px' }}>
          <div className="panel-header" style={{ marginBottom: '8px' }}>
            <MapPin size={16} />
            <h2>Interactive Geo-Tracking Map</h2>
          </div>
          
          <div className="map-container-wrapper">
            <div ref={mapContainerRef} />
            
            {/* Context instructions overlay */}
            {mode === 'draw_geofence' && (
              <div className="map-instructions">
                <h4>Drawing Mode Active</h4>
                <p>Click coordinates on the map to form your geofence. You need at least 3 points. Return to the left panel to name and save.</p>
              </div>
            )}

            {mode === 'place_vehicle' && (
              <div className="map-instructions" style={{ borderColor: '#ffb300' }}>
                <h4 style={{ color: '#ffb300' }}>Vehicle Placement Mode</h4>
                <p>Click on the map to target new coordinates for <strong>{selectedVehicleForSim?.vehicle_number}</strong>. Then submit in the simulator panel.</p>
              </div>
            )}
          </div>
        </section>

        {/* Right Side Alerts Panel */}
        <section className="alert-feed-panel glass-panel">
          <div className="panel-header">
            <ShieldAlert size={16} color="#ff4d4d" />
            <h2>Real-Time Activity Stream</h2>
          </div>

          <div className="alerts-stream">
            {alertsStream.map(evt => {
              const categoryShort = evt.geofence.category.split('_')[0];
              const isRestricted = evt.geofence.category === 'restricted_zone';

              return (
                <div key={evt.event_id} className={`alert-card ${categoryShort}`}>
                  <div className="alert-icon-wrapper">
                    <AlertTriangle size={18} color={isRestricted ? '#ff4d4d' : '#ffb300'} />
                  </div>
                  <div className="alert-details">
                    <div className="alert-meta">
                      <span className={`badge badge-${categoryShort}`} style={{ padding: '2px 4px', fontSize: '9px' }}>
                        {evt.geofence.category.replace('_', ' ')}
                      </span>
                      <span>{new Date(evt.timestamp).toLocaleTimeString()}</span>
                    </div>
                    <div className="alert-body">
                      Vehicle <strong>{evt.vehicle.vehicle_number}</strong> ({evt.vehicle.driver_name}) performed a geofence <strong>{evt.event_type.toUpperCase()}</strong> at <strong>{evt.geofence.geofence_name}</strong>.
                    </div>
                    <div className="alert-location">
                      <MapPin size={10} />
                      {evt.location.latitude.toFixed(5)}, {evt.location.longitude.toFixed(5)}
                    </div>
                  </div>
                </div>
              );
            })}

            {alertsStream.length === 0 && (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center', padding: '24px' }}>
                <CheckCircle size={36} color="rgba(0, 230, 118, 0.2)" style={{ marginBottom: '12px' }} />
                <span>No alerts triggered during this session. Active vehicle boundaries crossings will appear here in real-time.</span>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Historical Violations Table Log Section */}
      <section className="glass-panel history-section">
        <div className="panel-header" style={{ margin: 0, paddingBottom: '10px' }}>
          <History size={18} />
          <h2>Violation History Log</h2>
        </div>

        {/* Filter Controls */}
        <div className="filter-bar">
          <div className="form-group" style={{ margin: 0, minWidth: '150px' }}>
            <label style={{ fontSize: '10px' }}>Filter Vehicle</label>
            <select 
              className="form-input form-select" 
              style={{ padding: '6px 30px 6px 10px', fontSize: '12px' }}
              value={violationFilters.vehicle_id}
              onChange={(e) => { setViolationFilters({ ...violationFilters, vehicle_id: e.target.value }); setViolationPage(1); }}
            >
              <option value="">All Vehicles</option>
              {vehicles.map(v => (
                <option key={v.id} value={v.id}>{v.vehicle_number}</option>
              ))}
            </select>
          </div>

          <div className="form-group" style={{ margin: 0, minWidth: '150px' }}>
            <label style={{ fontSize: '10px' }}>Filter Geofence</label>
            <select 
              className="form-input form-select" 
              style={{ padding: '6px 30px 6px 10px', fontSize: '12px' }}
              value={violationFilters.geofence_id}
              onChange={(e) => { setViolationFilters({ ...violationFilters, geofence_id: e.target.value }); setViolationPage(1); }}
            >
              <option value="">All Geofences</option>
              {geofences.map(g => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </div>

          <div className="form-group" style={{ margin: 0 }}>
            <label style={{ fontSize: '10px' }}>Start Date</label>
            <input 
              type="date" 
              className="form-input" 
              style={{ padding: '5px 10px', fontSize: '12px', minWidth: '130px' }}
              value={violationFilters.start_date}
              onChange={(e) => { setViolationFilters({ ...violationFilters, start_date: e.target.value }); setViolationPage(1); }}
            />
          </div>

          <div className="form-group" style={{ margin: 0 }}>
            <label style={{ fontSize: '10px' }}>End Date</label>
            <input 
              type="date" 
              className="form-input" 
              style={{ padding: '5px 10px', fontSize: '12px', minWidth: '130px' }}
              value={violationFilters.end_date}
              onChange={(e) => { setViolationFilters({ ...violationFilters, end_date: e.target.value }); setViolationPage(1); }}
            />
          </div>

          <button 
            className="btn-secondary" 
            style={{ padding: '7px 12px' }}
            onClick={() => {
              setViolationFilters({ vehicle_id: '', geofence_id: '', start_date: '', end_date: '' });
              setViolationPage(1);
            }}
          >
            Clear Filters
          </button>
        </div>

        {/* Violations Table */}
        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Event ID</th>
                <th>Vehicle No.</th>
                <th>Geofence Name</th>
                <th>Event Type</th>
                <th>Position</th>
                <th>Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {violations.map(v => (
                <tr key={v.id}>
                  <td style={{ fontFamily: 'monospace', color: 'var(--text-muted)', fontSize: '12px' }}>{v.id}</td>
                  <td style={{ fontWeight: '600' }}>{v.vehicle_number}</td>
                  <td>{v.geofence_name}</td>
                  <td>
                    <span className={`badge badge-${v.event_type}`} style={{ display: 'inline-block' }}>
                      {v.event_type}
                    </span>
                  </td>
                  <td style={{ color: 'var(--text-secondary)', fontSize: '12px' }}>
                    {v.latitude.toFixed(5)}, {v.longitude.toFixed(5)}
                  </td>
                  <td style={{ color: 'var(--text-secondary)' }}>
                    {new Date(v.timestamp).toLocaleString()}
                  </td>
                </tr>
              ))}
              {violations.length === 0 && (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>
                    No violation records matching these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        <div className="pagination-wrapper">
          <div>
            Showing {violations.length > 0 ? (violationPage - 1) * violationLimit + 1 : 0} to {Math.min(violationPage * violationLimit, totalViolationsCount)} of {totalViolationsCount} records
          </div>
          <div className="pagination-btns">
            <button 
              className="btn-secondary" 
              disabled={violationPage === 1}
              onClick={() => setViolationPage(prev => Math.max(prev - 1, 1))}
            >
              Previous
            </button>
            <button 
              className="btn-secondary" 
              disabled={violationPage * violationLimit >= totalViolationsCount}
              onClick={() => setViolationPage(prev => prev + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {/* Backend Performance Footer metrics */}
      <footer style={{ marginTop: 'auto', display: 'flex', justifyContent: 'space-between', padding: '8px 16px', borderTop: '1px solid var(--border-color)', fontSize: '11px', color: 'var(--text-muted)' }}>
        <div>
          API Base URL: <code style={{ color: 'var(--color-primary)' }}>{API_BASE}</code>
        </div>
        <div style={{ display: 'flex', gap: '16px' }}>
          {Object.entries(executionTimes).map(([api, time]) => (
            <span key={api}>
              {api}: <code style={{ color: '#ffb300' }}>{time ? `${(parseInt(time) / 1000000).toFixed(3)}ms` : 'N/A'}</code>
            </span>
          ))}
        </div>
        <div>
          System State: <span style={{ color: 'var(--color-success)' }}>Online</span>
        </div>
      </footer>
    </div>
  );
}
