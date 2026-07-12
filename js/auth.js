import { auth, db } from "./firebase-config.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  updateProfile
} from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";
import { doc, setDoc } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";
import { fetchUserProfile } from "./shared.js";

const form = document.getElementById("auth-form");
const errorBox = document.getElementById("auth-error");
const modeToggle = document.getElementById("mode-toggle");
const roleField = document.getElementById("role-field");
const nameField = document.getElementById("name-field");
const submitBtn = document.getElementById("auth-submit");
const modeTitle = document.getElementById("auth-title");

let mode = "login"; // or "signup"

function setError(msg) {
  errorBox.textContent = msg;
  errorBox.classList.toggle("show", !!msg);
}

if (modeToggle) {
  modeToggle.addEventListener("click", (e) => {
    e.preventDefault();
    mode = mode === "login" ? "signup" : "login";
    roleField.style.display = mode === "signup" ? "block" : "none";
    nameField.style.display = mode === "signup" ? "block" : "none";
    modeTitle.textContent = mode === "signup" ? "Create your account" : "Sign in to MaintainIQ";
    submitBtn.textContent = mode === "signup" ? "Create account" : "Sign in";
    modeToggle.textContent = mode === "signup" ? "Already have an account? Sign in" : "New here? Create an account";
    setError("");
  });
}

if (form) {
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    setError("");
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span class="spinner"></span> Please wait';

    const email = form.email.value.trim();
    const password = form.password.value;

    try {
      if (mode === "signup") {
        const name = form.name.value.trim();
        const role = form.role.value;
        if (!name) throw { message: "Name is required." };
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(cred.user, { displayName: name });
        await setDoc(doc(db, "users", cred.user.uid), {
          name, email, role, createdAt: new Date().toISOString()
        });
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
      window.location.href = "index.html";
    } catch (err) {
      setError(friendlyAuthError(err));
      submitBtn.disabled = false;
      submitBtn.textContent = mode === "signup" ? "Create account" : "Sign in";
    }
  });
}

function friendlyAuthError(err) {
  const code = err?.code || "";
  if (code.includes("email-already-in-use")) return "An account with this email already exists.";
  if (code.includes("invalid-credential") || code.includes("wrong-password") || code.includes("user-not-found")) return "Incorrect email or password.";
  if (code.includes("weak-password")) return "Password should be at least 6 characters.";
  if (code.includes("invalid-email")) return "That email address doesn't look right.";
  return err.message || "Something went wrong. Please try again.";
}

// ---------- Route guard: call from any internal page ----------
export function requireAuth(callback) {
  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      window.location.href = "login.html";
      return;
    }
    const profile = await fetchUserProfile(user.uid);
    if (!profile) {
      // Auth exists but no profile doc (edge case) - default to technician, read-only-ish
      window.__mq_profile = { uid: user.uid, name: user.displayName || user.email, email: user.email, role: "technician" };
    }
    callback(window.__mq_profile, user);
  });
}

export async function doLogout() {
  await signOut(auth);
  window.location.href = "login.html";
}
