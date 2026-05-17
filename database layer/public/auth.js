// ===== AUTH MODULE =====
window.GM_Auth = (function() {
  const SESSION_KEY = 'getmed_session';
  let currentUser = null;
  let currentType = null; // 'user' | 'pharmacy'

  function getSession() {
    const s = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY);
    if (s) {
      const parsed = JSON.parse(s);
      currentUser = parsed.user;
      currentType = parsed.type;
      return parsed;
    }
    return null;
  }

  function setSession(user, type, remember = false) {
    const session = { user, type, loginAt: Date.now() };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    if (remember) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    currentUser = user;
    currentType = type;
  }

  function clearSession() {
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SESSION_KEY);
    currentUser = null;
    currentType = null;
  }

  function isLoggedIn() { return !!getSession(); }
  function getUser() { getSession(); return currentUser; }
  function getType() { getSession(); return currentType; }

  return { getSession, setSession, clearSession, isLoggedIn, getUser, getType };
})();

// ===== LOGIN TAB SWITCH =====
let loginType = 'user';
function switchLoginTab(type, btn) {
  loginType = type;
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
}

// ===== HANDLE LOGIN =====
function handleLogin() {
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  const errEl = document.getElementById('login-error');
  errEl.textContent = '';

  if (!email || !password) { errEl.textContent = 'Please fill all fields'; return; }

  const user = GM_DB.loginUser(email, password, loginType);
  if (!user) { errEl.textContent = 'Invalid email or password'; return; }

  GM_Auth.setSession(user, loginType);
  showToast(`Welcome back, ${user.fname || user.name}!`, 'success');

  if (loginType === 'pharmacy') {
    loadPharmacyDashboard(user);
    showPage('page-pharmacy-dashboard');
  } else {
    loadUserDashboard(user);
    showPage('page-user-dashboard');
  }
}

// ===== HANDLE REGISTER USER =====
function handleRegisterUser() {
  const data = {
    fname: document.getElementById('reg-fname').value.trim(),
    lname: document.getElementById('reg-lname').value.trim(),
    email: document.getElementById('reg-email').value.trim(),
    phone: document.getElementById('reg-phone').value.trim(),
    password: document.getElementById('reg-password').value,
    lat: parseFloat(document.getElementById('reg-lat').value) || 0,
    lng: parseFloat(document.getElementById('reg-lng').value) || 0,
    locationText: document.getElementById('reg-location-text').value
  };
  const errEl = document.getElementById('reg-error');
  errEl.textContent = '';

  if (!data.fname || !data.email || !data.password) { errEl.textContent = 'Please fill all required fields'; return; }
  if (data.password.length < 6) { errEl.textContent = 'Password must be at least 6 characters'; return; }

  const result = GM_DB.registerUser(data);
  if (result.error) { errEl.textContent = result.error; return; }

  GM_Auth.setSession(result, 'user');
  showToast('Account created! Welcome to GetMed 🎉', 'success');
  loadUserDashboard(result);
  showPage('page-user-dashboard');
}

// ===== HANDLE REGISTER PHARMACY =====
function handleRegisterPharmacy() {
  const data = {
    name: document.getElementById('ph-name').value.trim(),
    owner: document.getElementById('ph-owner').value.trim(),
    regNo: document.getElementById('ph-reg').value.trim(),
    email: document.getElementById('ph-email').value.trim(),
    phone: document.getElementById('ph-phone').value.trim(),
    password: document.getElementById('ph-password').value,
    lat: parseFloat(document.getElementById('ph-lat').value) || 0,
    lng: parseFloat(document.getElementById('ph-lng').value) || 0,
    address: document.getElementById('ph-address').value.trim(),
    openTime: document.getElementById('ph-open').value,
    closeTime: document.getElementById('ph-close').value
  };
  const errEl = document.getElementById('ph-reg-error');
  errEl.textContent = '';

  if (!data.name || !data.email || !data.password) { errEl.textContent = 'Please fill all required fields'; return; }
  if (!data.lat || !data.lng) { errEl.textContent = 'Please detect your pharmacy GPS location'; return; }
  if (data.password.length < 6) { errEl.textContent = 'Password must be at least 6 characters'; return; }

  const result = GM_DB.registerPharmacy(data);
  if (result.error) { errEl.textContent = result.error; return; }

  GM_Auth.setSession(result, 'pharmacy');
  showToast('Pharmacy registered! Welcome to GetMed 🏪', 'success');
  loadPharmacyDashboard(result);
  showPage('page-pharmacy-dashboard');
}

// ===== LOGOUT =====
function logout() {
  GM_Auth.clearSession();
  showPage('page-landing');
  showToast('Signed out successfully', 'info');
}

// ===== GPS =====
function getUserLocation(context) {
  if (!navigator.geolocation) {
    showToast('Geolocation not supported by your browser', 'error');
    return;
  }
  showToast('📍 Detecting your location...', 'info');
  navigator.geolocation.getCurrentPosition(
    pos => {
      const { latitude: lat, longitude: lng } = pos.coords;
      const text = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
      if (context === 'reg') {
        document.getElementById('reg-lat').value = lat;
        document.getElementById('reg-lng').value = lng;
        document.getElementById('reg-location-text').value = text;
        reverseGeocode(lat, lng, 'reg-location-text');
      } else if (context === 'ph') {
        document.getElementById('ph-lat').value = lat;
        document.getElementById('ph-lng').value = lng;
        document.getElementById('ph-location-text').value = text;
        reverseGeocode(lat, lng, 'ph-location-text');
      } else if (context === 'user-dashboard') {
        window._userLat = lat;
        window._userLng = lng;
        const el = document.getElementById('user-location-display');
        if (el) { el.textContent = `📍 ${text}`; reverseGeocode(lat, lng, null, el); }
      }
      showToast('📍 Location detected!', 'success');
    },
    err => {
      // Fallback to Colombo for demo
      const lat = 6.9271, lng = 79.8612;
      window._userLat = lat; window._userLng = lng;
      if (context === 'reg') {
        document.getElementById('reg-lat').value = lat;
        document.getElementById('reg-lng').value = lng;
        document.getElementById('reg-location-text').value = 'Colombo, Sri Lanka (demo)';
      } else if (context === 'ph') {
        document.getElementById('ph-lat').value = lat;
        document.getElementById('ph-lng').value = lng;
        document.getElementById('ph-location-text').value = 'Colombo, Sri Lanka (demo)';
      } else if (context === 'user-dashboard') {
        const el = document.getElementById('user-location-display');
        if (el) el.textContent = '📍 Colombo, Sri Lanka (demo location)';
      }
      showToast('Using demo location (GPS unavailable)', 'warning');
    },
    { timeout: 8000, enableHighAccuracy: true }
  );
}

function reverseGeocode(lat, lng, inputId, el) {
  fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`)
    .then(r => r.json())
    .then(data => {
      const addr = data.display_name ? data.display_name.split(',').slice(0,3).join(', ') : `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
      if (inputId) document.getElementById(inputId).value = addr;
      if (el) el.textContent = `📍 ${addr}`;
    })
    .catch(() => {});
}
