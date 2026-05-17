// ===== USER APP MODULE =====
let activeRequestId = null;
let radiusExpansionTimers = {};
let selectedResponse = null;

// ===== LOAD USER DASHBOARD =====
function loadUserDashboard(user) {
  // Update sidebar
  const nameEl = document.getElementById('user-name-sidebar');
  const avatarEl = document.getElementById('user-avatar-sidebar');
  if (nameEl) nameEl.textContent = `${user.fname} ${user.lname}`;
  if (avatarEl) avatarEl.textContent = (user.fname || 'U')[0].toUpperCase();

  // Set user location
  window._userLat = user.lat || 6.9271;
  window._userLng = user.lng || 79.8612;
  const locEl = document.getElementById('user-location-display');
  if (locEl) locEl.textContent = `📍 ${user.location_text || 'Colombo, Sri Lanka'}`;

  // Load profile
  loadUserProfile(user);
  // Load requests
  loadMyRequests(user.id);
  // Render map
  setTimeout(() => renderPharmacyMap(user.lat || 6.9271, user.lng || 79.8612), 200);
}

// ===== SEND MEDICINE REQUEST =====
function sendMedicineRequest() {
  const user = GM_Auth.getUser();
  if (!user) { showToast('Please login first', 'error'); return; }

  const medName = document.getElementById('med-name').value.trim();
  if (!medName) { showToast('Please enter a medicine name', 'error'); return; }

  const qty = parseInt(document.getElementById('med-qty').value) || 1;
  const urgency = document.getElementById('med-urgency').value;
  const notes = document.getElementById('med-notes').value.trim();
  const lat = window._userLat || user.lat || 6.9271;
  const lng = window._userLng || user.lng || 79.8612;

  const req = GM_DB.createRequest({ userId: user.id, medicineName: medName, quantity: qty, urgency, notes, userLat: lat, userLng: lng });
  activeRequestId = req.id;

  // Show tracker
  const tracker = document.getElementById('active-request-tracker');
  tracker.classList.remove('hidden');
  document.getElementById('tracker-med-name').textContent = `💊 ${medName} × ${qty}`;
  document.getElementById('response-list').innerHTML = '';

  // Reset rings
  ['10','20','30'].forEach(r => {
    const ring = document.getElementById(`ring-${r}`);
    ring.className = 'radius-ring';
    document.getElementById(`ring-${r}-status`).textContent = 'Waiting';
  });

  // Start radius 10km
  startRadiusSearch(req.id, lat, lng, 10);

  // Publish to Firebase
  GM_Firebase.publishRequest(req.id, { medName, qty, urgency, lat, lng, status: 'searching' });

  showToast(`🔍 Searching for ${medName} within 10km...`, 'info');

  // Listen for responses
  listenForResponses(req.id);
}

function startRadiusSearch(requestId, lat, lng, radiusKm) {
  const ringId = `ring-${radiusKm}`;
  const ring = document.getElementById(ringId);
  if (ring) {
    ring.className = 'radius-ring active';
    document.getElementById(`${ringId}-status`).textContent = 'Searching...';
  }

  const pharmacies = GM_DB.getPharmaciesInRadius(lat, lng, radiusKm);
  // Exclude pharmacies already notified for smaller radii
  const alreadyNotified = GM_DB.query(
    "SELECT pharmacy_id FROM request_notifications WHERE request_id=?", [requestId]
  ).map(n => n.pharmacy_id);

  const newPharmacies = pharmacies.filter(p => !alreadyNotified.includes(p.id));

  if (newPharmacies.length === 0) {
    if (ring) {
      ring.className = 'radius-ring failed';
      document.getElementById(`${ringId}-status`).textContent = 'No pharmacies found';
    }
    showToast(`No pharmacies in ${radiusKm}km range`, 'warning');
    if (radiusKm < 30) {
      setTimeout(() => {
        showToast(`Expanding search to ${radiusKm + 10}km...`, 'info');
        startRadiusSearch(requestId, lat, lng, radiusKm + 10);
      }, 2000);
    } else {
      showToast('😔 No pharmacies found in 30km. Try again later.', 'error');
    }
    return;
  }

  showToast(`📡 Notifying ${newPharmacies.length} pharmacies within ${radiusKm}km...`, 'info');

  // Notify all pharmacies in this radius
  newPharmacies.forEach(p => {
    GM_DB.sendNotificationToPharmacy(requestId, p.id, radiusKm);
    // Notify via Firebase
    GM_Firebase.publishPharmacyNotification(p.id, {
      requestId,
      pharmacyId: p.id,
      medicineName: document.getElementById('med-name').value,
      radiusRing: radiusKm,
      distance: p.distance.toFixed(1)
    });
    // Simulate pharmacy notification appearing
    simulatePharmacyNotification(p, requestId, radiusKm);
  });

  // Set auto-expand timer (45 seconds if no response from this ring)
  clearTimeout(radiusExpansionTimers[requestId]);
  if (radiusKm < 30) {
    radiusExpansionTimers[requestId] = setTimeout(() => {
      const pendingCount = GM_DB.queryOne(
        "SELECT COUNT(*) as c FROM request_notifications WHERE request_id=? AND radius_ring=? AND status='pending'",
        [requestId, radiusKm]
      );
      if (pendingCount && pendingCount.c > 0) {
        if (ring) {
          ring.className = 'radius-ring failed';
          document.getElementById(`${ringId}-status`).textContent = 'No response';
        }
        showToast(`⏰ Pharmacies in ${radiusKm}km didn't respond. Expanding to ${radiusKm + 10}km...`, 'warning');
        startRadiusSearch(requestId, lat, lng, radiusKm + 10);
      }
    }, 45000); // 45 seconds
  }
}

function simulatePharmacyNotification(pharmacy, requestId, radiusKm) {
  // In real app this is handled by Firebase push notifications
  // Here we dispatch local event for pharmacy dashboard
  GM_Firebase.dispatchLocalEvent('gm_pharmacy_notif', {
    pharmacyId: pharmacy.id,
    notifData: { requestId, pharmacyId: pharmacy.id, distance: pharmacy.distance, radiusKm }
  });
}

function listenForResponses(requestId) {
  // Poll the database every 3 seconds for new responses
  const pollInterval = setInterval(() => {
    if (!activeRequestId || activeRequestId !== requestId) {
      clearInterval(pollInterval);
      return;
    }
    const notifications = GM_DB.getRequestNotifications(requestId);
    const responded = notifications.filter(n => n.status === 'responded');
    responded.forEach(n => renderPharmacyResponse(n));

    const req = GM_DB.queryOne("SELECT * FROM medicine_requests WHERE id=?", [requestId]);
    if (req && req.status === 'responded') {
      clearInterval(pollInterval);
    }
  }, 3000);

  // Also listen via Firebase events
  window.addEventListener('gm_response_update', (e) => {
    if (e.detail && e.detail.requestId == requestId) {
      const notifications = GM_DB.getRequestNotifications(requestId);
      notifications.filter(n => n.status === 'responded').forEach(n => renderPharmacyResponse(n));
    }
  });
}

const renderedResponses = new Set();
function renderPharmacyResponse(notif) {
  if (renderedResponses.has(notif.id)) return;
  renderedResponses.add(notif.id);

  const list = document.getElementById('response-list');
  const icons = { available: '✅', partial: '⚠️', unavailable: '❌' };
  const labels = { available: 'Fully Available', partial: 'Partially Available', unavailable: 'Not Available' };

  const item = document.createElement('div');
  item.className = `response-item ${notif.response_type}`;
  item.innerHTML = `
    <div class="resp-icon">${icons[notif.response_type] || '📬'}</div>
    <div>
      <div class="resp-pharmacy">${notif.pharmacy_name}</div>
      <div class="resp-detail">${labels[notif.response_type]}${notif.available_qty ? ` · ${notif.available_qty} units` : ''}</div>
      ${notif.price ? `<div class="resp-detail">💰 LKR ${parseFloat(notif.price).toFixed(2)}</div>` : ''}
      ${notif.message ? `<div class="resp-detail">💬 ${notif.message}</div>` : ''}
      <div class="resp-distance">📍 ${notif.pharmacy_address || ''} · ${parseFloat(notif.radius_ring).toFixed(0)}km ring</div>
      ${notif.response_type !== 'unavailable' ? `<button class="btn-confirm" onclick="confirmPharmacy(${notif.id})">✔ Confirm This Pharmacy</button>` : ''}
    </div>
  `;
  list.prepend(item);

  // Update ring status
  const ringEl = document.getElementById(`ring-${notif.radius_ring}`);
  if (ringEl && notif.response_type !== 'unavailable') {
    ringEl.className = 'radius-ring done';
    document.getElementById(`ring-${notif.radius_ring}-status`).textContent = 'Response received!';
  }

  if (notif.response_type !== 'unavailable') {
    showToast(`🏪 ${notif.pharmacy_name} responded: ${labels[notif.response_type]}`, 'success');
  }
}

function confirmPharmacy(notifId) {
  GM_DB.run("UPDATE medicine_requests SET status='fulfilled', updated_at=datetime('now') WHERE id=?", [activeRequestId]);
  showToast('✅ Pharmacy confirmed! Head over to pick up your medicine.', 'success');
  loadMyRequests(GM_Auth.getUser().id);
  clearTimeout(radiusExpansionTimers[activeRequestId]);
}

// ===== MY REQUESTS =====
function loadMyRequests(userId) {
  const list = document.getElementById('requests-list');
  if (!list) return;
  const requests = GM_DB.getUserRequests(userId);

  if (requests.length === 0) {
    list.innerHTML = `<div class="empty-state"><div class="empty-icon">📋</div><h3>No requests yet</h3><p>Search for a medicine to get started</p></div>`;
    return;
  }

  list.innerHTML = requests.map(r => `
    <div class="request-card">
      <div class="req-card-header">
        <div class="req-med-name">💊 ${r.medicine_name}</div>
        <span class="req-status ${r.status}">${r.status}</span>
      </div>
      <div class="req-meta">Qty: ${r.quantity} · ${r.urgency} · ${new Date(r.created_at).toLocaleDateString()}</div>
      ${r.notes ? `<div class="req-meta">📝 ${r.notes}</div>` : ''}
      <div class="req-distance">🔍 Last searched: ${r.current_radius}km radius</div>
      ${r.available_count > 0 ? `<div class="req-distance" style="color:var(--success)">✅ ${r.available_count} pharmacy responded available</div>` : ''}
    </div>
  `).join('');
}

// ===== PROFILE =====
function loadUserProfile(user) {
  const infoEl = document.getElementById('profile-info');
  const avatarEl = document.getElementById('profile-avatar');
  if (!infoEl) return;
  if (avatarEl) avatarEl.textContent = (user.fname || 'U')[0].toUpperCase();
  infoEl.innerHTML = `
    <div class="form-row">
      <div class="form-group"><label>First Name</label><input type="text" id="prof-fname" value="${user.fname || ''}"/></div>
      <div class="form-group"><label>Last Name</label><input type="text" id="prof-lname" value="${user.lname || ''}"/></div>
    </div>
    <div class="form-group"><label>Email</label><input type="email" value="${user.email}" disabled style="opacity:0.6"/></div>
    <div class="form-group"><label>Phone</label><input type="tel" id="prof-phone" value="${user.phone || ''}"/></div>
    <div class="form-group">
      <label>Location <span class="location-btn" onclick="getUserLocation('user-dashboard')">📍 Update GPS</span></label>
      <input type="text" id="prof-location" value="${user.location_text || ''}"/>
    </div>
  `;
}

function saveProfile() {
  const user = GM_Auth.getUser();
  GM_DB.updateUser(user.id, {
    fname: document.getElementById('prof-fname').value,
    lname: document.getElementById('prof-lname').value,
    phone: document.getElementById('prof-phone').value,
    locationText: document.getElementById('prof-location').value,
    lat: window._userLat || user.lat,
    lng: window._userLng || user.lng
  });
  showToast('Profile updated ✓', 'success');
}

// ===== TAB SWITCHING =====
function switchTab(tabId, navId) {
  document.querySelectorAll('#page-user-dashboard .tab-content').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('#page-user-dashboard .nav-item').forEach(n => n.classList.remove('active'));
  document.getElementById(tabId).classList.add('active');
  const user = GM_Auth.getUser();
  if (tabId === 'tab-my-requests' && user) loadMyRequests(user.id);
  if (tabId === 'tab-map' && user) renderPharmacyMap(window._userLat || user.lat || 6.9271, window._userLng || user.lng || 79.8612);
  // Set nav active
  const items = document.querySelectorAll('#page-user-dashboard .nav-item');
  const idx = { 'tab-search': 0, 'tab-my-requests': 1, 'tab-map': 2, 'tab-profile': 3 }[tabId];
  if (items[idx]) items[idx].classList.add('active');
}
