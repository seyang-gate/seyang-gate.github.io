// 데이터 저장소: 파이어베이스(실제) 또는 데모(이 기기 메모리)
import { FIREBASE_CONFIG, SUPER_ADMIN } from './config.js?v=20261222-1';

const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';

export const hasFirebase = !!(FIREBASE_CONFIG && FIREBASE_CONFIG.apiKey);

export function baysKey(bays) { return JSON.stringify((bays || []).map(st => (st || []).map(c => c && c.id))); }
function baysToMap(bays) { const m = {}; bays.forEach((st, i) => { m[String(i)] = st; }); return m; }
function mapToBays(m, n) { const out = []; for (let i = 0; i < n; i++) out.push((m && m[String(i)]) || []); return out; }
function normBlock(id, d) {
  const n = (d.labels || []).length;
  return { id, name: d.name, size: d.size, tiers: d.tiers || 5, labels: d.labels || [], order: d.order || 0, br: !!d.br, gx: (typeof d.gx === 'number') ? d.gx : null, gy: (typeof d.gy === 'number') ? d.gy : null, bays: mapToBays(d.bays, n) };
}
export function today(offset) {
  const d = new Date(Date.now() + (offset || 0) * 86400000);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
export function hhmm(ts) { const d = ts ? new Date(ts) : new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }

/* ---------- 데모 저장소 ---------- */
export function demoStore(seed) {
  const listeners = [];
  const data = { site: { name: '신대륙물류 (데모)', members: {} }, blocks: {}, jobs: {}, res: {}, logs: [] };
  seed.forEach(b => { data.blocks[b.key] = normBlock(b.key, b); });
  const ids = []; Object.values(data.blocks).forEach(b => b.bays.forEach(st => st.forEach(c => ids.push(c.id))));
  data.jobs.j1 = { car: '82가 1234', cntr: 'TEST0000001', size: '20', sh: 'AT', status: '도착', createdAt: Date.now() };
  data.res.r1 = { cntr: ids[40], sh: 'NA', date: today(0), status: '예약', createdAt: Date.now() };
  const emit = () => listeners.forEach(f => f(snapshot()));
  const snapshot = () => ({
    site: data.site, blocks: data.blocks,
    jobs: Object.entries(data.jobs).filter(([id, v]) => v.open !== false).map(([id, v]) => Object.assign({ id }, v)),
    res: Object.entries(data.res).filter(([id, v]) => v.open !== false).map(([id, v]) => Object.assign({ id }, v)),
    logs: data.logs.slice(0, 30)
  });
  let seq = 1;
  return {
    mode: 'demo',
    async signIn() { return { email: 'demo@demo', role: 'admin' }; },
    async signOut() {},
    onAuth(cb) { cb(null); },
    subscribe(siteId, cb) { listeners.push(cb); setTimeout(() => cb(snapshot()), 0); return () => {}; },
    async commit(siteId, ch) {
      Object.keys(ch.expect || {}).forEach(id => {
        if (baysKey(data.blocks[id].bays) !== ch.expect[id]) throw new Error('conflict');
      });
      Object.entries(ch.blocks || {}).forEach(([id, bays]) => { data.blocks[id] = Object.assign({}, data.blocks[id], { bays }); });
      Object.entries(ch.blockSet || {}).forEach(([id, m]) => { data.blocks[id] = Object.assign({ id, bays: [] }, data.blocks[id] || {}, m); });
      (ch.blockDel || []).forEach(id => { delete data.blocks[id]; });
      Object.entries(ch.jobs || {}).forEach(([id, p]) => { data.jobs[id] = Object.assign({}, data.jobs[id] || {}, p); });
      Object.entries(ch.res || {}).forEach(([id, p]) => { if (p === null) delete data.res[id]; else data.res[id] = Object.assign({}, data.res[id] || {}, p); });
      if (ch.log) data.logs.unshift({ id: 'l' + (seq++), t: Date.now(), txt: ch.log, by: '데모' });
      emit();
    },
    newId(prefix) { return prefix + Date.now().toString(36) + (seq++); },
    async seed() { emit(); },
    async saveMembers(siteId, members) { data.site.members = members; emit(); },
    async saveField(siteId, field, value) { data.site[field] = value; emit(); }
  };
}

/* ---------- 파이어베이스 저장소 ---------- */
export async function firebaseStore() {
  const appMod = await import(SDK + 'firebase-app.js');
  const authMod = await import(SDK + 'firebase-auth.js');
  const fs = await import(SDK + 'firebase-firestore.js');
  const app = appMod.initializeApp(FIREBASE_CONFIG);
  const auth = authMod.getAuth(app);
  let db;
  try { db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) }); }
  catch (e) { db = fs.getFirestore(app); }
  const col = (site, name) => fs.collection(db, 'sites', site, name);
  const ref = (site, name, id) => fs.doc(db, 'sites', site, name, id);
  let userEmail = '';
  return {
    mode: 'firebase',
    onAuth(cb) { authMod.onAuthStateChanged(auth, u => { userEmail = u ? (u.email || '').toLowerCase() : ''; cb(u ? { email: userEmail } : null); }); },
    async signIn(email, pw) { const r = await authMod.signInWithEmailAndPassword(auth, email.trim(), pw); return { email: r.user.email }; },
    async signOut() { await authMod.signOut(auth); },
    subscribe(site, cb, onErr) {
      const st = { site: null, blocks: {}, jobs: [], res: [], logs: [] };
      const fire = () => cb({ site: st.site, blocks: st.blocks, jobs: st.jobs, res: st.res, logs: st.logs });
      const err = e => onErr && onErr(e);
      const un = [];
      un.push(fs.onSnapshot(fs.doc(db, 'sites', site), s => { st.site = s.exists() ? s.data() : null; fire(); }, err));
      un.push(fs.onSnapshot(col(site, 'blocks'), s => { const b = {}; s.forEach(d => { b[d.id] = normBlock(d.id, d.data()); }); st.blocks = b; fire(); }, err));
      un.push(fs.onSnapshot(fs.query(col(site, 'jobs'), fs.where('open', '==', true)), s => { st.jobs = s.docs.map(d => Object.assign({ id: d.id }, d.data())); fire(); }, err));
      un.push(fs.onSnapshot(fs.query(col(site, 'res'), fs.where('open', '==', true)), s => { st.res = s.docs.map(d => Object.assign({ id: d.id }, d.data())); fire(); }, err));
      un.push(fs.onSnapshot(fs.query(col(site, 'logs'), fs.orderBy('t', 'desc'), fs.limit(30)), s => { st.logs = s.docs.map(d => Object.assign({ id: d.id }, d.data())); fire(); }, err));
      return () => un.forEach(f => f());
    },
    async commit(site, ch) {
      await fs.runTransaction(db, async tx => {
        const ids = Object.keys(ch.expect || {});
        for (const id of ids) {
          const s = await tx.get(ref(site, 'blocks', id));
          const cur = s.exists() ? normBlock(id, s.data()) : null;
          if (!s.exists() || baysKey(cur.bays) !== ch.expect[id]) throw new Error('conflict');
        }
        Object.entries(ch.blocks || {}).forEach(([id, bays]) => tx.update(ref(site, 'blocks', id), { bays: baysToMap(bays) }));
        Object.entries(ch.blockSet || {}).forEach(([id, m]) => { const o = Object.assign({}, m); if (o.bays) o.bays = baysToMap(o.bays); tx.set(ref(site, 'blocks', id), o, { merge: !o.bays }); });
        (ch.blockDel || []).forEach(id => tx.delete(ref(site, 'blocks', id)));
        Object.entries(ch.jobs || {}).forEach(([id, p]) => tx.set(ref(site, 'jobs', id), p, { merge: true }));
        Object.entries(ch.res || {}).forEach(([id, p]) => tx.set(ref(site, 'res', id), p, { merge: true }));
        if (ch.log) tx.set(fs.doc(col(site, 'logs')), { t: Date.now(), txt: ch.log, by: userEmail });
      });
    },
    newId(prefix) { return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); },
    async seed(site, siteName, seed) {
      const b = fs.writeBatch(db);
      b.set(fs.doc(db, 'sites', site), { name: siteName }, { merge: true });
      seed.forEach(x => b.set(ref(site, 'blocks', x.key), { name: x.name, size: x.size, tiers: x.tiers, labels: x.labels, order: x.order, bays: x.bays }));
      await b.commit();
    },
    async saveMembers(site, members) { return this.saveField(site, 'members', members); },
    async saveField(site, field, value) { const r = fs.doc(db, 'sites', site); try { await fs.updateDoc(r, { [field]: value }); } catch (e) { await fs.setDoc(r, { [field]: value }, { merge: true }); } },
    superAdmin: SUPER_ADMIN
  };
}
