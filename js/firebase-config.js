import { initializeApp } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyDqA1P96tHGWvWo6rIoE56j6jRwCcR7NCU",
    authDomain: "maintainiq-8dbde.firebaseapp.com",
    projectId: "maintainiq-8dbde",
    storageBucket: "maintainiq-8dbde.firebasestorage.app",
    messagingSenderId: "800815103316",
    appId: "1:800815103316:web:e3b69fd4b4a6a0716d1cc1",
    measurementId: "G-TD9KFCL9HV"
};

const stillPlaceholder = Object.values(firebaseConfig).some(v => v.startsWith("YOUR_"));
const openedAsFile = window.location.protocol === "file:";

if (stillPlaceholder || openedAsFile) {
  const overlay = document.createElement("div");
  overlay.style.cssText = "position:fixed;inset:0;background:#eef2f9;color:#16233a;z-index:9999;display:flex;align-items:center;justify-content:center;padding:24px;font-family:Inter,Arial,sans-serif;";
  overlay.innerHTML = `
    <div style="max-width:560px;background:#ffffff;border:1px solid #c0392b;border-radius:10px;padding:26px 28px;box-shadow:0 10px 30px rgba(22,35,58,0.12);">
      <h2 style="margin:0 0 12px;font-size:18px;color:#c0392b;">⚠ Setup incomplete — app can't connect yet</h2>
      ${stillPlaceholder ? `
        <p style="font-size:14px;line-height:1.6;">
          <b>js/firebase-config.js</b> still has placeholder values
          (<code>YOUR_API_KEY</code> etc). Nothing will work — no login, no
          dashboard, no buttons — until you paste your real Firebase project
          keys in there.
        </p>
        <p style="font-size:13.5px;line-height:1.6;color:#5b6b80;">
          Fix: Firebase Console → your project → ⚙ Project settings → General
          → scroll to "Your apps" → copy the <code>firebaseConfig</code>
          object → paste it into <code>js/firebase-config.js</code>, replacing
          the placeholder. Full steps are in README.md, section 1.
        </p>` : ``}
      ${openedAsFile ? `
        <p style="font-size:14px;line-height:1.6;">
          You're opening this file directly from disk (<code>file://</code>).
          Firebase login does not work this way in the browser — it needs to
          be served over <code>http://</code>.
        </p>
        <p style="font-size:13.5px;line-height:1.6;color:#5b6b80;">
          Fix: run <code>python3 -m http.server 5500</code> inside the
          <code>maintainiq</code> folder, then open
          <code>http://localhost:5500/login.html</code> — or just deploy it
          (README.md, section 3) and use the live URL.
        </p>` : ``}
    </div>`;
  document.addEventListener("DOMContentLoaded", () => document.body.appendChild(overlay));
  if (document.body) document.body.appendChild(overlay);
}

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

export const PUBLIC_BASE_URL = window.location.origin + window.location.pathname.replace(/[^/]*$/, "") + "public.html";
