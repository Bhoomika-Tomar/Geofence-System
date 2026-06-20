# GeoGuard - Geofencing & Real-Time Vehicle Tracking System

GeoGuard is a full-stack geofencing and vehicle tracking system designed to monitor virtual boundaries (geofences) around physical regions and track vehicle movements in real time. When vehicles enter or exit restricted areas or custom delivery zones, immediate notifications are pushed to dashboard clients.

## 🚀 Features

* **High-Precision REST API (Node.js & Express)**: Includes high-resolution execution time mapping (`time_ns` in nanoseconds) in every response.
* **Geospatial Processing (MongoDB Atlas & Mongoose)**: Leverages MongoDB native GeoJSON `Polygon` and `Point` schema structures, utilizing a `2dsphere` index for spatial queries (`$geoIntersects`).
* **Real-time Alert Pipeline (WebSockets)**: Features an asynchronous, non-blocking upgrade server (`/ws/alerts`) that instantly broadcasts vehicle entry/exit events to active browser tabs.
* **Premium Dashboard UI (React & Vite)**:
  * **Interactive Tracking Map (Leaflet.js)**: Dark-themed map displaying color-coded geofences and pulsing vehicle indicators.
  * **Visual Geofence Drawer**: Point-and-click polygon drawing tool.
  * **Location Simulator**: Allows click-to-place vehicle coordinates.
  * **Active Alert Rules Configurator**: Allows configuring entry/exit triggers per geofence and vehicle.
  * **Activity Streams & Toast Alerts**: Session stream panel alongside warning toasts for restricted zone breaches.
  * **Violation History Log**: Paginated search tables with date range, geofence, and vehicle filters.

---

## 🛠️ Technology Stack

* **Backend**: Node.js, Express, `ws` (WebSockets), Mongoose (MongoDB ORM)
* **Frontend**: React, Vite, Leaflet (Map library), Lucide-React (Icons), Vanilla CSS (Custom properties, dark mode, glassmorphism)
* **Containerization**: Docker, Docker Compose
* **Database**: MongoDB (Atlas or local instance)

---

## 📁 Directory Structure

```text
geofence-system/
├── backend/
│   ├── config/          # Database connections
│   ├── models/          # Mongoose Schemas (Geofence, Vehicle, AlertRule, etc.)
│   ├── routes/          # REST API endpoints
│   ├── websocket/       # WebSocket upgrade and broadcast hub
│   ├── .env             # Backend environment properties
│   ├── server.js        # Entry server
│   ├── test-endpoints.js# Endpoint verification script
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── App.jsx      # Dashboard layout
│   │   ├── main.jsx     # App bootstrap
│   │   └── index.css    # Dark glassmorphism styles
│   ├── index.html       # HTML entry point (Leaflet CSS CDNs)
│   ├── vite.config.js
│   └── Dockerfile
└── docker-compose.yml   # Multi-container orchestration
```

---

## 🔌 API Endpoints Reference

### Geofences
* `POST /geofences`: Create a new polygonal geofence. Coordinates must be a closed polygon (minimum 4 points, first and last identical).
* `GET /geofences`: Retrieve all active geofences (supports category filtering).

### Vehicles
* `POST /vehicles`: Register a new tracking vehicle.
* `GET /vehicles`: List registered vehicles.
* `POST /vehicles/location`: Transmit coordinates, evaluate boundaries, and return currently occupied geofences.
* `GET /vehicles/location/:vehicle_id`: Return current coordinates and containing geofence names.

### Alerts & Rules
* `POST /alerts/configure`: Add entry/exit rules.
* `GET /alerts`: Retrieve rules (supports filtering by geofence or vehicle).
* `GET /violations/history`: Retrieve paginated event histories.

### WebSockets
* `/ws/alerts`: WebSocket client listener.

---

## ⚡ Getting Started

### 📋 Prerequisites
* [Node.js](https://nodejs.org/) (v18+ or v20+)
* [MongoDB](https://www.mongodb.com/) (Atlas URI or Local running instance)
* [Docker](https://www.docker.com/) (Optional, for container setup)

### Option 1: Running Locally (Development Mode)

#### 1. Setup Backend
1. Go to the `backend/` directory:
   ```bash
   cd backend
   ```
2. Configure your environment. Edit `backend/.env` and replace `MONGODB_URI` with your connection credentials:
   ```ini
   PORT=5000
   MONGODB_URI=mongodb+srv://<username>:<password>@cluster.mongodb.net/geofencing?appName=Cluster0
   ```
3. Install dependencies and start:
   * **Windows (PowerShell Override)**:
     ```powershell
     npm.cmd install
     npm.cmd run start
     ```
   * **Linux / macOS / Command Prompt**:
     ```bash
     npm install
     npm run start
     ```

#### 2. Setup Frontend
1. Open a new terminal window and enter the `frontend/` directory:
   ```bash
   cd frontend
   ```
2. Install dependencies and start Vite dev server:
   * **Windows (PowerShell Override)**:
     ```powershell
     npm.cmd install
     npm.cmd run dev
     ```
   * **Linux / macOS / Command Prompt**:
     ```bash
     npm install
     npm run dev
     ```
3. Open your browser to `http://localhost:3000`.

---

### Option 2: Running with Docker Compose

1. In the project root directory, run:
   ```bash
   docker-compose up --build
   ```
2. Once containers are active, access the web client at `http://localhost:3000`.
*(The Compose configuration automatically spins up a local MongoDB container, links the Express backend on port 5000, and binds Nginx to serve the compiled frontend on port 3000).*

---

## 🧪 API Verification & Testing

To run the automated endpoint validation suite:
1. Ensure the backend server is running locally on port 5000.
2. In the `backend` directory, run:
   ```bash
   node test-endpoints.js
   ```
The test suite will verify the API health, input validation rules, coordinate mapping, entry detection, rule matches, and confirm that `time_ns` exists in every response.
