// ===== PHARMACY MODULE =====
let currentPharmacy = null;
let pendingRequestCount = 0;
let respondingNotifId = null;
let selectedResponseType = null;
let pharmPollInterval = null;

// ===== LOAD PHARMACY DASHBOARD =====
function loadPharmacyDashboard(pharmacy) {
  currentPharmacy = pharmacy;

  // Set status toggle
  const toggle = document.getElementById('pharmacy-online-toggle');
  if (toggle) toggle.checked = !!pharmacy.is_online;
  const statusText = document.getElementById('pharmacy-status-text');
  if (statusText) statusText.textContent = pharmacy.is_online ? 'Open' : 'Closed';

  // Load all tabs
  loadPharmacyProfile(pharmacy);
  loadInventory(pharmacy.id);
  loadIncomingRequests(pharmacy.id);
  loadPharmacyHistory(pharmacy.id);

  // Start real-time polling
  startPharmacyPolling(pharmacy.id);

  // Listen for Firebase notifications
  window.addEventListener('gm_pharmacy_notif', (e) => {
    if (e.detail && e.detail.pharmacyId == pharmacy.id) {
      loadIncomingRequests(pharmacy.id);
      showNotificationAlert(e.detail.notifData);
    }
  });
}

function startPharmacyPolling(pharmacyId) {
  clearInterval(pharmPollInterval);
  pharmPollInterval = setInterval(() => {
    loadIncomingRequests(pharmacyId);
  }, 5000); // Poll every 5 seconds
}

// ===== INCOMING REQUESTS =====
function loadIncomingRequests(pharmacyId) {
  const requests = GM_DB.getPharmacyRequests(pharmacyId);
  const container = document.getElementById('incoming-requests-list');
  const emptyEl = document.getElementById('no-requests');
  const badge = document.getElementById('req-badge');

  pendingRequestCount = requests.length;
  if (badge) badge.textContent = pendingRequestCount > 0 ? pendingRequestCount : '';

  if (!container) return;

  if (requests.length === 0) {
    container.innerHTML = '';
    if (emptyEl) emptyEl.style.display = 'block';
    return;
  }
  if (emptyEl) emptyEl.style.display = 'none';

  container.innerHTML = requests.map(r => {
    const dist = GM_DB.haversine(pharmacyId, 0, r.user_lat, r.user_lng);
    const userDist = currentPharmacy ?
      GM_DB.haversine(currentPharmacy.lat, currentPharmacy.lng, r.user_lat || 6.9271, r.user_lng || 79.8612).toFixed(1)
      : '?';
    const elapsed = Math.floor((Date.now() - new Date(r.sent_at).getTime()) / 60000);

    return `
    <div class="incoming-req-card request-card">
      <div class="req-card-header">
        <div>
          <div class="req-med-name">💊 ${r.medicine_name}</div>
          <div style="display:flex;gap:6px;margin-top:6px">
            <span class="req-urgency ${r.urgency}">${r.urgency.toUpperCase()}</span>
            <span class="req-ring-badge">📡 ${r.radius_ring}km ring</span>
          </div>
        </div>
        <div style="text-align:right;font-size:0.8rem;color:var(--gray-500)">
          ${elapsed < 1 ? 'Just now' : `${elapsed}m ago`}
        </div>
      </div>
      <div class="req-meta" style="margin-top:10px">
        <span>📦 Qty needed: <strong>${r.quantity}</strong></span>
        &nbsp;·&nbsp;
        <span>📍 ~${userDist} km from you</span>
      </div>
      ${r.notes ? `<div class="req-meta">📝 ${r.notes}</div>` : ''}
      <div class="req-meta">👤 ${r.fname} ${r.lname} · ${r.phone || 'No phone'}</div>
      <div class="req-card-actions">
        <button class="btn-respond" onclick="openRespondModal(${r.id}, '${r.medicine_name.replace(/'/g,"\\'")}', ${r.quantity})">
          📬 Respond
        </button>
        <button class="btn-decline" onclick="declineRequest(${r.id})">✗ Decline</button>
      </div>
    </div>
  `}).join('');
}

// ===== RESPOND MODAL =====
function openRespondModal(notifId, medName, qty) {
  respondingNotifId = notifId;
  selectedResponseType = null;
  document.getElementById('respond-request-summary').innerHTML = `
    <strong>💊 ${medName}</strong> × ${qty} units<br>
    <small>Choose availability status below</small>
  `;
  document.getElementById('respond-message').value = '';
  document.getElementById('respond-price').value = '';
  document.getElementById('partial-qty').value = '';
  document.getElementById('current-request-id').value = notifId;
  document.getElementById('partial-qty-section').classList.add('hidden');
  document.querySelectorAll('.respond-option').forEach(o => o.classList.remove('selected'));

  // Auto-fill price from inventory
  const inv = GM_DB.queryOne("SELECT price FROM inventory WHERE pharmacy_id=? AND medicine_name LIKE ?",
    [currentPharmacy.id, `%${medName.split(' ')[0]}%`]);
  if (inv) document.getElementById('respond-price').value = (inv.price * qty).toFixed(2);

  document.getElementById('respond-modal').classList.remove('hidden');
}

function hideRespondModal() {
  document.getElementById('respond-modal').classList.add('hidden');
  respondingNotifId = null;
  selectedResponseType = null;
}

function selectResponse(type) {
  selectedResponseType = type;
  document.querySelectorAll('.respond-option').forEach(o => o.classList.remove('selected'));
  event.currentTarget.classList.add('selected');
  const partialSection = document.getElementById('partial-qty-section');
  partialSection.classList.toggle('hidden', type !== 'partial');
}

function submitResponse() {
  if (!selectedResponseType) { showToast('Please select availability status', 'error'); return; }
  if (!respondingNotifId) return;

  const availableQty = selectedResponseType === 'partial' ? parseInt(document.getElementById('partial-qty').value) || 0 : null;
  const price = parseFloat(document.getElementById('respond-price').value) || null;
  const message = document.getElementById('respond-message').value.trim();

  GM_DB.respondToRequest(respondingNotifId, selectedResponseType, availableQty, price, message);

  // Get request info to notify user
  const notif = GM_DB.queryOne("SELECT * FROM request_notifications WHERE id=?", [respondingNotifId]);
  if (notif) {
    GM_Firebase.notifyPharmacyResponse(notif.request_id, notif.pharmacy_id, {
      responseType: selectedResponseType, availableQty, price, message,
      pharmacyName: currentPharmacy.name
    });
  }

  const labels = { available: 'Available ✅', partial: 'Partially Available ⚠️', unavailable: 'Not Available ❌' };
  showToast(`Response sent: ${labels[selectedResponseType]}`, 'success');
  hideRespondModal();
  loadIncomingRequests(currentPharmacy.id);
  loadPharmacyHistory(currentPharmacy.id);
}

function declineRequest(notifId) {
  GM_DB.respondToRequest(notifId, 'unavailable', null, null, 'Declined by pharmacy');
  GM_Firebase.dispatchLocalEvent('gm_response_update', {
    requestId: GM_DB.queryOne("SELECT request_id FROM request_notifications WHERE id=?", [notifId])?.request_id,
    response: { responseType: 'unavailable' }
  });
  showToast('Request declined', 'info');
  loadIncomingRequests(currentPharmacy.id);
}

// ===== INVENTORY =====
function loadInventory(pharmacyId) {
  const items = GM_DB.getInventory(pharmacyId);
  const grid = document.getElementById('inventory-list');
  if (!grid) return;

  if (items.length === 0) {
    grid.innerHTML = `<div class="empty-state"><div class="empty-icon">📦</div><h3>No inventory yet</h3><p>Add medicines to your inventory</p></div>`;
    return;
  }

  grid.innerHTML = items.map(item => `
    <div class="inv-card ${item.quantity < 20 ? 'inv-low' : ''}">
      <div class="inv-med-name">${item.medicine_name}</div>
      ${item.generic_name ? `<div class="inv-generic">${item.generic_name}</div>` : ''}
      <div class="inv-qty">
        <div>
          <div class="qty-badge">${item.quantity}</div>
          <div class="qty-label">units</div>
        </div>
        ${item.quantity < 20 ? '<span style="font-size:0.75rem;color:var(--warning);font-weight:700">⚠ Low stock</span>' : ''}
      </div>
      <div class="inv-price">LKR ${parseFloat(item.price).toFixed(2)} / unit</div>
      <div class="inv-actions">
        <button class="btn-edit" onclick="editInventoryItem(${item.id}, ${item.quantity}, ${item.price})">Edit</button>
        <button class="btn-del" onclick="removeInventoryItem(${item.id})">🗑</button>
      </div>
    </div>
  `).join('');
}

function showAddInventory() {
  document.getElementById('add-inventory-form').classList.remove('hidden');
}
function hideAddInventory() {
  document.getElementById('add-inventory-form').classList.add('hidden');
}
function addInventoryItem() {
  const name = document.getElementById('inv-med-name').value.trim();
  if (!name) { showToast('Please enter medicine name', 'error'); return; }
  GM_DB.addInventoryItem(currentPharmacy.id, {
    medicineName: name,
    genericName: document.getElementById('inv-generic').value.trim(),
    quantity: parseInt(document.getElementById('inv-qty').value) || 0,
    price: parseFloat(document.getElementById('inv-price').value) || 0
  });
  hideAddInventory();
  loadInventory(currentPharmacy.id);
  showToast('Medicine added to inventory ✓', 'success');
  document.getElementById('inv-med-name').value = '';
  document.getElementById('inv-qty').value = '';
  document.getElementById('inv-price').value = '';
  document.getElementById('inv-generic').value = '';
}
function removeInventoryItem(id) {
  if (!confirm('Remove this medicine from inventory?')) return;
  GM_DB.deleteInventoryItem(id);
  loadInventory(currentPharmacy.id);
  showToast('Medicine removed', 'info');
}
function editInventoryItem(id, qty, price) {
  const newQty = prompt('Update quantity:', qty);
  if (newQty === null) return;
  const newPrice = prompt('Update price (LKR):', price);
  if (newPrice === null) return;
  GM_DB.updateInventoryItem(id, parseInt(newQty), parseFloat(newPrice));
  loadInventory(currentPharmacy.id);
  showToast('Inventory updated ✓', 'success');
}

// ===== HISTORY =====
function loadPharmacyHistory(pharmacyId) {
  const history = GM_DB.getPharmacyHistory(pharmacyId);
  const list = document.getElementById('history-list');
  const statsEl = document.getElementById('history-stats');

  if (statsEl) {
    const total = history.length;
    const fulfilled = history.filter(h => h.response_type === 'available' || h.response_type === 'partial').length;
    statsEl.innerHTML = `
      <div class="stat-card"><div class="stat-card-n">${total}</div><div class="stat-card-l">Total Responses</div></div>
      <div class="stat-card"><div class="stat-card-n" style="color:var(--success)">${fulfilled}</div><div class="stat-card-l">Fulfilled</div></div>
      <div class="stat-card"><div class="stat-card-n" style="color:var(--danger)">${total - fulfilled}</div><div class="stat-card-l">Declined</div></div>
      <div class="stat-card"><div class="stat-card-n">${total ? Math.round(fulfilled/total*100) : 0}%</div><div class="stat-card-l">Success Rate</div></div>
    `;
  }

  if (!list) return;
  if (history.length === 0) {
    list.innerHTML = `<div class="empty-state"><div class="empty-icon">📊</div><h3>No history yet</h3></div>`;
    return;
  }

  const icons = { available: '✅', partial: '⚠️', unavailable: '❌' };
  list.innerHTML = history.map(h => `
    <div class="request-card">
      <div class="req-card-header">
        <div class="req-med-name">💊 ${h.medicine_name}</div>
        <span class="req-status ${h.response_type === 'available' ? 'fulfilled' : h.response_type === 'partial' ? 'active' : 'cancelled'}">
          ${icons[h.response_type] || ''} ${h.response_type}
        </span>
      </div>
      <div class="req-meta">Qty: ${h.quantity} · ${h.fname} ${h.lname}</div>
      <div class="req-meta">${new Date(h.sent_at).toLocaleString()}</div>
      ${h.price ? `<div class="req-meta">💰 LKR ${parseFloat(h.price).toFixed(2)}</div>` : ''}
    </div>
  `).join('');
}

// ===== PHARMACY PROFILE =====
function loadPharmacyProfile(pharmacy) {
  const el = document.getElementById('ph-profile-info');
  if (!el) return;
  el.innerHTML = `
    <div class="form-group"><label>Pharmacy Name</label><input type="text" id="phprof-name" value="${pharmacy.name || ''}"/></div>
    <div class="form-group"><label>Owner</label><input type="text" id="phprof-owner" value="${pharmacy.owner || ''}"/></div>
    <div class="form-group"><label>Email</label><input type="email" value="${pharmacy.email}" disabled style="opacity:0.6"/></div>
    <div class="form-group"><label>Phone</label><input type="tel" id="phprof-phone" value="${pharmacy.phone || ''}"/></div>
    <div class="form-group"><label>Address</label><input type="text" id="phprof-address" value="${pharmacy.address || ''}"/></div>
    <div class="form-group">
      <label>Operating Hours</label>
      <div class="form-row">
        <input type="time" id="phprof-open" value="${pharmacy.open_time || '08:00'}"/>
        <input type="time" id="phprof-close" value="${pharmacy.close_time || '22:00'}"/>
      </div>
    </div>
    <div class="form-group">
      <label>Location</label>
      <input type="text" value="Lat: ${pharmacy.lat}, Lng: ${pharmacy.lng}" disabled style="opacity:0.6"/>
    </div>
  `;
}

function savePharmacyProfile() {
  GM_DB.updatePharmacy(currentPharmacy.id, {
    name: document.getElementById('phprof-name').value,
    owner: document.getElementById('phprof-owner').value,
    phone: document.getElementById('phprof-phone').value,
    address: document.getElementById('phprof-address').value,
    openTime: document.getElementById('phprof-open').value,
    closeTime: document.getElementById('phprof-close').value
  });
  showToast('Pharmacy profile updated ✓', 'success');
}

// ===== STATUS TOGGLE =====
function togglePharmacyStatus() {
  const isOnline = document.getElementById('pharmacy-online-toggle').checked;
  GM_DB.setPharmacyOnline(currentPharmacy.id, isOnline);
  const statusText = document.getElementById('pharmacy-status-text');
  if (statusText) {
    statusText.textContent = isOnline ? 'Open' : 'Closed';
    statusText.style.color = isOnline ? 'var(--success)' : 'var(--danger)';
  }
  showToast(`Pharmacy status: ${isOnline ? 'Open ✅' : 'Closed 🔴'}`, isOnline ? 'success' : 'warning');
}

// ===== PHARMACY TAB SWITCHING =====
function switchPharmTab(tabId, navId) {
  document.querySelectorAll('#page-pharmacy-dashboard .tab-content').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('#page-pharmacy-dashboard .nav-item').forEach(n => n.classList.remove('active'));
  document.getElementById(tabId).classList.add('active');
  const items = document.querySelectorAll('#page-pharmacy-dashboard .nav-item');
  const idx = { 'ph-tab-requests': 0, 'ph-tab-inventory': 1, 'ph-tab-history': 2, 'ph-tab-ph-profile': 3 }[tabId];
  if (items[idx]) items[idx].classList.add('active');
  if (tabId === 'ph-tab-history') loadPharmacyHistory(currentPharmacy.id);
}

function showNotificationAlert(data) {
  if (document.hidden) {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('GetMed – New Medicine Request', {
        body: `New request in your area`,
        icon: '/favicon.ico'
      });
    }
  }
}
