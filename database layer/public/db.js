// ===== GETMED DATABASE LAYER (sql.js / SQLite) =====
// Uses sql.js (WebAssembly SQLite) with localStorage persistence

window.GM_DB = (function() {
  let db = null;
  const DB_KEY = 'getmed_sqlite_db';

  async function init() {
    const SQL = await initSqlJs({
      locateFile: file => `https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.2/${file}`
    });

    // Try loading existing DB from localStorage
    const saved = localStorage.getItem(DB_KEY);
    if (saved) {
      const buf = Uint8Array.from(atob(saved), c => c.charCodeAt(0));
      db = new SQL.Database(buf);
    } else {
      db = new SQL.Database();
    }

    createTables();
    persist();
    console.log('[GetMed DB] SQLite initialized');
    return true;
  }

  function persist() {
    const data = db.export();
    const b64 = btoa(String.fromCharCode(...data));
    localStorage.setItem(DB_KEY, b64);
  }

  function run(sql, params = []) {
    db.run(sql, params);
    persist();
  }

  function query(sql, params = []) {
    const stmt = db.prepare(sql);
    stmt.bind(params);
    const rows = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject());
    }
    stmt.free();
    return rows;
  }

  function queryOne(sql, params = []) {
    const rows = query(sql, params);
    return rows.length > 0 ? rows[0] : null;
  }

  function createTables() {
    db.run(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        fname TEXT NOT NULL,
        lname TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        phone TEXT,
        password TEXT NOT NULL,
        lat REAL,
        lng REAL,
        location_text TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS pharmacies (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        owner TEXT,
        reg_no TEXT,
        email TEXT UNIQUE NOT NULL,
        phone TEXT,
        password TEXT NOT NULL,
        lat REAL NOT NULL,
        lng REAL NOT NULL,
        address TEXT,
        open_time TEXT DEFAULT '08:00',
        close_time TEXT DEFAULT '22:00',
        is_online INTEGER DEFAULT 1,
        rating REAL DEFAULT 0,
        total_responses INTEGER DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now'))
      );
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS medicine_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        medicine_name TEXT NOT NULL,
        quantity INTEGER DEFAULT 1,
        urgency TEXT DEFAULT 'normal',
        notes TEXT,
        user_lat REAL,
        user_lng REAL,
        status TEXT DEFAULT 'searching',
        current_radius INTEGER DEFAULT 10,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now')),
        FOREIGN KEY(user_id) REFERENCES users(id)
      );
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS request_notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        request_id INTEGER NOT NULL,
        pharmacy_id INTEGER NOT NULL,
        radius_ring INTEGER NOT NULL,
        status TEXT DEFAULT 'pending',
        response_type TEXT,
        available_qty INTEGER,
        price REAL,
        message TEXT,
        sent_at TEXT DEFAULT (datetime('now')),
        responded_at TEXT,
        FOREIGN KEY(request_id) REFERENCES medicine_requests(id),
        FOREIGN KEY(pharmacy_id) REFERENCES pharmacies(id)
      );
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS inventory (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        pharmacy_id INTEGER NOT NULL,
        medicine_name TEXT NOT NULL,
        generic_name TEXT,
        quantity INTEGER DEFAULT 0,
        price REAL DEFAULT 0,
        updated_at TEXT DEFAULT (datetime('now')),
        FOREIGN KEY(pharmacy_id) REFERENCES pharmacies(id)
      );
    `);

    persist();
    seedDemoData();
  }

  function seedDemoData() {
    const existingUsers = queryOne("SELECT COUNT(*) as c FROM users");
    if (existingUsers && existingUsers.c > 0) return;

    // Demo users
    run(`INSERT INTO users (fname, lname, email, phone, password, lat, lng, location_text) VALUES
      ('Kamal', 'Perera', 'kamal@demo.com', '+94771234567', 'demo123', 6.9271, 79.8612, 'Colombo Fort, Sri Lanka')`);
    run(`INSERT INTO users (fname, lname, email, phone, password, lat, lng, location_text) VALUES
      ('Nilufar', 'Rashidova', 'nilufar@demo.com', '+94779876543', 'demo123', 6.9200, 79.8500, 'Colombo 03, Sri Lanka')`);

    // Demo pharmacies around Colombo
    const pharmacies = [
      ['City Pharmacy', 'Dr. Anil Kumar', 'PHR-001', 'city@demo.com', '+94111234567', 'city123', 6.9320, 79.8620, '12 Main St, Colombo 01'],
      ['MediCare Plus', 'Mrs. Sita Nair', 'PHR-002', 'medicare@demo.com', '+94112345678', 'med123', 6.9150, 79.8700, '45 Galle Rd, Colombo 03'],
      ['Apollo Pharmacy', 'Mr. Raj Singh', 'PHR-003', 'apollo@demo.com', '+94113456789', 'apo123', 6.9400, 79.8550, '8 Baseline Rd, Colombo 09'],
      ['Keells Pharmacy', 'Ms. Priya Wijeratne', 'PHR-004', 'keells@demo.com', '+94114567890', 'kee123', 6.8900, 79.8600, '22 High Level Rd, Nugegoda'],
      ['Osu Sala', 'Dr. Fernando', 'PHR-005', 'osu@demo.com', '+94115678901', 'osu123', 6.9600, 79.8650, '3 Kandy Rd, Kelaniya'],
      ['Nehara Pharmacy', 'Mrs. Kumari', 'PHR-006', 'nehara@demo.com', '+94116789012', 'neh123', 6.8600, 79.8900, '55 Horana Rd, Panadura'],
    ];
    pharmacies.forEach(p => {
      run(`INSERT INTO pharmacies (name,owner,reg_no,email,phone,password,lat,lng,address) VALUES (?,?,?,?,?,?,?,?,?)`,
        [p[0],p[1],p[2],p[3],p[4],p[5],p[6],p[7],p[8]]);
    });

    // Demo inventory
    const meds = ['Paracetamol 500mg', 'Amoxicillin 250mg', 'Metformin 500mg', 'Omeprazole 20mg', 'Atorvastatin 20mg', 'Ibuprofen 400mg'];
    for (let pid = 1; pid <= 6; pid++) {
      meds.forEach((m, i) => {
        if (Math.random() > 0.3) {
          run(`INSERT INTO inventory (pharmacy_id, medicine_name, generic_name, quantity, price) VALUES (?,?,?,?,?)`,
            [pid, m, m.split(' ')[0], Math.floor(Math.random() * 200 + 10), (Math.random() * 100 + 15).toFixed(2)]);
        }
      });
    }

    persist();
  }

  // ===== AUTH =====
  function registerUser(data) {
    const existing = queryOne("SELECT id FROM users WHERE email=?", [data.email]);
    if (existing) return { error: 'Email already registered' };
    run(`INSERT INTO users (fname,lname,email,phone,password,lat,lng,location_text) VALUES (?,?,?,?,?,?,?,?)`,
      [data.fname, data.lname, data.email, data.phone, data.password, data.lat || 0, data.lng || 0, data.locationText || '']);
    return queryOne("SELECT * FROM users WHERE email=?", [data.email]);
  }

  function registerPharmacy(data) {
    const existing = queryOne("SELECT id FROM pharmacies WHERE email=?", [data.email]);
    if (existing) return { error: 'Email already registered' };
    if (!data.lat || !data.lng) return { error: 'Please provide pharmacy location' };
    run(`INSERT INTO pharmacies (name,owner,reg_no,email,phone,password,lat,lng,address,open_time,close_time) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [data.name, data.owner, data.regNo, data.email, data.phone, data.password,
       data.lat, data.lng, data.address, data.openTime, data.closeTime]);
    return queryOne("SELECT * FROM pharmacies WHERE email=?", [data.email]);
  }

  function loginUser(email, password, type) {
    const table = type === 'pharmacy' ? 'pharmacies' : 'users';
    return queryOne(`SELECT * FROM ${table} WHERE email=? AND password=?`, [email, password]);
  }

  // ===== REQUESTS =====
  function createRequest(data) {
    run(`INSERT INTO medicine_requests (user_id,medicine_name,quantity,urgency,notes,user_lat,user_lng,status,current_radius)
         VALUES (?,?,?,?,?,?,?,?,?)`,
      [data.userId, data.medicineName, data.quantity || 1, data.urgency || 'normal',
       data.notes || '', data.userLat, data.userLng, 'searching', 10]);
    return queryOne("SELECT * FROM medicine_requests WHERE user_id=? ORDER BY id DESC LIMIT 1", [data.userId]);
  }

  function getUserRequests(userId) {
    return query(`SELECT mr.*, 
      (SELECT COUNT(*) FROM request_notifications rn WHERE rn.request_id=mr.id AND rn.response_type='available') as available_count,
      (SELECT COUNT(*) FROM request_notifications rn WHERE rn.request_id=mr.id AND rn.response_type='partial') as partial_count
      FROM medicine_requests mr WHERE mr.user_id=? ORDER BY mr.created_at DESC`, [userId]);
  }

  function getPharmaciesInRadius(lat, lng, radiusKm) {
    // Haversine approximation using bounding box (SQLite has no trig by default in sql.js)
    const delta = radiusKm / 111.0;
    const pharmacies = query(`SELECT * FROM pharmacies WHERE lat BETWEEN ? AND ? AND lng BETWEEN ? AND ? AND is_online=1`,
      [lat - delta, lat + delta, lng - delta, lng + delta]);
    // Filter by actual distance
    return pharmacies.filter(p => {
      const d = haversine(lat, lng, p.lat, p.lng);
      p.distance = d;
      return d <= radiusKm;
    }).sort((a,b) => a.distance - b.distance);
  }

  function haversine(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180) * Math.cos(lat2*Math.PI/180) * Math.sin(dLon/2)**2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  }

  function sendNotificationToPharmacy(requestId, pharmacyId, radiusRing) {
    const existing = queryOne("SELECT id FROM request_notifications WHERE request_id=? AND pharmacy_id=?",
      [requestId, pharmacyId]);
    if (existing) return;
    run(`INSERT INTO request_notifications (request_id, pharmacy_id, radius_ring, status) VALUES (?,?,?,?)`,
      [requestId, pharmacyId, radiusRing, 'pending']);
  }

  function getPharmacyRequests(pharmacyId) {
    return query(`SELECT rn.*, mr.medicine_name, mr.quantity, mr.urgency, mr.notes, mr.user_lat, mr.user_lng,
      mr.created_at as req_created, u.fname, u.lname, u.phone
      FROM request_notifications rn
      JOIN medicine_requests mr ON rn.request_id = mr.id
      JOIN users u ON mr.user_id = u.id
      WHERE rn.pharmacy_id=? AND rn.status='pending'
      ORDER BY rn.sent_at DESC`, [pharmacyId]);
  }

  function getPharmacyHistory(pharmacyId) {
    return query(`SELECT rn.*, mr.medicine_name, mr.quantity, mr.urgency, u.fname, u.lname
      FROM request_notifications rn
      JOIN medicine_requests mr ON rn.request_id = mr.id
      JOIN users u ON mr.user_id = u.id
      WHERE rn.pharmacy_id=? AND rn.status != 'pending'
      ORDER BY rn.sent_at DESC LIMIT 50`, [pharmacyId]);
  }

  function respondToRequest(notifId, responseType, availableQty, price, message) {
    run(`UPDATE request_notifications SET status='responded', response_type=?, available_qty=?, price=?, message=?, responded_at=datetime('now') WHERE id=?`,
      [responseType, availableQty, price, message, notifId]);

    // Update pharmacy stats
    const notif = queryOne("SELECT * FROM request_notifications WHERE id=?", [notifId]);
    if (notif) {
      run(`UPDATE pharmacies SET total_responses=total_responses+1 WHERE id=?`, [notif.pharmacy_id]);
      // If not available, mark request to expand radius
      if (responseType === 'unavailable') {
        checkExpandRadius(notif.request_id);
      } else {
        run(`UPDATE medicine_requests SET status='responded', updated_at=datetime('now') WHERE id=?`, [notif.request_id]);
      }
    }
  }

  function checkExpandRadius(requestId) {
    // Check if all pharmacies at current radius responded as unavailable
    const req = queryOne("SELECT * FROM medicine_requests WHERE id=?", [requestId]);
    if (!req) return;
    const pending = queryOne(`SELECT COUNT(*) as c FROM request_notifications WHERE request_id=? AND radius_ring=? AND status='pending'`,
      [requestId, req.current_radius]);
    if (pending && pending.c === 0 && req.current_radius < 30) {
      const nextRadius = req.current_radius + 10;
      run(`UPDATE medicine_requests SET current_radius=?, status='searching', updated_at=datetime('now') WHERE id=?`,
        [nextRadius, requestId]);
    }
  }

  function getRequestNotifications(requestId) {
    return query(`SELECT rn.*, p.name as pharmacy_name, p.phone as pharmacy_phone, p.address as pharmacy_address
      FROM request_notifications rn JOIN pharmacies p ON rn.pharmacy_id=p.id
      WHERE rn.request_id=? ORDER BY rn.sent_at DESC`, [requestId]);
  }

  // ===== INVENTORY =====
  function getInventory(pharmacyId) {
    return query("SELECT * FROM inventory WHERE pharmacy_id=? ORDER BY medicine_name", [pharmacyId]);
  }

  function addInventoryItem(pharmacyId, data) {
    run(`INSERT INTO inventory (pharmacy_id, medicine_name, generic_name, quantity, price) VALUES (?,?,?,?,?)`,
      [pharmacyId, data.medicineName, data.genericName || '', data.quantity, data.price]);
  }

  function deleteInventoryItem(id) {
    run("DELETE FROM inventory WHERE id=?", [id]);
  }

  function updateInventoryItem(id, qty, price) {
    run("UPDATE inventory SET quantity=?, price=?, updated_at=datetime('now') WHERE id=?", [qty, price, id]);
  }

  // ===== PHARMACY STATUS =====
  function setPharmacyOnline(pharmacyId, online) {
    run("UPDATE pharmacies SET is_online=? WHERE id=?", [online ? 1 : 0, pharmacyId]);
  }

  function getAllPharmacies() {
    return query("SELECT * FROM pharmacies ORDER BY name");
  }

  function getPharmacyById(id) {
    return queryOne("SELECT * FROM pharmacies WHERE id=?", [id]);
  }

  function updateUser(id, data) {
    run("UPDATE users SET fname=?, lname=?, phone=?, location_text=?, lat=?, lng=? WHERE id=?",
      [data.fname, data.lname, data.phone, data.locationText, data.lat, data.lng, id]);
  }

  function updatePharmacy(id, data) {
    run("UPDATE pharmacies SET name=?, owner=?, phone=?, address=?, open_time=?, close_time=? WHERE id=?",
      [data.name, data.owner, data.phone, data.address, data.openTime, data.closeTime, id]);
  }

  function getStats() {
    return {
      users: queryOne("SELECT COUNT(*) as c FROM users").c,
      pharmacies: queryOne("SELECT COUNT(*) as c FROM pharmacies").c,
      requests: queryOne("SELECT COUNT(*) as c FROM medicine_requests").c
    };
  }

  return {
    init, query, queryOne, run, persist, haversine,
    registerUser, registerPharmacy, loginUser,
    createRequest, getUserRequests, getPharmaciesInRadius,
    sendNotificationToPharmacy, getPharmacyRequests, getPharmacyHistory,
    respondToRequest, getRequestNotifications, checkExpandRadius,
    getInventory, addInventoryItem, deleteInventoryItem, updateInventoryItem,
    setPharmacyOnline, getAllPharmacies, getPharmacyById,
    updateUser, updatePharmacy, getStats
  };
})();
