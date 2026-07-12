
import { db, auth } from "./firebase-config.js";
import {
  collection, addDoc, doc, updateDoc, serverTimestamp, getDoc
} from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";



export const ASSET_STATUSES = [
  "Operational",
  "Issue Reported",
  "Under Inspection",
  "Under Maintenance",
  "Out of Service",
  "Retired"
];

export const ISSUE_STATUSES = [
  "Reported",
  "Assigned",
  "Inspection Started",
  "Maintenance In Progress",
  "Waiting for Parts",
  "Resolved",
  "Closed",
  "Reopened"
];

export const PRIORITIES = ["Low", "Medium", "High", "Critical"];

export const ASSET_CATEGORIES = [
  "Electrical", "HVAC / Cooling", "IT & Networking", "Furniture",
  "Plumbing", "AV Equipment", "Safety Equipment", "Machinery", "Other"
];


export const ISSUE_EVENT_TO_ASSET_STATUS = {
  "issue_submitted": "Issue Reported",
  "inspection_started": "Under Inspection",
  "maintenance_started": "Under Maintenance",
  "maintenance_completed": "Operational",
  "critical_identified": "Out of Service"
};


export const ISSUE_TRANSITIONS = {
  "Reported": ["Assigned"],
  "Assigned": ["Inspection Started"],
  "Inspection Started": ["Maintenance In Progress", "Waiting for Parts"],
  "Waiting for Parts": ["Maintenance In Progress"],
  "Maintenance In Progress": ["Resolved", "Waiting for Parts"],
  "Resolved": ["Closed", "Reopened"],
  "Closed": ["Reopened"],
  "Reopened": ["Assigned", "Inspection Started", "Maintenance In Progress"]
};



export function statusChipClass(status) {
  const map = {
    "Operational": "chip-teal",
    "Resolved": "chip-teal",
    "Closed": "chip-gray",
    "Retired": "chip-gray",
    "Issue Reported": "chip-amber",
    "Reported": "chip-amber",
    "Waiting for Parts": "chip-amber",
    "Under Inspection": "chip-blue",
    "Inspection Started": "chip-blue",
    "Assigned": "chip-blue",
    "Under Maintenance": "chip-violet",
    "Maintenance In Progress": "chip-violet",
    "Reopened": "chip-rust",
    "Out of Service": "chip-rust"
  };
  return map[status] || "chip-gray";
}

export function priorityChipClass(p) {
  const map = { "Low": "chip-gray", "Medium": "chip-blue", "High": "chip-amber", "Critical": "chip-rust" };
  return map[p] || "chip-gray";
}



export function formatDate(value) {
  if (!value) return "—";
  const d = value?.toDate ? value.toDate() : new Date(value);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export function formatDateTime(value) {
  if (!value) return "—";
  const d = value?.toDate ? value.toDate() : new Date(value);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) +
    " · " + d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}


export function generateAssetCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "AST-";
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}


export function generateIssueNumber() {
  const d = new Date();
  const y = String(d.getFullYear()).slice(2);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `ISS-${y}${m}${day}-${rand}`;
}

export async function logHistory({ assetId, actor, action, relatedIssueId = null, isPublic = false }) {
  await addDoc(collection(db, "history"), {
    assetId,
    actor,
    action,
    relatedIssueId,
    public: isPublic,
    timestamp: serverTimestamp()
  });
}



export function toast(message, kind = "info") {
  let holder = document.getElementById("toast-holder");
  if (!holder) {
    holder = document.createElement("div");
    holder.id = "toast-holder";
    holder.style.cssText = "position:fixed;bottom:20px;right:20px;z-index:500;display:flex;flex-direction:column;gap:8px;";
    document.body.appendChild(holder);
  }
  const el = document.createElement("div");
  const colors = { info: "#3b82c4", success: "#0f8a72", error: "#c0392b" };
  el.textContent = message;
  el.style.cssText = `background:#ffffff;border:1px solid ${colors[kind]};color:#16233a;padding:10px 16px;border-radius:6px;font-size:13px;font-family:Inter,sans-serif;box-shadow:0 6px 18px rgba(22,35,58,0.15);max-width:320px;`;
  holder.appendChild(el);
  setTimeout(() => el.remove(), 3800);
}

export function currentUserProfileCache() {
  return window.__mq_profile || null;
}

export async function fetchUserProfile(uid) {
  const snap = await getDoc(doc(db, "users", uid));
  if (snap.exists()) {
    window.__mq_profile = { uid, ...snap.data() };
    return window.__mq_profile;
  }
  return null;
}
