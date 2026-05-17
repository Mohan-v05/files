// ===== FIREBASE CONFIGURATION =====
// Replace with your Firebase project config to enable real-time features
// To get these values: Firebase Console → Project Settings → Your Apps → Web

import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";

window.GM_Firebase = (function() {
  // --- PASTE YOUR FIREBASE CONFIG HERE ---
 const firebaseConfig = {
  apiKey: "AIzaSyBAAS_mKa0irqMriq6KeCdvAN6AjAgYNAc",
  authDomain: "get-med-d99a3.firebaseapp.com",
  databaseURL: "https://get-med-d99a3-default-rtdb.firebaseio.com",
  projectId: "get-med-d99a3",
  storageBucket: "get-med-d99a3.firebasestorage.app",
  messagingSenderId: "88023182628",
  appId: "1:88023182628:web:80cd8201a0a2f05b7797b1",
  measurementId: "G-4HLM9JLWL6"
};
  // ----------------------------------------
// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);

//
  let app = null;
  let realtimeDB = null;
  let initialized = false;

  function init() {
    if (firebaseConfig.apiKey === "YOUR_API_KEY") {
      console.warn('[GetMed Firebase] Using simulation mode (no Firebase config). Real-time features simulated locally.');
      return false;
    }
    try {
      app = firebase.initializeApp(firebaseConfig);
      realtimeDB = firebase.database();
      initialized = true;
      console.log('[GetMed Firebase] Connected to Firebase Realtime Database');
      return true;
    } catch(e) {
      console.warn('[GetMed Firebase] Init failed, using simulation:', e.message);
      return false;
    }
  }

  // ===== REALTIME NOTIFICATIONS =====
  function publishRequest(requestId, data) {
    if (!initialized) return simulatePublish(requestId, data);
    return realtimeDB.ref(`requests/${requestId}`).set({
      ...data,
      timestamp: firebase.database.ServerValue.TIMESTAMP
    });
  }

  function listenToRequest(requestId, callback) {
    if (!initialized) return simulateListen(requestId, callback);
    return realtimeDB.ref(`requests/${requestId}`).on('value', snap => {
      if (snap.val()) callback(snap.val());
    });
  }

  function publishPharmacyNotification(pharmacyId, notifData) {
    if (!initialized) return simulatePharmacyNotif(pharmacyId, notifData);
    const key = realtimeDB.ref(`pharmacy_notifications/${pharmacyId}`).push();
    return key.set({ ...notifData, timestamp: firebase.database.ServerValue.TIMESTAMP });
  }

  function listenToPharmacyNotifications(pharmacyId, callback) {
    if (!initialized) return;
    return realtimeDB.ref(`pharmacy_notifications/${pharmacyId}`)
      .orderByChild('timestamp')
      .limitToLast(20)
      .on('child_added', snap => {
        if (snap.val()) callback(snap.val());
      });
  }

  function publishResponse(requestId, pharmacyId, response) {
    if (!initialized) return;
    return realtimeDB.ref(`responses/${requestId}/${pharmacyId}`).set({
      ...response,
      timestamp: firebase.database.ServerValue.TIMESTAMP
    });
  }

  function listenToResponses(requestId, callback) {
    if (!initialized) return simulateResponseListener(requestId, callback);
    return realtimeDB.ref(`responses/${requestId}`).on('child_added', snap => {
      if (snap.val()) callback(snap.key, snap.val());
    });
  }

  // ===== SIMULATION MODE (when no Firebase config) =====
  // Uses localStorage events to simulate real-time across tabs
  const listeners = {};

  function simulatePublish(requestId, data) {
    const key = `gm_req_${requestId}`;
    localStorage.setItem(key, JSON.stringify({ ...data, _ts: Date.now() }));
    dispatchLocalEvent('gm_request_update', { requestId, data });
  }

  function simulateListen(requestId, callback) {
    const handler = (e) => {
      if (e.detail && e.detail.requestId == requestId) {
        callback(e.detail.data);
      }
    };
    window.addEventListener('gm_request_update', handler);
    return () => window.removeEventListener('gm_request_update', handler);
  }

  function simulatePharmacyNotif(pharmacyId, notifData) {
    dispatchLocalEvent('gm_pharmacy_notif', { pharmacyId, notifData });
  }

  function simulateResponseListener(requestId, callback) {
    const handler = (e) => {
      if (e.detail && e.detail.requestId == requestId) {
        callback(e.detail.pharmacyId, e.detail.response);
      }
    };
    window.addEventListener('gm_response_update', handler);
    return () => window.removeEventListener('gm_response_update', handler);
  }

  function dispatchLocalEvent(name, detail) {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  }

  // Notify pharmacy of response update (simulate cross-component)
  function notifyPharmacyResponse(requestId, pharmacyId, response) {
    dispatchLocalEvent('gm_response_update', { requestId, pharmacyId, response });
    // Also broadcast so pharmacy dashboard sees it
    dispatchLocalEvent('gm_pharmacy_notif', { pharmacyId, notifData: response });
  }

  return {
    init, initialized: () => initialized,
    publishRequest, listenToRequest,
    publishPharmacyNotification, listenToPharmacyNotifications,
    publishResponse, listenToResponses,
    notifyPharmacyResponse, dispatchLocalEvent
  };
})();
