
import { db, storage } from "./firebase-config.js";
import {
  collection, getDocs, query, where, addDoc, updateDoc, doc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";
import { ref, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-storage.js";
import {
  ASSET_CATEGORIES, escapeHtml, formatDate, formatDateTime, statusChipClass,
  generateIssueNumber, logHistory
} from "./shared.js";

const params = new URLSearchParams(window.location.search);
const code = params.get("code");

let currentAsset = null;

populateCategorySelect();
init();

function populateCategorySelect() {
  const sel = document.getElementById("report-category-select");
  ASSET_CATEGORIES.forEach(c => {
    const opt = document.createElement("option");
    opt.value = c; opt.textContent = c;
    sel.appendChild(opt);
  });
}

async function init() {
  if (!code) {
    showNotFound();
    return;
  }
  try {
    const snap = await getDocs(query(collection(db, "assets"), where("code", "==", code)));
    if (snap.empty) {
      showNotFound();
      return;
    }
    currentAsset = { id: snap.docs[0].id, ...snap.docs[0].data() };
    render();
    loadPublicHistory();
  } catch (err) {
    console.error("Public asset load failed:", err);
    document.getElementById("loading-state").innerHTML =
      `<h3>Couldn't load this page</h3><p>${escapeHtml(err.message || "Please check your connection and try again.")}</p>`;
  }
}

function showNotFound() {
  document.getElementById("loading-state").style.display = "none";
  document.getElementById("not-found-state").style.display = "block";
}

function render() {
  const a = currentAsset;
  document.getElementById("loading-state").style.display = "none";
  document.getElementById("asset-content").style.display = "block";

  document.getElementById("p-code").textContent = a.code;
  document.getElementById("p-name").textContent = a.name;
  const chip = document.getElementById("p-status");
  chip.textContent = a.status;
  chip.className = "chip " + statusChipClass(a.status);

  document.getElementById("p-category").textContent = a.category;
  document.getElementById("p-location").textContent = a.location;
  document.getElementById("p-condition").textContent = a.condition || "—";
  document.getElementById("p-last-service").textContent = formatDate(a.lastServiceDate);
  document.getElementById("p-next-service").textContent = formatDate(a.nextServiceDate);

  if (a.status === "Retired") {
    document.getElementById("retired-notice").classList.add("show");
    document.getElementById("report-panel").style.display = "none";
  }
}

async function loadPublicHistory() {
  const snap = await getDocs(query(collection(db, "history"), where("assetId", "==", currentAsset.id), where("public", "==", true)));
  const events = snap.docs.map(d => d.data()).sort((a, b) => (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0)).slice(0, 10);
  const holder = document.getElementById("p-history");
  if (events.length === 0) {
    holder.innerHTML = `<div class="muted">No public activity yet.</div>`;
    return;
  }
  holder.innerHTML = events.map(ev => `
    <div class="timeline-item">
      <div class="timeline-time">${formatDateTime(ev.timestamp)}</div>
      <div class="timeline-action">${escapeHtml(ev.action)}</div>
    </div>
  `).join("");
}

document.getElementById("report-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  const errBox = document.getElementById("report-error");
  const okBox = document.getElementById("report-success");
  errBox.classList.remove("show");
  okBox.classList.remove("show");
  const btn = document.getElementById("report-submit-btn");
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Submitting…';

  try {
    const description = f.description.value.trim();
    if (description.length < 8) throw new Error("Please describe the problem in a bit more detail.");

    let evidenceUrls = [];
    const file = f.evidence.files[0];
    if (file) {
      if (file.size > 8 * 1024 * 1024) throw new Error("Photo is too large (max 8MB).");
      const path = `evidence/${currentAsset.id}/${Date.now()}-${file.name}`;
      const storageRef = ref(storage, path);
      await uploadBytes(storageRef, file);
      const url = await getDownloadURL(storageRef);
      evidenceUrls.push(url);
    }

    // Auto-generate a professional title from the description (simple heuristic —
    // AI Issue Triage is disabled in this build; see README for how to wire it back in).
    const title = description.length > 60 ? description.slice(0, 57).trim() + "…" : description;

    const issueNumber = generateIssueNumber();
    await addDoc(collection(db, "issues"), {
      issueNumber,
      assetId: currentAsset.id,
      assetCode: currentAsset.code,
      title,
      description,
      category: f.category.value,
      priority: f.priority.value,
      reporterName: f.reporterName.value.trim(),
      reporterContact: f.reporterContact.value.trim() || null,
      status: "Reported",
      assignedTechnician: null,
      evidenceUrls,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    if (currentAsset.status !== "Out of Service") {
      await updateDoc(doc(db, "assets", currentAsset.id), { status: "Issue Reported", updatedAt: serverTimestamp() });
    }

    await logHistory({
      assetId: currentAsset.id,
      actor: f.reporterName.value.trim(),
      action: `Issue reported: ${title} (${issueNumber})`,
      isPublic: true
    });

    okBox.textContent = `Report submitted — reference ${issueNumber}. The facility team has been notified.`;
    okBox.classList.add("show");
    f.reset();
    render();
    loadPublicHistory();
  } catch (err) {
    errBox.textContent = err.message || "Could not submit report. Please try again.";
    errBox.classList.add("show");
  } finally {
    btn.disabled = false;
    btn.textContent = "Submit Report";
  }
});
