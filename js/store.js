// Data layer.
// - The catalog (item IDs + photos) is items.json, committed in the repo. IDs never change.
// - Listing details (name, description, price, status) live in Firestore, or in
//   localStorage when firebaseConfig is null (demo mode).
import { firebaseConfig } from './config.js';

const FB = 'https://www.gstatic.com/firebasejs/10.12.2';
export const demoMode = !firebaseConfig;

export async function loadCatalog() {
  const res = await fetch('items.json', { cache: 'no-cache' });
  const items = await res.json();
  return items.sort((a, b) => a.id - b.id);
}

let fb = null;
async function firebase() {
  if (fb) return fb;
  const [{ initializeApp }, fs, auth] = await Promise.all([
    import(`${FB}/firebase-app.js`),
    import(`${FB}/firebase-firestore.js`),
    import(`${FB}/firebase-auth.js`),
  ]);
  const app = initializeApp(firebaseConfig);
  fb = { fs, auth, db: fs.getFirestore(app), authInst: auth.getAuth(app) };
  return fb;
}

// Calls cb({ [id]: listing }) now and whenever anything changes.
export async function subscribe(cb) {
  if (demoMode) {
    const read = () => { try { return JSON.parse(localStorage.getItem('xmas-listings') || '{}'); } catch { return {}; } };
    cb(read());
    window.addEventListener('storage', () => cb(read()));
    return;
  }
  const { fs, db } = await firebase();
  fs.onSnapshot(fs.collection(db, 'items'), (snap) => {
    const out = {};
    snap.forEach((d) => { out[d.id] = d.data(); });
    cb(out);
  }, (err) => console.error('Listing sync failed', err));
}

// Admin sign-in: an anonymous Firebase user registers the secret key from the
// link. Firestore rules only accept writes from users holding a valid key.
export async function signInAdmin(key) {
  if (demoMode) return true;
  if (!key) return false;
  const { fs, db, auth, authInst } = await firebase();
  const cred = await auth.signInAnonymously(authInst);
  try {
    await fs.setDoc(fs.doc(db, 'admins', cred.user.uid), { key });
    return true;
  } catch (e) {
    console.error('Admin key rejected', e);
    return false;
  }
}

export async function saveListing(id, patch) {
  const data = { ...patch, updatedAt: Date.now() };
  if (demoMode) {
    const all = JSON.parse(localStorage.getItem('xmas-listings') || '{}');
    all[id] = { ...(all[id] || {}), ...data };
    localStorage.setItem('xmas-listings', JSON.stringify(all));
    return;
  }
  const { fs, db } = await firebase();
  await fs.setDoc(fs.doc(db, 'items', String(id)), data, { merge: true });
}
