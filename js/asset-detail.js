import { db, PUBLIC_BASE_URL } from "./firebase-config.js";
import { requireAuth, doLogout } from "./auth.js";
import {
  doc, getDoc, updateDoc, collection, addDoc, getDocs, query, where,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";
import {
  ASSET_CATEGORIES, ISSUE_TRANSITIONS, escapeHtml, formatDate, formatDateTime,
  statusChipClass, priorityChipClass, logHistory, toast, ISSUE_EVENT_TO_ASSET_STATUS
} from "./shared.js";

const params = new URLSearchParams(window.location.search);
const assetId = params.get("id");
let currentProfile = null;
let currentAsset = null;
let allTechnicians = [];
let currentIssues = [];

if (!assetId) {
  document.getElementById("asset-loading").innerHTML = `<h3>No asset specified</h3><p>Go back to the fleet and open an asset.</p>`;
} else {
  requireAuth(async (profile) => {
    currentProfile = profile;
    document.getElementById("role-pill").textContent = profile.role;
    document.getElementById("user-name").textContent = profile.name || profile.email;
    document.getElementById("logout-btn").addEventListener("click", doLogout);
    try { await loadTechnicians(); } catch (err) { console.error("loadTechnicians failed:", err); }
    try {
      await loadAsset();
      await loadIssues();
      await loadHistory();
    } catch (err) {
      console.error("Asset page load failed:", err);
      document.getElementById("asset-loading").style.display = "block";
      document.getElementById("asset-loading").innerHTML =
        `<h3>Could not load this asset</h3><p>${escapeHtml(err.message || "Check Firestore rules are published and firebase-config.js is filled in.")}</p>`;
      document.getElementById("asset-content").style.display = "none";
    }
  });
}

async function loadTechnicians() {
  const snap = await getDocs(query(collection(db, "users"), where("role", "==", "technician")));
  allTechnicians = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  const sel1 = document.getElementById("maint-technician-select");
  const sel2 = document.getElementById("edit-technician-select");
  allTechnicians.forEach(t => {
    [sel1, sel2].forEach(sel => {
      const opt = document.createElement("option");
      opt.value = t.id; opt.textContent = t.name || t.email;
      sel.appendChild(opt);
    });
  });
  const catSel = document.getElementById("edit-category-select");
  ASSET_CATEGORIES.forEach(c => {
    const opt = document.createElement("option");
    opt.value = c; opt.textContent = c;
    catSel.appendChild(opt);
  });
}

async function loadAsset() {
  const snap = await getDoc(doc(db, "assets", assetId));
  if (!snap.exists()) {
    document.getElementById("asset-loading").innerHTML = `<h3>Asset not found</h3><p>It may have been removed.</p>`;
    return;
  }
  currentAsset = { id: snap.id, ...snap.data() };
  renderAsset();
  document.getElementById("asset-loading").style.display = "none";
  document.getElementById("asset-content").style.display = "block";
}

function techName(id) {
  const t = allTechnicians.find(x => x.id === id);
  return t ? (t.name || t.email) : "Unassigned";
}

function renderAsset() {
  const a = currentAsset;
  document.getElementById("asset-code-display").textContent = a.code;
  document.getElementById("asset-name-display").textContent = a.name;
  document.getElementById("asset-meta-display").innerHTML =
    `<span>${escapeHtml(a.category)}</span><span>${escapeHtml(a.location)}</span>`;
  const statusChip = document.getElementById("asset-status-chip");
  statusChip.textContent = a.status;
  statusChip.className = "chip " + statusChipClass(a.status);

  document.getElementById("d-condition").textContent = a.condition || "—";
  document.getElementById("d-technician").textContent = a.assignedTechnician ? techName(a.assignedTechnician) : "Unassigned";
  document.getElementById("d-last-service").textContent = formatDate(a.lastServiceDate);
  document.getElementById("d-next-service").textContent = formatDate(a.nextServiceDate);

  // QR code -> public page
  const publicUrl = `${PUBLIC_BASE_URL}?code=${encodeURIComponent(a.code)}`;
  const qrHolder = document.getElementById("qr-holder");
  qrHolder.innerHTML = "";
  // eslint-disable-next-line no-undef
  new QRCode(qrHolder, { text: publicUrl, width: 168, height: 168, colorDark: "#14181b", colorLight: "#ffffff" });

  document.getElementById("open-public-btn").href = publicUrl;
  document.getElementById("copy-link-btn").onclick = () => {
    navigator.clipboard.writeText(publicUrl);
    toast("Public link copied.", "success");
  };
  document.getElementById("download-qr-btn").onclick = () => {
    setTimeout(() => {
      const canvas = qrHolder.querySelector("canvas");
      if (!canvas) return;
      const link = document.createElement("a");
      link.download = `${a.code}-qr.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    }, 100);
  };

  renderAdminActions();
}

function renderAdminActions() {
  const holder = document.getElementById("admin-actions");
  holder.innerHTML = "";
  if (currentProfile.role !== "admin") return;

  const editBtn = document.createElement("button");
  editBtn.className = "btn btn-sm";
  editBtn.textContent = "Edit Asset";
  editBtn.onclick = openEditModal;
  holder.appendChild(editBtn);

  if (currentAsset.status !== "Retired") {
    const retireBtn = document.createElement("button");
    retireBtn.className = "btn btn-sm btn-danger";
    retireBtn.textContent = "Retire Asset";
    retireBtn.onclick = () => retireAsset();
    holder.appendChild(retireBtn);
  }
}

async function retireAsset() {
  if (!confirm("Retire this asset? It will remain viewable but marked Retired.")) return;
  await updateDoc(doc(db, "assets", assetId), { status: "Retired", updatedAt: serverTimestamp() });
  await logHistory({ assetId, actor: currentProfile.name || currentProfile.email, action: "Asset retired", isPublic: true });
  toast("Asset retired.", "success");
  await loadAsset();
  await loadHistory();
}

// ---------- Edit asset ----------

const editModal = document.getElementById("edit-asset-modal-backdrop");
function openEditModal() {
  const f = document.getElementById("edit-asset-form");
  f.name.value = currentAsset.name;
  f.category.value = currentAsset.category;
  f.location.value = currentAsset.location;
  f.condition.value = currentAsset.condition;
  f.assignedTechnician.value = currentAsset.assignedTechnician || "";
  f.lastServiceDate.value = currentAsset.lastServiceDate || "";
  f.nextServiceDate.value = currentAsset.nextServiceDate || "";
  editModal.classList.add("show");
}
document.getElementById("close-edit-asset-modal").addEventListener("click", () => editModal.classList.remove("show"));
editModal.addEventListener("click", (e) => { if (e.target === editModal) editModal.classList.remove("show"); });

document.getElementById("edit-asset-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  const errBox = document.getElementById("edit-asset-error");
  errBox.classList.remove("show");

  const nextService = f.nextServiceDate.value;
  const lastService = f.lastServiceDate.value;
  if (nextService && lastService && nextService < lastService) {
    errBox.textContent = "Next service date cannot be before the last service date.";
    errBox.classList.add("show");
    return;
  }

  await updateDoc(doc(db, "assets", assetId), {
    name: f.name.value.trim(),
    category: f.category.value,
    location: f.location.value.trim(),
    condition: f.condition.value,
    assignedTechnician: f.assignedTechnician.value || null,
    lastServiceDate: f.lastServiceDate.value || null,
    nextServiceDate: f.nextServiceDate.value || null,
    updatedAt: serverTimestamp()
  });
  await logHistory({ assetId, actor: currentProfile.name || currentProfile.email, action: "Asset details updated", isPublic: false });
  toast("Asset updated.", "success");
  editModal.classList.remove("show");
  await loadAsset();
  await loadHistory();
});

// ---------- Issues ----------

async function loadIssues() {
  const snap = await getDocs(query(collection(db, "issues"), where("assetId", "==", assetId)));
  currentIssues = snap.docs.map(d => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  renderIssues();
}

function canAct(issue, action) {
  if (currentProfile.role === "admin") return true;
  if (action === "assign") return false; // assignment is an admin action
  return issue.assignedTechnician === currentProfile.uid;
}

const ACTION_LABELS = {
  "Assigned": "Assign Technician",
  "Inspection Started": "Start Inspection",
  "Maintenance In Progress": "Begin Maintenance",
  "Waiting for Parts": "Mark Waiting for Parts",
  "Resolved": "Resolve Issue",
  "Closed": "Close Issue",
  "Reopened": "Reopen Issue"
};

function renderIssues() {
  const holder = document.getElementById("issues-list");
  if (currentIssues.length === 0) {
    holder.innerHTML = `<div class="empty-state"><h3>No issues yet</h3><p>Issues reported via the public QR page will appear here.</p></div>`;
    return;
  }

  holder.innerHTML = currentIssues.map(issue => {
    const transitions = ISSUE_TRANSITIONS[issue.status] || [];
    const actionButtons = transitions
      .filter(target => canAct(issue, target === "Assigned" ? "assign" : "act"))
      .map(target => `<button class="btn btn-sm" data-issue="${issue.id}" data-target="${escapeHtml(target)}">${ACTION_LABELS[target] || target}</button>`)
      .join("");

    const critBtn = (issue.priority === "Critical" && currentAsset.status !== "Out of Service" && issue.status !== "Closed")
      ? `<button class="btn btn-sm btn-danger" data-issue="${issue.id}" data-target="OOS">Mark Out of Service</button>`
      : "";

    return `
      <div class="issue-card ${issue.priority === 'Critical' ? 'is-critical' : ''}">
        <div class="issue-top">
          <div>
            <div class="issue-num">${escapeHtml(issue.issueNumber)} · reported ${formatDateTime(issue.createdAt)}</div>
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
        ${issue.evidenceUrls && issue.evidenceUrls.length ? `<div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;">${issue.evidenceUrls.map(u => `<a href="${u}" target="_blank" class="badge-safe">Evidence ↗</a>`).join("")}</div>` : ""}
        <div class="issue-actions">${actionButtons}${critBtn}</div>
      </div>
    `;
  }).join("");

  holder.querySelectorAll("button[data-issue]").forEach(btn => {
    btn.addEventListener("click", () => {
      const issue = currentIssues.find(i => i.id === btn.dataset.issue);
      const target = btn.dataset.target;
      if (target === "OOS") return markOutOfService(issue);
      openMaintModal(issue, target);
    });
  });
}

async function markOutOfService(issue) {
  if (!confirm("Mark this asset Out of Service due to a critical safety issue?")) return;
  await updateDoc(doc(db, "assets", assetId), { status: "Out of Service", updatedAt: serverTimestamp() });
  await logHistory({ assetId, actor: currentProfile.name || currentProfile.email, action: `Critical issue identified — asset taken Out of Service (${issue.issueNumber})`, relatedIssueId: issue.id, isPublic: true });
  toast("Asset marked Out of Service.", "success");
  await loadAsset();
  await loadHistory();
}

// ---------- Maintenance modal (drives issue status transitions) ----------

const maintModal = document.getElementById("maint-modal-backdrop");
const maintForm = document.getElementById("maint-form");

function openMaintModal(issue, target) {
  maintForm.reset();
  maintForm.issueId.value = issue.id;
  maintForm.action.value = target;
  document.getElementById("maint-modal-title").textContent = `${ACTION_LABELS[target] || target} — ${issue.issueNumber}`;
  document.getElementById("maint-form-error").classList.remove("show");

  const assignField = document.getElementById("assign-field");
  const notesField = document.getElementById("notes-field");
  const partsCostRow = document.getElementById("parts-cost-row");
  const conditionField = document.getElementById("condition-after-field");
  const nextServiceField = document.getElementById("next-service-field");

  assignField.style.display = target === "Assigned" ? "block" : "none";
  notesField.style.display = ["Resolved", "Reopened"].includes(target) ? "block" : "none";
  notesField.querySelector("label").textContent = target === "Resolved" ? "Maintenance Notes (required)" : "Reason for Reopening";
  notesField.querySelector("textarea").required = target === "Resolved";
  partsCostRow.style.display = target === "Resolved" ? "grid" : "none";
  conditionField.style.display = target === "Resolved" ? "block" : "none";
  nextServiceField.style.display = target === "Resolved" ? "block" : "none";

  maintModal.classList.add("show");
}

document.getElementById("close-maint-modal").addEventListener("click", () => maintModal.classList.remove("show"));
maintModal.addEventListener("click", (e) => { if (e.target === maintModal) maintModal.classList.remove("show"); });

maintForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  const errBox = document.getElementById("maint-form-error");
  errBox.classList.remove("show");

  const issueId = f.issueId.value;
  const target = f.action.value;
  const issue = currentIssues.find(i => i.id === issueId);
  const btn = document.getElementById("maint-submit-btn");
  btn.disabled = true;

  try {
    if (target === "Resolved") {
      const notes = f.notes.value.trim();
      const cost = f.cost.value ? Number(f.cost.value) : 0;
      const nextServiceDate = f.nextServiceDate.value;
      if (!notes) throw new Error("Maintenance notes are required to resolve an issue.");
      if (cost < 0) throw new Error("Maintenance cost cannot be negative.");
      const today = new Date().toISOString().slice(0, 10);
      if (nextServiceDate && nextServiceDate < today) throw new Error("Next service date cannot be before the maintenance completion date.");

      await addDoc(collection(db, "maintenance"), {
        issueId, assetId,
        technicianId: currentProfile.uid,
        technicianName: currentProfile.name || currentProfile.email,
        notes,
        parts: f.parts.value.trim() || null,
        cost,
        conditionAfter: f.conditionAfter.value,
        createdAt: serverTimestamp()
      });

      await updateDoc(doc(db, "issues", issueId), { status: "Resolved", updatedAt: serverTimestamp() });
      await updateDoc(doc(db, "assets", assetId), {
        status: "Operational",
        condition: f.conditionAfter.value,
        lastServiceDate: today,
        nextServiceDate: nextServiceDate || currentAsset.nextServiceDate || null,
        updatedAt: serverTimestamp()
      });
      await logHistory({ assetId, actor: currentProfile.name || currentProfile.email, action: `Issue resolved (${issue.issueNumber}) — asset back to Operational`, relatedIssueId: issueId, isPublic: true });

    } else if (target === "Assigned") {
      const techId = f.technicianId.value;
      if (!techId) throw new Error("Please choose a technician to assign.");
      await updateDoc(doc(db, "issues", issueId), { status: "Assigned", assignedTechnician: techId, updatedAt: serverTimestamp() });
      await logHistory({ assetId, actor: currentProfile.name || currentProfile.email, action: `Issue ${issue.issueNumber} assigned to ${techName(techId)}`, relatedIssueId: issueId, isPublic: false });

    } else if (target === "Reopened") {
      const reason = f.notes.value.trim();
      await updateDoc(doc(db, "issues", issueId), { status: "Reopened", updatedAt: serverTimestamp() });
      await updateDoc(doc(db, "assets", assetId), { status: "Issue Reported", updatedAt: serverTimestamp() });
      await logHistory({ assetId, actor: currentProfile.name || currentProfile.email, action: `Issue ${issue.issueNumber} reopened${reason ? ": " + reason : ""}`, relatedIssueId: issueId, isPublic: true });

    } else if (target === "Closed") {
      await updateDoc(doc(db, "issues", issueId), { status: "Closed", updatedAt: serverTimestamp() });
      await logHistory({ assetId, actor: currentProfile.name || currentProfile.email, action: `Issue ${issue.issueNumber} closed`, relatedIssueId: issueId, isPublic: false });

    } else {
      // Inspection Started / Maintenance In Progress / Waiting for Parts
      await updateDoc(doc(db, "issues", issueId), { status: target, updatedAt: serverTimestamp() });
      const assetStatusMap = { "Inspection Started": "Under Inspection", "Maintenance In Progress": "Under Maintenance" };
      if (assetStatusMap[target]) {
        await updateDoc(doc(db, "assets", assetId), { status: assetStatusMap[target], updatedAt: serverTimestamp() });
      }
      await logHistory({ assetId, actor: currentProfile.name || currentProfile.email, action: `Issue ${issue.issueNumber} → ${target}`, relatedIssueId: issueId, isPublic: true });
    }

    toast("Updated.", "success");
    maintModal.classList.remove("show");
    await loadAsset();
    await loadIssues();
    await loadHistory();
  } catch (err) {
    errBox.textContent = err.message;
    errBox.classList.add("show");
  } finally {
    btn.disabled = false;
  }
});

// ---------- History ----------

async function loadHistory() {
  const snap = await getDocs(query(collection(db, "history"), where("assetId", "==", assetId)));
  const events = snap.docs.map(d => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0));

  const holder = document.getElementById("history-timeline");
  if (events.length === 0) {
    holder.innerHTML = `<div class="muted">No activity recorded yet.</div>`;
    return;
  }
  holder.innerHTML = events.map(ev => `
    <div class="timeline-item">
      <div class="timeline-time">${formatDateTime(ev.timestamp)}</div>
      <div class="timeline-action">${escapeHtml(ev.action)}</div>
      <div class="timeline-actor">${escapeHtml(ev.actor)}</div>
    </div>
  `).join("");
}
