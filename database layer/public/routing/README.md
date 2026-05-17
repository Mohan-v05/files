# ⚕ GetMed — Medicine Finder Web App

Connect users with nearby pharmacies in real-time using expanding radius search rings.

## 🚀 Quick Start

1. Open `index.html` in a modern browser (Chrome/Firefox/Edge)
2. Demo accounts ready to use:
   - **User:** `kamal@demo.com` / `demo123`
   - **Pharmacy:** `city@demo.com` / `city123`

## 📁 Project Structure

```
getmed/
├── index.html              # Single-page app entry
├── css/
│   └── main.css            # Full design system
├── js/
│   ├── db.js               # SQLite (sql.js) database layer
│   ├── firebase-config.js  # Firebase Realtime DB config
│   ├── auth.js             # Login / Register / GPS
│   ├── app.js              # User dashboard + request logic
│   ├── pharmacy.js         # Pharmacy dashboard logic
│   ├── map.js              # Canvas map renderer
│   ├── notifications.js    # Toast + browser notifications
│   └── main.js             # App init + routing
└── README.md
```

## 🔥 Firebase Setup (Real-Time Mode)

1. Go to https://console.firebase.google.com
2. Create a new project → Enable Realtime Database
3. Copy your config into `js/firebase-config.js`:
   ```js
   const firebaseConfig = {
     apiKey: "...",
     databaseURL: "https://YOUR_PROJECT-default-rtdb.firebaseio.com",
     // ...
   };
   ```
4. Set Realtime Database rules:
   ```json
   { "rules": { ".read": true, ".write": true } }
   ```
   (Use proper auth rules in production)

## 🗄️ Database (SQLite via sql.js)

- Runs entirely in the browser using WebAssembly
- Data persists via `localStorage` (base64 encoded SQLite file)
- Tables: `users`, `pharmacies`, `medicine_requests`, `request_notifications`, `inventory`
- Auto-seeded with 6 demo pharmacies around Colombo

## 📡 How Radius Search Works

```
User requests medicine
        ↓
Notify pharmacies within 10km
        ↓
Wait 45 seconds for response
        ↓ (if no response or all declined)
Expand to 20km ring
        ↓
Wait 45 seconds
        ↓ (if no response)
Expand to 30km ring
        ↓
Pharmacies can respond: Available / Partial / Unavailable
        ↓
User gets notified → Confirms pharmacy
```

## 📱 Mobile Migration

This app is designed mobile-first and ready to convert to:
- **React Native** — replace HTML with RN components
- **Capacitor** — wrap as-is into an APK/IPA
- **PWA** — add `manifest.json` + service worker for install

## 🌟 Features

| Feature | Status |
|---------|--------|
| User registration + GPS | ✅ |
| Pharmacy registration | ✅ |
| SQLite database | ✅ |
| Real-time notifications | ✅ (Firebase or simulated) |
| 10→20→30km radius search | ✅ |
| Partial availability | ✅ |
| Pharmacy inventory | ✅ |
| Canvas map view | ✅ |
| Browser push notifications | ✅ |
| Pharmacy open/closed toggle | ✅ |
| Request history | ✅ |
| Demo accounts | ✅ |

## 🔒 Production Checklist

- [ ] Hash passwords (bcrypt)
- [ ] Add proper Firebase security rules
- [ ] Migrate to a proper backend (Node.js/Express + PostgreSQL)
- [ ] Add SSL/HTTPS
- [ ] Rate limiting for API
- [ ] Email verification
- [ ] SMS notifications via Twilio
