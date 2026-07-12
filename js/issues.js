import { db } from "./firebase-config.js";
import { requireAuth, doLogout } from "./auth.js";
import {
  collection, getDocs, query, where
} from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";
import {
  ISSUE_STATUSES, PRIORITIES, ASSET_CATEGORIES, escapeHtml, formatDateTime,
  statusChipClass, priorityChipClass
} from "./shared.js";

let allIssues = [];
let allTechnicians = [];

requireAuth(async (profile) => {
  document.getElementById("role-pill").textContent = profile.role;
  document.getElementById("user-name").textContent = profile.name || profile.email;
  document.getElementById("logout-btn").addEventListener("click", doLogout);

  populateFilters();
  try { await loadTechnicians(); } catch (err) { console.error("loadTechnicians failed:", err); }
  try {
    await loadIssues();
  } catch (err) {
    console.error("loadIssues failed:", err);
    document.getElementById("issues-register-list").innerHTML =
      `<div class="empty-state"><h3>Could not load complaints</h3><p>${escapeHtml(err.message || "Check Firestore rules are published and firebase-config.js is filled in.")}</p></div>`;
  }
});

function populateFilters() {
  const statusSel = document.getElementById("filter-status");
  ISSUE_STATUSES.forEach(s => {
    const opt = document.createElement("option");
    opt.value = s; opt.textContent = s;
    statusSel.appendChild(opt);
  });

  const prioritySel = document.getElementById("filter-priority");
  PRIORITIES.forEach(p => {
    const opt = document.createElement("option");
    opt.value = p; opt.textContent = p;
    prioritySel.appendChild(opt);
  });

  const catSel = document.getElementById("filter-category");
  ASSET_CATEGORIES.forEach(c => {
    const opt = document.createElement("option");
    opt.value = c; opt.textContent = c;
    catSel.appendChild(opt);
  });
}

async function loadTechnicians() {
  const snap = await getDocs(query(collection(db, "users"), where("role", "==", "technician")));
  allTechnicians = snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

function techName(id) {
  const t = allTechnicians.find(x => x.id === id);
  return t ? (t.name || t.email) : "Unassigned";
}

async function loadIssues() {
  const snap = await getDocs(collection(db, "issues"));
  allIssues = snap.docs.map(d => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  renderStats();
  renderIssues();
}

function renderStats() {
  document.getElementById("stat-total").textContent = allIssues.length;
  document.getElementById("stat-open").textContent =
    allIssues.filter(i => !["Resolved", "Closed"].includes(i.status)).length;
  document.getElementById("stat-critical").textContent =
    allIssues.filter(i => i.priority === "Critical" && !["Resolved", "Closed"].includes(i.status)).length;
  document.getElementById("stat-resolved").textContent =
    allIssues.filter(i => ["Resolved", "Closed"].includes(i.status)).length;
}

function renderIssues() {
  const search = document.getElementById("search-input").value.trim().toLowerCase();
  const statusFilter = document.getElementById("filter-status").value;
  const priorityFilter = document.getElementById("filter-priority").value;
  const catFilter = document.getElementById("filter-category").value;

  const filtered = allIssues.filter(i => {
    if (statusFilter && i.status !== statusFilter) return false;
    if (priorityFilter && i.priority !== priorityFilter) return false;
    if (catFilter && i.category !== catFilter) return false;
    if (search) {
      const hay = `${i.title} ${i.description} ${i.reporterName || ""} ${i.reporterContact || ""} ${i.assetCode || ""} ${i.issueNumber || ""}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  document.getElementById("result-count").textContent =
    `Showing ${filtered.length} of ${allIssues.length} complaint${allIssues.length === 1 ? "" : "s"}`;

  const holder = document.getElementById("issues-register-list");

  if (filtered.length === 0) {
    holder.innerHTML = `<div class="empty-state">
      <h3>No complaints match</h3>
      <p>Try clearing the search box or filters above.</p>
    </div>`;
    return;
  }

  holder.innerHTML = filtered.map(issue => `
    <a href="asset.html?id=${issue.assetId}" class="issue-card ${issue.priority === 'Critical' ? 'is-critical' : ''}">
      <div class="issue-top">
        <div>
          <div class="issue-num">${escapeHtml(issue.issueNumber)} · ${escapeHtml(issue.assetCode || '—')} · ${formatDateTime(issue.createdAt)}</div>
          <div class="issue-title">${escapeHtml(issue.title)}</div>
        </div>
        <span class="chip ${statusChipClass(issue.status)}">${escapeHtml(issue.status)}</span>
      </div>
      <div class="issue-desc">${escapeHtml(issue.description)}</div>
      <div class="issue-tags">
        <span class="chip ${priorityChipClass(issue.priority)}">${escapeHtml(issue.priority)}</span>
        <span class="chip chip-gray">${escapeHtml(issue.category || "General")}</span>
        ${issue.assignedTechnician ? `<span class="chip chip-blue">${escapeHtml(techName(issue.assignedTechnician))}</span>` : `<span class="chip chip-gray">Unassigned</span>`}
      </div>
      <div class="issue-reporter">
        <span class="reporter-avatar">${escapeHtml((issue.reporterName || "?").trim().charAt(0).toUpperCase())}</span>
        <span>Reported by <strong>${escapeHtml(issue.reporterName || "Anonymous")}</strong>${issue.reporterContact ? `<span class="reporter-contact">${escapeHtml(issue.reporterContact)}</span>` : ""}</span>
      </div>
    </a>
  `).join("");
}

document.getElementById("search-input").addEventListener("input", renderIssues);
document.getElementById("filter-status").addEventListener("change", renderIssues);
document.getElementById("filter-priority").addEventListener("change", renderIssues);
document.getElementById("filter-category").addEventListener("change", renderIssues);
