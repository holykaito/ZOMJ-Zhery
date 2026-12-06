// Online accounts + cloud save on Supabase (free tier), plain fetch against GoTrue + PostgREST (no SDK).
// Accounts are username + password mapped to a hidden email; guests use Supabase anonymous sign-in and can upgrade.
// The whole local save is stored as one JSON row per user (table `saves`, RLS: own row only).
import { prog, playerAvgLevel } from './progress';
import { applyOps, type AdminOp } from './adminOps';
import { load, importSave, isPristine, clearLocalSave, setSaveHook } from './storage';

const URL_ = 'https://ojossjmstulivbsovmfn.supabase.co';
const KEY = 'sb_publishable_yte7HxalX-SBN3u_Yu64aw_FDo5GI-C';
const SESSION_KEY = 'zomj-auth-v1';
const META_KEY = 'zomj-cloud-meta-v1';
/** hidden-email domains: the first is tried first; the fallback is used only if the server rejects it as invalid */
const DOMAINS = ['zomj.local', 'gmail.com'];

interface Session { access_token: string; refresh_token: string; expires_at: number; uid: string; anon: boolean; username: string }
interface Meta { uid: string; rev: number; dirty: boolean }
export type CloudStatus = 'out' | 'guest' | 'user';
export interface CloudState {
  status: CloudStatus; username: string; busy: boolean; msg: string; syncedAt: number;
  /** local and cloud both changed: the player picks one */
  conflict: { cloudAt: string } | null;
  isAdmin: boolean;
  maintenance: boolean | null;
  /** messages about admin changes just applied to this account, shown once */
  notices: string[];
}

let session: Session | null = null;
let conflictRow: { data: unknown; rev: number } | null = null;
const st: CloudState = { status: 'out', username: '', busy: false, msg: '', syncedAt: 0, conflict: null, isAdmin: false, maintenance: null, notices: [] };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());
export const cloudState = () => st;
export const onCloudChange = (f: () => void) => { listeners.add(f); return () => listeners.delete(f); };

const rd = <T>(k: string): T | null => { try { const r = localStorage.getItem(k); return r ? (JSON.parse(r) as T) : null; } catch { return null; } };
const wr = (k: string, v: unknown) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };
const meta = (): Meta => { const m = rd<Meta>(META_KEY); return m && session && m.uid === session.uid ? m : { uid: '', rev: 0, dirty: false }; };
const setMeta = (m: Meta) => wr(META_KEY, m);

class ApiError extends Error { constructor(public status: number, public code: string, msg: string) { super(msg); } }

async function http(path: string, init: RequestInit & { token?: string | null } = {}) {
  const { token, ...rest } = init;
  const res = await fetch(URL_ + path, {
    ...rest,
    headers: { apikey: KEY, 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? KEY}`, ...(rest.headers ?? {}) },
  });
  const text = await res.text();
  let body: any = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!res.ok) throw new ApiError(res.status, body?.error_code ?? body?.code ?? String(res.status), body?.msg ?? body?.message ?? body?.error_description ?? String(res.status));
  return body;
}

// ------------------------------------------------------------------ helpers
export const validUsername = (u: string) => /^[a-z0-9_]{3,16}$/.test(u);
const email = (u: string, i = 0) => (i === 0 ? `${u}@${DOMAINS[0]}` : `zomj.${u}@${DOMAINS[i]}`);

function vn(e: unknown): string {
  if (e instanceof ApiError) {
    const c = e.code, m = e.message.toLowerCase();
    if (c === 'user_already_exists' || c === 'email_exists' || m.includes('already') || m.includes('profiles_username_key') || m.includes('da co nguoi dung')) return 'Tên này đã có người dùng.';
    if (c === 'invalid_credentials' || m.includes('invalid login')) return 'Sai tên hoặc mật khẩu.';
    if (c === 'weak_password') return 'Mật khẩu quá yếu (tối thiểu 6 ký tự).';
    if (c === 'over_request_rate_limit' || e.status === 429) return 'Thao tác quá nhanh, thử lại sau ít phút.';
    if (c === 'anonymous_provider_disabled') return 'Chưa bật đăng nhập khách trên máy chủ.';
    return `Lỗi máy chủ (${e.status}): ${e.message}`;
  }
  return 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.';
}

function applyAuth(r: any, username?: string) {
  const u = r.user ?? r;
  if (session?.uid !== u.id) { st.isAdmin = false; st.maintenance = null; }
  session = {
    access_token: r.access_token, refresh_token: r.refresh_token,
    expires_at: r.expires_at ?? Math.floor(Date.now() / 1000) + (r.expires_in ?? 3600),
    uid: u.id, anon: !!u.is_anonymous, username: username ?? u.user_metadata?.username ?? '',
  };
  wr(SESSION_KEY, session);
  publish();
}

function publish() {
  st.status = !session ? 'out' : session.anon ? 'guest' : 'user';
  st.username = session?.username ?? '';
  emit();
}

async function token(): Promise<string | null> {
  if (!session) return null;
  if (session.expires_at - 60 < Date.now() / 1000) {
    try {
      const r = await http('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: session.refresh_token }) });
      applyAuth(r, session.username);
    } catch (e) {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) { session = null; wr(SESSION_KEY, null); publish(); }
      return null;
    }
  }
  return session?.access_token ?? null;
}

// ------------------------------------------------------------------ account actions
async function run(fn: () => Promise<void>) {
  st.busy = true; st.msg = ''; emit();
  try { await fn(); } catch (e) { st.msg = vn(e); }
  st.busy = false; emit();
}

const isInvalidEmail = (e: unknown) => e instanceof ApiError && (e.code === 'email_address_invalid' || e.message.toLowerCase().includes('invalid'));

export const signUp = (username: string, password: string) => run(async () => {
  for (let i = 0; i < DOMAINS.length; i++) {
    try {
      const r = await http('/auth/v1/signup', { method: 'POST', body: JSON.stringify({ email: email(username, i), password, data: { username } }) });
      if (!r.access_token) throw new ApiError(400, 'confirm', 'Máy chủ đang yêu cầu xác nhận email, hãy tắt "Confirm email".');
      applyAuth(r, username);
      await sync();
      return;
    } catch (e) { if (!(isInvalidEmail(e) && i < DOMAINS.length - 1)) throw e; }
  }
});

export const signIn = (username: string, password: string) => run(async () => {
  for (let i = 0; i < DOMAINS.length; i++) {
    try {
      const r = await http('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: email(username, i), password }) });
      applyAuth(r, username);
      await sync();
      return;
    } catch (e) { if (!(e instanceof ApiError && e.status >= 400 && e.status < 500 && i < DOMAINS.length - 1)) throw e; }
  }
});

export const playAsGuest = () => run(async () => {
  const r = await http('/auth/v1/signup', { method: 'POST', body: JSON.stringify({ data: {} }) });
  applyAuth(r, '');
  await sync();
});

/** Turn the guest account into a real one; the cloud save stays attached. */
export const upgradeGuest = (username: string, password: string) => run(async () => {
  const t = await token();
  if (!t) throw new Error('offline');
  let done = false;
  for (let i = 0; i < DOMAINS.length && !done; i++) {
    try {
      await http('/auth/v1/user', { method: 'PUT', token: t, body: JSON.stringify({ email: email(username, i), password, data: { username } }) });
      done = true;
    } catch (e) { if (!(isInvalidEmail(e) && i < DOMAINS.length - 1)) throw e; }
  }
  const u = await http('/auth/v1/user', { token: t });
  if (!u.email) throw new ApiError(400, 'confirm', 'Máy chủ đang yêu cầu xác nhận email, hãy tắt "Confirm email".');
  session = { ...session!, anon: false, username };
  wr(SESSION_KEY, session);
  publish();
  await sync();
});

export async function signOut() {
  if (session && meta().dirty) await push().catch(() => {});
  try { const t = session?.access_token; if (t) await http('/auth/v1/logout', { method: 'POST', token: t }); } catch { /* ignore */ }
  session = null; conflictRow = null; st.conflict = null; st.isAdmin = false; st.notices = [];
  wr(SESSION_KEY, null); wr(META_KEY, null); wr('zomj-offline-ok', null);
  clearLocalSave();
  publish();
}

// ------------------------------------------------------------------ cloud save
interface Row { data: unknown; rev: number; updated_at: string }
async function fetchRow(t: string): Promise<Row | null> {
  const rows = await http(`/rest/v1/saves?user_id=eq.${session!.uid}&select=data,rev,updated_at`, { token: t });
  return rows?.[0] ?? null;
}

/** Upload the local save. Returns false when the cloud copy moved on (caller re-syncs). */
async function push(force?: number): Promise<boolean> {
  const t = await token();
  if (!t || !session) return false;
  const m = meta();
  const rev = force ?? m.rev;
  const data = load();
  if (rev === 0) {
    try {
      await http('/rest/v1/saves', { method: 'POST', token: t, body: JSON.stringify({ user_id: session.uid, data, rev: 1 }) });
    } catch (e) { if (e instanceof ApiError && e.status === 409) return false; throw e; }
    setMeta({ uid: session.uid, rev: 1, dirty: false });
  } else {
    const rows = await http(`/rest/v1/saves?user_id=eq.${session.uid}&rev=eq.${rev}`, {
      method: 'PATCH', token: t, headers: { Prefer: 'return=representation' }, body: JSON.stringify({ data, rev: rev + 1 }),
    });
    if (!rows?.length) return false;
    setMeta({ uid: session.uid, rev: rev + 1, dirty: false });
  }
  st.syncedAt = Date.now();
  return true;
}

let pulled: (() => void) | null = null;
/** the UI registers how to refresh itself after a cloud save replaced the local one */
export const onPulled = (f: () => void) => { pulled = f; };

/** Reconcile local and cloud. Safe to call any time while signed in. */
export async function sync(): Promise<void> {
  await syncSave();
  await afterSync();
}

async function syncSave(): Promise<void> {
  const t = await token();
  if (!t || !session) return;
  const row = await fetchRow(t);
  const m = meta();
  if (!row) {
    // first login: the local save becomes the cloud save (migration)
    if (!(await push(0))) return syncSave();
    return;
  }
  if (m.uid === session.uid && m.rev === row.rev) {
    if (m.dirty) { if (!(await push())) return syncSave(); } else st.syncedAt = Date.now();
    return;
  }
  const takeCloud = () => {
    importSave(row.data);
    setMeta({ uid: session!.uid, rev: row.rev, dirty: false });
    conflictRow = null; st.conflict = null; st.syncedAt = Date.now();
    pulled?.();
  };
  if (isPristine() || (m.uid === session.uid && !m.dirty)) { takeCloud(); return; }
  conflictRow = row;
  st.conflict = { cloudAt: row.updated_at };
  emit();
}

/** Fetch + apply admin_ops (gifts) not yet applied to this account. Called on sync and polled while playing. */
async function applyPendingOps(t: string) {
  if (!session) return;
  const pend = await http(`/rest/v1/admin_ops?user_id=eq.${session.uid}&applied_at=is.null&select=id,op,note&order=id`, { token: t });
  if (!pend?.length) return;
  // claim first so a retry never applies the same gift twice
  const ids = pend.map((r: any) => r.id).join(',');
  const claimed = await http(`/rest/v1/admin_ops?id=in.(${ids})&applied_at=is.null`, {
    method: 'PATCH', token: t, headers: { Prefer: 'return=representation' }, body: JSON.stringify({ applied_at: new Date().toISOString() }),
  });
  const rows = (claimed ?? []) as { op: AdminOp; note: string | null }[];
  const done = applyOps(rows.map((r) => r.op));
  if (done.length) { st.notices.push(...rows.map((r, i) => `${done[i] ?? 'cập nhật'}${r.note ? ` (${r.note})` : ''}`)); onGift?.(done); }
}
let onGift: ((d: string[]) => void) | null = null;
export const onAdminGift = (f: (d: string[]) => void) => { onGift = f; };
/** poll for admin gifts (every few seconds from the UI) */
export async function pollAdminOps() {
  try { const t = await token(); if (!t || !session || st.conflict) return; await applyPendingOps(t); emit(); } catch { /* offline */ }
}

/** Admin flag + pending admin operations (gifts, gold, levels) for this account. */
async function afterSync() {
  const t = await token();
  if (!t || !session || st.conflict) return;
  try {
    const pr = await http(`/rest/v1/profiles?user_id=eq.${session.uid}&select=is_admin`, { token: t });
    st.isAdmin = !!pr?.[0]?.is_admin;
    await applyPendingOps(t);
  } catch { /* phase1b.sql not run yet or offline: ignore */ }
  emit();
  void publishDefense();
}

export async function adminListUsers(q: string): Promise<{ user_id: string; username: string | null; is_admin: boolean; gold: number; saved_at: string | null }[]> {
  const t = await token();
  return http('/rest/v1/rpc/admin_list_users', { method: 'POST', token: t, body: JSON.stringify({ q }) });
}
export type AdminUserRow = { user_id: string; username: string | null; is_admin: boolean; gold: number; saved_at: string | null; created_at?: string | null; total?: number };
/** Every player (paged, optional name filter); falls back to the old 30-row search if phase8-admin-users.sql was not run. */
export async function adminListAll(q: string, off = 0, lim = 100): Promise<AdminUserRow[]> {
  try { return (await adminRpc('admin_list_all', { q, lim, off })) ?? []; }
  catch (e) { if (off === 0) return adminListUsers(q); throw e; }
}
export const adminWipeUser = (target: string) => adminRpc('admin_wipe_user', { target });
export const adminDeleteUser = (target: string) => adminRpc('admin_delete_user', { target });
export const adminSendOp = async (target: string, op: AdminOp, note = '') => {
  const t = await token();
  await http('/rest/v1/rpc/admin_send_op', { method: 'POST', token: t, body: JSON.stringify({ target, op, note }) });
  if (target === session?.uid) await afterSync(); // own account: apply right away
};
/** Log a finished match for the admin dashboard (fire and forget; silently skipped offline). */
export async function logMatch(m: { mode: string; deck: string[]; opp: string[]; result: 'win' | 'lose' | 'draw'; secs: number }) {
  try {
    const t = await token();
    if (!t || !session) return;
    await http('/rest/v1/matches', { method: 'POST', token: t, body: JSON.stringify({ user_id: session.uid, mode: m.mode, deck: m.deck, opp_deck: m.opp, result: m.result, secs: Math.round(m.secs) }) });
  } catch { /* ignore */ }
}
/** Newest active system announcement (table announcements, public read). */
export async function fetchAnnouncements(): Promise<{ id: number; body: string }[]> {
  try { const r = await http('/rest/v1/announcements?active=eq.true&select=id,body&order=id.desc&limit=20'); return Array.isArray(r) ? r : []; } catch { return []; }
}
export const adminAnnounce = (body: string) => adminRpc('admin_announce_add', { p_body: body });
export const adminAnnounceOff = (id: number) => adminRpc('admin_announce_off', { p_id: id });
/** Live card data shared by every player (table card_balance, readable without signing in). */
export async function fetchBalance(): Promise<{ cards: Record<string, any>; at: string } | null> {
  try {
    const r = await http('/rest/v1/card_balance?id=eq.1&select=data,updated_at');
    const row = r?.[0];
    return row ? { cards: row.data?.cards ?? {}, at: row.updated_at } : null;
  } catch { return null; }
}
export const adminSetBalance = async (cards: Record<string, any>) => {
  const t = await token();
  await http('/rest/v1/rpc/admin_set_balance', { method: 'POST', token: t, body: JSON.stringify({ p: { cards } }) });
};
export const adminSendOpAll = async (op: AdminOp, note = ''): Promise<number> => {
  const t = await token();
  return Number(await http('/rest/v1/rpc/admin_send_op_all', { method: 'POST', token: t, body: JSON.stringify({ op, note }) })) || 0;
};
export async function adminRpc<T = any>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const t = await token();
  return http(`/rest/v1/rpc/${fn}`, { method: 'POST', token: t, body: JSON.stringify(args) });
}

let statusRevision = 0;

/** Check maintenance and record activity for the signed-in player. Keep the last status if offline. */
export async function refreshGameStatus() {
  try {
    const t = await token();
    if (session && !t) return;
    const uid = session?.uid;
    const revision = ++statusRevision;
    const r: { maintenance: boolean; is_admin: boolean } = await http('/rest/v1/rpc/game_status', {
      method: 'POST', token: t, body: '{}',
    });
    if (typeof r?.maintenance !== 'boolean' || typeof r.is_admin !== 'boolean') return;
    if (session?.uid !== uid || revision !== statusRevision) return;
    if (st.maintenance === r.maintenance && st.isAdmin === r.is_admin) return;
    st.maintenance = r.maintenance;
    st.isAdmin = r.is_admin;
    emit();
  } catch { /* offline or phase11 not installed yet */ }
}

export async function adminSetMaintenance(enabled: boolean) {
  const uid = session?.uid;
  const maintenance = await adminRpc<boolean>('admin_set_maintenance', { enabled });
  if (session?.uid !== uid) return;
  statusRevision++;
  st.maintenance = maintenance;
  emit();
}

export const adminPlayerPresence = (targets: string[]) => adminRpc<string[]>('admin_player_presence', { targets });

/** Publish my defence deck so other players can meet it in Phá kết giới. */
export async function publishDefense() {
  try {
    const t = await token();
    if (!t || !session || session.anon || !session.username) return;
    const b = prog().barrier, d = load();
    const deck = (d.decks[b.defense ?? 0] ?? d.decks[0]).cards;
    if (deck.length !== 10) return;
    await http('/rest/v1/barrier_defense?on_conflict=user_id', {
      method: 'POST', token: t, headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ user_id: session.uid, name: session.username, points: b.points, level: playerAvgLevel(), deck, updated_at: new Date().toISOString() }),
    });
  } catch { /* phase1d.sql not run yet or offline */ }
}
export async function barrierOpponents(points: number): Promise<{ uid: string; name: string; points: number; level: number; deck: string[] }[]> {
  try {
    const t = await token();
    if (!t || !session) return [];
    const rows = await http('/rest/v1/rpc/barrier_opponents', { method: 'POST', token: t, body: JSON.stringify({ my_points: points, n: 2 }) });
    return (rows ?? []).map((r: any) => ({ uid: r.user_id, name: r.name, points: r.points, level: r.level, deck: r.deck }));
  } catch { return []; }
}
export const myUid = () => session?.uid ?? '';
/** Authenticated REST call for modules built on top of cloud (rank, market, pvp). Throws when signed out. */
export async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const t = await token();
  if (!t) throw new Error('offline');
  return http(path, { ...init, token: t });
}
export const pushNotice = (m: string) => { st.notices.push(m); emit(); };
export const myName = () => session?.username ?? '';
export const isUser = () => !!session && !session.anon;
export const clearNotices = () => { st.notices = []; emit(); };
export const adminErr = vn;

export const resolveConflict = (useCloud: boolean) => run(async () => {
  const row = conflictRow;
  if (!row || !session) return;
  if (useCloud) {
    importSave(row.data);
    setMeta({ uid: session.uid, rev: row.rev, dirty: false });
    pulled?.();
  } else if (!(await push(row.rev))) { conflictRow = null; st.conflict = null; await sync(); return; }
  conflictRow = null; st.conflict = null; st.syncedAt = Date.now();
  await afterSync();
});

export const syncNow = () => run(sync);

// ------------------------------------------------------------------ auto upload
let timer: ReturnType<typeof setTimeout> | undefined;
let pushing = false;
function queue() {
  if (!session || st.conflict) return;
  const m = meta();
  if (m.uid) setMeta({ ...m, dirty: true });
  clearTimeout(timer);
  timer = setTimeout(async () => {
    if (pushing || !session || st.conflict) return;
    pushing = true;
    try { if (!(await push())) await sync(); else void publishDefense(); } catch { /* offline: stays dirty, retried on next save */ }
    pushing = false;
    emit();
  }, 4000);
}

/** Call once at startup. */
export async function initCloud() {
  setSaveHook(queue);
  session = rd<Session>(SESSION_KEY);
  publish();
  if (!session) return;
  try { await sync(); } catch { /* offline: play locally, retry later */ }
  emit();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && session && !st.conflict && meta().dirty) { clearTimeout(timer); push().catch(() => {}); }
  });
}

// ---- Xăm cầu phúc (supabase/phase7-blessing.sql)
export const BLESS_ITEMS: { id: string; label: string; reward: string }[] = [
  { id: 'q30', label: 'Đủ 30Q', reward: '2 rương bạc' },
  { id: 'encounter', label: 'Đã đi Encounter', reward: '2 rương bạc' },
  { id: 'guild_barrier', label: 'Đã phá đủ lượt kết giới hội', reward: '2 rương bạc' },
  { id: 'rift', label: 'Đã đi Rift', reward: '1 rương vàng' },
  { id: 'lan', label: 'Đã đi Lân', reward: '1 rương vàng' },
  { id: 'ghost_gate', label: 'Đã đi cổng ma', reward: '1 rương vàng' },
  { id: 'guild_boss', label: 'Đã đi Boss hội', reward: '1 rương vàng' },
  { id: 'ultra', label: 'Đạt top Ultra Boss', reward: '1 rương kim cương' },
];
export const blessLabel = (id: string) => BLESS_ITEMS.find((b) => b.id === id)?.label ?? id;
export const blessToday = async (): Promise<{ item: string; status: string }[]> => (await adminRpc('blessing_today')) ?? [];
export const blessSubmit = async (items: string[]): Promise<string[]> => (await adminRpc('blessing_submit', { items })) ?? [];
