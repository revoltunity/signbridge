import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './signbridge-style.css';
import './styles.css';

createRoot(document.getElementById('root')).render(
  <React.StrictMode><App /></React.StrictMode>
);

// Service worker: kunjungan berikutnya memuat WASM + model tangan dari cache perangkat. Tambahkan ?nosw untuk mematikannya.
if ('serviceWorker' in navigator) {
  const base = import.meta.env?.BASE_URL ?? '/';
  if (/[?&]nosw\b/.test(location.search)) {
    navigator.serviceWorker.getRegistrations().then(list => list.forEach(r => r.unregister())).catch(() => {});
    caches?.keys?.().then(keys => keys.filter(k => k.startsWith('signbridge-')).forEach(k => caches.delete(k))).catch(() => {});
  } else if (import.meta.env?.PROD) {
    window.addEventListener('load', () => { navigator.serviceWorker.register(`${base}sw.js`).catch(() => {}); });
  }
}
