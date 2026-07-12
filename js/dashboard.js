import { db } from "./firebase-config.js";
import { requireAuth, doLogout } from "./auth.js";
import {
  collection, addDoc, getDocs, query, where, serverTimestamp, orderBy
} from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";
import {
  ASSET_STATUSES, ASSET_CATEGORIES, escapeHtml, formatDate,
  statusChipClass, priorityChipClass, generateAssetCode, logHistory, toast
} from "./shared.js";

let allAssets = [];
let allTechnicians = [];
let allIssues = [];
let currentProfile = null;

requireAuth(async (profile) => {
  currentProfile = profile;
  document.getElementById("role-pill").textContent = profile.role;
  document.getElementById("user-name").textContent = profile.name || profile.email;

  const newAssetBtn = document.getElementById("new-asset-btn");
  if (profile.role !== "admin") {
    newAssetBtn.style.display = "none"; // only admins register assets, per role scope
  }

  populateStaticSelects();
  try { await loadTechnicians(); } catch (err) { console.error("loadTechnicians failed:", err); }
  try { await loadAssets(); } catch (err) { console.error("loadAssets failed:", err); toast("Could not load assets — check Firestore rules are published.", "error"); }
  try { await loadIssuesData(); } catch (err) { console.error("loadIssuesData failed:", err); }
});

document.getElementById("logout-btn").addEventListener("click", doLogout);

function populateStaticSelects() {
  const statusSelect = document.getElementById("filter-status");
  ASSET_STATUSES.forEach(s => {
    const opt = document.createElement("option");
    opt.value = s; opt.textContent = s;
    statusSelect.appendChild(opt);
  });

  const catSelect = document.getElementById("filter-category");
  const catSelect2 = document.getElementById("asset-category-select");
  ASSET_CATEGORIES.forEach(c => {
    const opt1 = document.createElement("option");
    opt1.value = c; opt1.textContent = c;
    catSelect.appendChild(opt1);
    const opt2 = document.createElement("option");
    opt2.value = c; opt2.textContent = c;
    catSelect2.appendChild(opt2);
  });
}

async function loadTechnicians() {
  const snap = await getDocs(query(collection(db, "users"), where("role", "==", "technician")));
  allTechnicians = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  const sel = document.getElementById("technician-select");
  allTechnicians.forEach(t => {
    const opt = document.createElement("option");
    opt.value = t.id; opt.textContent = t.name || t.email;
    sel.appendChild(opt);
  });
}

async function loadAssets() {
  const snap = await getDocs(query(collection(db, "assets"), orderBy("createdAt", "desc")));
  allAssets = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  renderAssets();
  renderStats();
}

function renderStats() {
  document.getElementById("stat-total").textContent = allAssets.length;
  document.getElementById("stat-operational").textContent = allAssets.filter(a => a.status === "Operational").length;
  document.getElementById("stat-critical").textContent = allAssets.filter(a => a.status === "Out of Service").length;
}

function renderAssets() {
  const search = document.getElementById("search-input").value.trim().toLowerCase();
  const statusFilter = document.getElementById("filter-status").value;
  const catFilter = document.getElementById("filter-category").value;

  let filtered = allAssets.filter(a => {
    if (statusFilter && a.status !== statusFilter) return false;
    if (catFilter && a.category !== catFilter) return false;
    if (search) {
      const hay = `${a.name} ${a.code} ${a.location}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const list = document.getElementById("asset-list");
  if (filtered.length === 0) {
    list.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">
      <h3>No assets match</h3>
      <p>Try clearing filters or register a new asset to get started.</p>
    </div>`;
    return;
  }

  list.innerHTML = filtered.map(a => `
    <a href="asset.html?id=${a.id}" class="asset-tag" data-status="${escapeHtml(a.status)}">
      <div class="asset-tag-top">
        <div>
          <div class="asset-code">${escapeHtml(a.code)}</div>
          <div class="asset-name">${escapeHtml(a.name)}</div>
        </div>
        <span class="chip ${statusChipClass(a.status)}">${escapeHtml(a.status)}</span>
      </div>
      <div class="asset-meta">
        <span>${escapeHtml(a.category)}</span>
        <span>${escapeHtml(a.location)}</span>
      </div>
      <div class="asset-meta dim">
        <span>Next service: ${formatDate(a.nextServiceDate)}</span>
      </div>
    </a>
  `).join("");
}

document.getElementById("search-input").addEventListener("input", renderAssets);
document.getElementById("filter-status").addEventListener("change", renderAssets);
document.getElementById("filter-category").addEventListener("change", renderAssets);

async function loadIssuesData() {
  const snap = await getDocs(collection(db, "issues"));
  allIssues = snap.docs.map(d => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

  document.getElementById("stat-open-issues").textContent =
    allIssues.filter(i => !["Resolved", "Closed"].includes(i.status)).length;

  renderGlobalOpenIssues();
  renderTeamWorkload();
}

function renderGlobalOpenIssues() {
  const issues = allIssues.filter(i => !["Resolved", "Closed"].includes(i.status)).slice(0, 8);

  const holder = document.getElementById("global-issues-list");
  if (issues.length === 0) {
    holder.innerHTML = `<div class="empty-state"><h3>All clear</h3><p>No open issues across the fleet right now.</p></div>`;
    return;
  }
  holder.innerHTML = issues.map(i => `
    <a href="asset.html?id=${i.assetId}" class="issue-card ${i.priority === 'Critical' ? 'is-critical' : ''}">
      <div class="issue-top">
        <div>
          <div class="issue-num">${escapeHtml(i.issueNumber)} · ${escapeHtml(i.assetCode || '')}</div>
          <div class="issue-title">${escapeHtml(i.title)}</div>
        </div>
        <span class="chip ${statusChipClass(i.status)}">${escapeHtml(i.status)}</span>
      </div>
      <div class="issue-tags">
        <span class="chip ${priorityChipClass(i.priority)}">${escapeHtml(i.priority)}</span>
        ${i.priority === 'Critical' ? '<span class="chip chip-critical">Critical</span>' : ''}
      </div>
      <div class="issue-reporter">
        <span class="reporter-avatar">${escapeHtml((i.reporterName || "?").trim().charAt(0).toUpperCase())}</span>
        <span>Reported by <strong>${escapeHtml(i.reporterName || "Anonymous")}</strong>${i.reporterContact ? `<span class="reporter-contact">${escapeHtml(i.reporterContact)}</span>` : ""}</span>
      </div>
    </a>
  `).join("");
}

// Shows every technician on the team, and — for each one — exactly which
// issues (which asset, which status) they are currently occupied with, so
// an admin can see workload/availability at a glance without opening each
// asset one by one.
function renderTeamWorkload() {
  const holder = document.getElementById("team-workload-list");
  if (!holder) return;

  if (allTechnicians.length === 0) {
    holder.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">
      <h3>No technicians yet</h3>
      <p>Ask a technician to sign up on the login page — they'll appear here automatically.</p>
    </div>`;
    return;
  }

  const activeStatuses = ["Assigned", "Inspection Started", "Maintenance In Progress", "Waiting for Parts", "Reopened"];

  holder.innerHTML = allTechnicians.map(t => {
    const workload = allIssues.filter(i => i.assignedTechnician === t.id && activeStatuses.includes(i.status));

    const workloadHtml = workload.length === 0
      ? `<div class="muted" style="font-size:12.5px;margin-top:8px;">No active issues assigned — free.</div>`
      : `<div style="margin-top:10px;display:flex;flex-direction:column;gap:6px;">
          ${workload.map(i => `
            <a href="asset.html?id=${i.assetId}" style="display:flex;justify-content:space-between;gap:8px;align-items:center;padding:7px 9px;background:var(--surface-2);border-radius:var(--radius);font-size:12.5px;">
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                <span class="mono dim">${escapeHtml(i.assetCode || '')}</span> — ${escapeHtml(i.title)}
              </span>
              <span class="chip ${statusChipClass(i.status)}" style="flex-shrink:0;">${escapeHtml(i.status)}</span>
            </a>
          `).join("")}
        </div>`;

    return `
      <div class="panel" style="padding:16px;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
          <div>
            <div style="font-weight:600;font-size:14.5px;">${escapeHtml(t.name || t.email)}</div>
            <div class="muted" style="font-size:12px;margin-top:2px;">${escapeHtml(t.email)}</div>
          </div>
          <span class="chip ${workload.length > 0 ? 'chip-blue' : 'chip-teal'}">${workload.length} active</span>
        </div>
        ${workloadHtml}
      </div>
    `;
  }).join("");
}

// ---------- New asset modal ----------

const modal = document.getElementById("asset-modal-backdrop");
document.getElementById("new-asset-btn").addEventListener("click", () => modal.classList.add("show"));
document.getElementById("close-asset-modal").addEventListener("click", () => modal.classList.remove("show"));
modal.addEventListener("click", (e) => { if (e.target === modal) modal.classList.remove("show"); });

document.getElementById("asset-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target;
  const errBox = document.getElementById("asset-form-error");
  errBox.classList.remove("show");
  const btn = document.getElementById("asset-submit-btn");
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Registering…';

  try {
    // Generate a unique code, retry on the rare collision.
    let code = generateAssetCode();
    let attempts = 0;
    while (attempts < 5) {
      const dupCheck = await getDocs(query(collection(db, "assets"), where("code", "==", code)));
      if (dupCheck.empty) break;
      code = generateAssetCode();
      attempts++;
    }

    const data = {
      code,
      name: form.name.value.trim(),
      category: form.category.value,
      location: form.location.value.trim(),
      condition: form.condition.value,
      status: "Operational",
      assignedTechnician: form.assignedTechnician.value || null,
      lastServiceDate: form.lastServiceDate.value || null,
      nextServiceDate: form.nextServiceDate.value || null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: currentProfile.uid
    };

    const ref = await addDoc(collection(db, "assets"), data);
    await logHistory({
      assetId: ref.id,
      actor: currentProfile.name || currentProfile.email,
      action: `Asset registered (${code})`,
      isPublic: true
    });

    toast("Asset registered — QR code ready.", "success");
    window.location.href = `asset.html?id=${ref.id}`;
  } catch (err) {
    errBox.textContent = err.message || "Could not register asset.";
    errBox.classList.add("show");
    btn.disabled = false;
    btn.textContent = "Register Asset & Generate QR";
  }
});
