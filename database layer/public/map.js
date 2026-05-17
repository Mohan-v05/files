// ===== MAP MODULE (Canvas-based, no API key needed) =====
function renderPharmacyMap(userLat, userLng) {
  const canvas = document.getElementById('map-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.offsetWidth || 800;
  const H = 400;
  canvas.width = W;
  canvas.height = H;

  const pharmacies = GM_DB.getAllPharmacies();
  if (!pharmacies.length) return;

  // Calculate bounds
  const allLats = [userLat, ...pharmacies.map(p => p.lat)];
  const allLngs = [userLng, ...pharmacies.map(p => p.lng)];
  const minLat = Math.min(...allLats) - 0.05;
  const maxLat = Math.max(...allLats) + 0.05;
  const minLng = Math.min(...allLngs) - 0.05;
  const maxLng = Math.max(...allLngs) + 0.05;

  const pad = 40;
  const mapW = W - pad * 2;
  const mapH = H - pad * 2;

  function toCanvas(lat, lng) {
    const x = pad + (lng - minLng) / (maxLng - minLng) * mapW;
    const y = pad + (1 - (lat - minLat) / (maxLat - minLat)) * mapH;
    return [x, y];
  }

  // Background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#EEF2F5');
  bg.addColorStop(1, '#E8F4F0');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Grid lines
  ctx.strokeStyle = 'rgba(0,0,0,0.04)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 10; i++) {
    const x = pad + (mapW / 10) * i;
    const y = pad + (mapH / 10) * i;
    ctx.beginPath(); ctx.moveTo(x, pad); ctx.lineTo(x, pad + mapH); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(pad + mapW, y); ctx.stroke();
  }

  // Radius rings around user
  const [ux, uy] = toCanvas(userLat, userLng);
  const kmScale = mapW / ((maxLng - minLng) * 111); // pixels per km approx
  [10, 20, 30].forEach((km, i) => {
    const r = km * kmScale;
    ctx.beginPath();
    ctx.arc(ux, uy, r, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(0,194,168,${0.25 - i * 0.07})`;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = `rgba(0,194,168,0.05)`;
    ctx.fill();
    // Label
    ctx.fillStyle = 'rgba(0,155,135,0.7)';
    ctx.font = '11px DM Sans, sans-serif';
    ctx.fillText(`${km}km`, ux + r - 20, uy - 6);
  });

  // Pharmacy dots
  pharmacies.forEach(p => {
    const [px, py] = toCanvas(p.lat, p.lng);
    const isOpen = p.is_online;
    const dist = GM_DB.haversine(userLat, userLng, p.lat, p.lng);

    // Shadow
    ctx.shadowColor = 'rgba(0,0,0,0.15)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;

    // Dot
    ctx.beginPath();
    ctx.arc(px, py, 10, 0, Math.PI * 2);
    ctx.fillStyle = isOpen ? '#22C55E' : '#EF4444';
    ctx.fill();
    ctx.strokeStyle = 'white';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // Label
    ctx.fillStyle = '#0A1628';
    ctx.font = 'bold 10px DM Sans, sans-serif';
    const nameShort = p.name.length > 14 ? p.name.slice(0, 13) + '…' : p.name;
    const tw = ctx.measureText(nameShort).width;
    const lx = Math.max(pad, Math.min(px - tw / 2, W - pad - tw));
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillRect(lx - 3, py + 13, tw + 6, 16);
    ctx.fillStyle = '#0A1628';
    ctx.fillText(nameShort, lx, py + 25);
    // Distance
    ctx.fillStyle = '#00C2A8';
    ctx.font = '9px DM Sans, sans-serif';
    ctx.fillText(`${dist.toFixed(1)}km`, lx, py + 36);
  });

  // User dot
  const [ux2, uy2] = toCanvas(userLat, userLng);
  ctx.shadowColor = 'rgba(59,130,246,0.5)';
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.arc(ux2, uy2, 14, 0, Math.PI * 2);
  ctx.fillStyle = '#3B82F6';
  ctx.fill();
  ctx.strokeStyle = 'white';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'white';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('YOU', ux2, uy2 + 4);
  ctx.textAlign = 'left';

  // Pharmacy cards below map
  renderPharmacyCards(pharmacies, userLat, userLng);
}

function renderPharmacyCards(pharmacies, userLat, userLng) {
  const grid = document.getElementById('pharmacy-cards-map');
  if (!grid) return;

  const sorted = pharmacies.map(p => ({
    ...p, dist: GM_DB.haversine(userLat, userLng, p.lat, p.lng)
  })).sort((a, b) => a.dist - b.dist);

  grid.innerHTML = sorted.map(p => {
    const now = new Date();
    const [oh, om] = (p.open_time || '08:00').split(':').map(Number);
    const [ch, cm] = (p.close_time || '22:00').split(':').map(Number);
    const h = now.getHours(), m = now.getMinutes();
    const isOpen = p.is_online && (h * 60 + m >= oh * 60 + om) && (h * 60 + m <= ch * 60 + cm);

    return `
    <div class="pharmacy-map-card">
      <div class="pharm-card-name">🏪 ${p.name}</div>
      <div class="pharm-card-meta">
        📍 ${p.address || 'Address not set'}<br>
        📞 ${p.phone || 'N/A'}<br>
        🕐 ${p.open_time} – ${p.close_time}<br>
        📏 ${p.dist.toFixed(2)} km away
      </div>
      <span class="${isOpen ? 'open-badge' : 'open-badge closed-badge'}">${isOpen ? '● Open' : '● Closed'}</span>
    </div>
  `}).join('');
}
