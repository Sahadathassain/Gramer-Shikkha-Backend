import { existsSync, readFileSync } from "node:fs";
import { getApps, initializeApp, cert, applicationDefault } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const KEY_FILE = new URL("../../serviceAccountKey.json", import.meta.url);

/**
 * Credentials, in order:
 *  1. FIREBASE_SERVICE_ACCOUNT  JSON, or the same JSON base64-encoded
 *  2. serviceAccountKey.json    in the project root (never committed)
 *  3. GOOGLE_APPLICATION_CREDENTIALS
 */
function loadCredential() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (raw) {
    const json = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
    return cert(JSON.parse(json));
  }
  if (existsSync(KEY_FILE)) return cert(JSON.parse(readFileSync(KEY_FILE, "utf8")));
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) return applicationDefault();
  throw new Error(
    "Firebase credentials are missing. Set FIREBASE_SERVICE_ACCOUNT or add serviceAccountKey.json."
  );
}

const app = getApps()[0] ?? initializeApp({ credential: loadCredential() });

export const adminAuth = getAuth(app);

export const verifyFirebaseToken = async (token) => {
  let decoded = await adminAuth.verifyIdToken(token);
  // Tokens last an hour. For admins also ask Firebase whether access was withdrawn since.
  if (decoded.admin === true) decoded = await adminAuth.verifyIdToken(token, true);
  return {
    uid: decoded.uid,
    email: decoded.email || "",
    emailVerified: decoded.email_verified === true,
    name: decoded.name || "",
    picture: decoded.picture || "",
    admin: decoded.admin === true,
  };
};

/**
 * Accounts created before the rebuild only exist in Firestore. The document was
 * writable from the browser, so only a non-privileged role is ever trusted.
 */
export const readLegacyProfile = async (uid) => {
  const snapshot = await getFirestore(app).collection("users").doc(uid).get();
  return snapshot.exists ? snapshot.data() : null;
};
