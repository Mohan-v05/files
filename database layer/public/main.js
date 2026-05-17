// ===== MAIN APP INIT =====
let dbReady = false;

async function initApp() {
  // Show loading state
  document.body.style.opacity = '0';

  try {
    await GM_DB.init();
    dbReady = true;
    console.log('[GetMed] Database ready');
  } catch(e) {
    console.error('[GetMed] DB init error:', e);
    showToast('Database error. Please refresh.', 'error');
  }

  GM_Firebase.init();

  // Animate landing stats
  animateLandingStats();

  // Check for existing session
  const session = GM_Auth.getSession();
  if (session && session.user) {
    if (session.type === 'pharmacy') {
      loadPharmacyDashboard(session.user);
      showPage('page-pharmacy-dashboard');
    } else {
      loadUserDashboard(session.user);
      showPage('page-user-dashboard');
    }
  } else {
    showPage('page-landing');
  }

  document.body.style.transition = 'opacity 0.4s ease';
  document.body.style.opacity = '1';

  // Demo tip
  setTimeout(() => {
    if (!GM_Auth.isLoggedIn()) {
      showToast('👋 Demo: Use kamal@demo.com / demo123 to login', 'info');
    }
  }, 1500);
}

// ===== PAGE NAVIGATION =====
function showPage(pageId) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  const page = document.getElementById(pageId);
  if (page) {
    page.classList.add('active');
    window.scrollTo(0, 0);
  }
}

// ===== SIDEBAR TOGGLE (mobile) =====
function toggleSidebar() {
  const activeDash = document.querySelector('.page.active .sidebar');
  if (activeDash) activeDash.classList.toggle('open');
}

// Close sidebar on nav click (mobile)
document.addEventListener('click', (e) => {
  if (e.target.closest('.nav-item')) {
    document.querySelectorAll('.sidebar').forEach(s => s.classList.remove('open'));
  }
});

// ===== LANDING STATS COUNTER ANIMATION =====
function animateLandingStats() {
  if (!dbReady) return;
  const stats = GM_DB.getStats();
  const targets = {
    's-users': stats.users,
    's-pharm': stats.pharmacies,
    's-req': stats.requests
  };

  Object.entries(targets).forEach(([id, target]) => {
    const el = document.getElementById(id);
    if (!el) return;
    let current = 0;
    const increment = Math.ceil(target / 30);
    const interval = setInterval(() => {
      current = Math.min(current + increment, target);
      el.textContent = current.toLocaleString();
      if (current >= target) clearInterval(interval);
    }, 50);
  });
}

// ===== KEYBOARD SHORTCUTS =====
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal:not(.hidden)').forEach(m => m.classList.add('hidden'));
  }
  if (e.key === 'Enter' && document.getElementById('page-login').classList.contains('active')) {
    handleLogin();
  }
});

// ===== CLOSE MODAL ON BACKDROP CLICK =====
document.addEventListener('click', (e) => {
  if (e.target.classList.contains('modal')) {
    e.target.classList.add('hidden');
  }
});

// ===== START =====
document.addEventListener('DOMContentLoaded', initApp);
