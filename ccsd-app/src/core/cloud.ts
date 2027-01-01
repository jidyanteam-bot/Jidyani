/* Two ways to share the same documents: Firebase over REST (as in v1), or a direct link to the Windows app on the same network. */
import { b64utf8, safeId, unb64utf8 } from './util';
import { L } from './i18n';
import { DB } from './db';
import { linkCall, type LinkCfg } from './platform';

export interface CloudCfg { apiKey: string; projectId: string; authBase?: string; tokenBase?: string; fsBase?: string; /** direct link to a PC on the same network, instead of Firebase */ link?: LinkCfg }
interface Tok { idToken: string; refreshToken: string; exp: number; user?: string }
type Coded = Error & { code?: string };
export type SyncState = 'off' | 'idle' | 'sync' | 'ok' | 'offline' | 'err' | 'paused';

/** The person's choice: may the app use the internet? The direct link stays inside the local network and is not affected. */
export const netOn = () => localStorage.getItem('ccsd_net') !== 'off';
let viaLink = false;

const TIMEOUT = 25000;
const fail = (code: string, msg = code): Coded => Object.assign(new Error(msg), { code });

export class Firebase {
  cfg: CloudCfg | null = null;
  tok: Tok | null = null;
  on() { return !!(this.cfg?.apiKey && this.cfg.projectId); }
  /** Connected, and allowed to talk right now. */
  active() { return this.on() && (!!this.cfg!.link || netOn()); }
  private async ask<T = any>(op: string, a: object = {}): Promise<T> {
    viaLink = true;
    const r = await linkCall(this.cfg!.link!, { op, now: Date.now(), t: this.tok?.idToken, ...a });
    if (r.err) throw r.err === 'OFFLINE' ? new TypeError('offline') : fail(r.err);
    return r.v as T;
  }
  /** Returns when something changed on the PC, or after 25 s. */
  wait(seen: number) { return this.ask<number>('wait', { seen }); }
  leave() { return Promise.race([this.ask('leave'), new Promise(r => setTimeout(r, 4000))]).catch(() => {}); }
  async enrol(u: string, users: { username: string; salt?: string; hash?: string }[]) { const j = await this.ask('enrol', { u, users }); await this.setTok(j.idToken, j.refreshToken, j.expiresIn, u); }
  private ab() { return this.cfg!.authBase || 'https://identitytoolkit.googleapis.com/v1'; }
  private tb() { return this.cfg!.tokenBase || 'https://securetoken.googleapis.com/v1'; }
  private fb() { return `${this.cfg!.fsBase || 'https://firestore.googleapis.com/v1'}/projects/${this.cfg!.projectId}/databases/(default)/documents`; }

  private async post(url: string, body: unknown, form = false) {
    if (!netOn()) throw new TypeError('internet off');
    const r = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(TIMEOUT), headers: { 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json' }, body: form ? body as string : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw fail(j.error?.message || 'HTTP ' + r.status);
    return j;
  }
  async auth(kind: 'signUp' | 'signInWithPassword', u: string, p: string, keep = true) {
    viaLink = !!this.cfg!.link;
    if (this.cfg!.link) { const j = await this.ask(kind, { u, p, keep, join: !!this.cfg!.link.fresh }); if (kind === 'signInWithPassword' && this.cfg!.link.fresh) { delete this.cfg!.link.fresh; await DB.setMeta('cloud', this.cfg); } if (keep) await this.setTok(j.idToken, j.refreshToken, j.expiresIn, u); return; }
    const j = await this.post(`${this.ab()}/accounts:${kind}?key=${this.cfg!.apiKey}`, { email: u + '@ccsd-stock.app', password: p, returnSecureToken: true });
    if (keep) await this.setTok(j.idToken, j.refreshToken, j.expiresIn, u);
  }
  private async setTok(idToken: string, refreshToken: string, exp: string, user = this.tok?.user) {
    this.tok = { idToken, refreshToken, exp: Date.now() + (Number(exp) - 120) * 1000, user };
    await DB.setMeta('token', this.tok);
  }
  private async token() {
    if (!this.tok) throw fail('NO_TOKEN');
    if (Date.now() >= this.tok.exp) {
      const j = await this.post(`${this.tb()}/token?key=${this.cfg!.apiKey}`, 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(this.tok.refreshToken), true);
      await this.setTok(j.id_token, j.refresh_token, j.expires_in);
    }
    return this.tok.idToken;
  }
  async changePw(password: string) {
    if (this.cfg!.link) { const j = await this.ask('changePw', { u: this.tok?.user, p: password }); return this.setTok(j.idToken, j.refreshToken, j.expiresIn); }
    const j = await this.post(`${this.ab()}/accounts:update?key=${this.cfg!.apiKey}`, { idToken: await this.token(), password, returnSecureToken: true });
    await this.setTok(j.idToken, j.refreshToken, j.expiresIn);
  }
  private async req(method: string, path: string, body?: unknown) {
    const r = await fetch(this.fb() + path, { method, signal: AbortSignal.timeout(TIMEOUT), headers: { Authorization: 'Bearer ' + await this.token(), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 404) return null;
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw fail(j.error?.status || 'HTTP' + r.status, j.error?.message || 'HTTP ' + r.status);
    return j;
  }
  private dec(d: any) { try { return JSON.parse(d.fields.payload.stringValue); } catch { return null; } }
  async get<T>(c: string, id: string): Promise<{ v: T | null; rev: string | null }> {
    if (this.cfg!.link) return this.ask('get', { c, id });
    const d = await this.req('GET', `/${c}/${safeId(id)}`);
    return { v: d ? this.dec(d) : null, rev: d?.updateTime ?? null };
  }
  /**
   * The query field "updatedAt" is the upload time, not the edit time: other devices ask for "everything
   * since my last sync", so work typed offline hours ago must still look new when it finally arrives.
   * With rev, the write only succeeds if nobody changed the document since it was read.
   */
  async put(c: string, id: string, o: object, rev?: string | null) {
    if (this.cfg!.link) return this.ask<void>('put', { c, id, v: o, rev });
    const pre = rev === undefined ? '' : rev === null ? '?currentDocument.exists=false' : '?currentDocument.updateTime=' + encodeURIComponent(rev);
    const r = await this.req('PATCH', `/${c}/${safeId(id)}${pre}`, { fields: { payload: { stringValue: JSON.stringify(o) }, updatedAt: { integerValue: String(Date.now()) }, by: { stringValue: (o as { updatedBy?: string }).updatedBy || '' } } });
    if (r === null) throw fail('FAILED_PRECONDITION');
  }
  del(c: string, id: string) { return this.cfg!.link ? this.ask('del', { c, id }) : this.req('DELETE', `/${c}/${safeId(id)}`); }
  async since<T>(c: string, ts: number): Promise<T[]> {
    if (this.cfg!.link) return this.ask('since', { c, ts });
    const j = await this.req('POST', ':runQuery', { structuredQuery: { from: [{ collectionId: c }], where: { fieldFilter: { field: { fieldPath: 'updatedAt' }, op: 'GREATER_THAN_OR_EQUAL', value: { integerValue: String(Math.max(0, ts)) } } } } });
    return (j || []).filter((x: any) => x.document).map((x: any) => this.dec(x.document)).filter(Boolean);
  }
}
export const isConflict = (e: unknown) => /FAILED_PRECONDITION|ALREADY_EXISTS|ABORTED|HTTP409/.test(String((e as Coded)?.code));
export const isNet = (e: unknown) => e instanceof TypeError || (e as Error)?.name === 'TimeoutError' || navigator.onLine === false;

export function parseCloudInput(txt: string): CloudCfg | null {
  txt = (txt || '').trim();
  if (txt.startsWith('CCSD1:')) {
    try { const o = JSON.parse(unb64utf8(txt.slice(6).trim())); return o.k && o.p ? { apiKey: o.k, projectId: o.p } : null; } catch { return null; }
  }
  // the code itself, or a link, message or file that contains it
  const in2 = /CCSD2:\s*([A-Za-z0-9+/=_-]{40,})/.exec(txt.replace(/%3A/gi, ':').replace(/%2B/gi, '+').replace(/%2F/gi, '/').replace(/%3D/gi, '='));
  if (in2) {
    try { const o = JSON.parse(unb64utf8(in2[1])); return o.i && o.k && Array.isArray(o.h) && o.p ? { apiKey: 'link', projectId: String(o.n || 'PC'), link: { id: o.i, key: o.k, hosts: o.h.map(String), port: +o.p, fresh: true, ...(o.u && { user: String(o.u) }) } } : null; } catch { return null; }
  }
  const k = txt.match(/apiKey["'\s]*:\s*["']([^"']+)["']/), p = txt.match(/projectId["'\s]*:\s*["']([^"']+)["']/);
  return k && p ? { apiKey: k[1], projectId: p[1] } : null;
}
export const cloudCode = (c: CloudCfg) => 'CCSD1:' + b64utf8(JSON.stringify({ k: c.apiKey, p: c.projectId }));

export const linkCode = (l: LinkCfg, name: string, user?: string) => 'CCSD2:' + b64utf8(JSON.stringify({ i: l.id, k: l.key, h: l.hosts, p: l.port, n: name, u: user }));
/** The same code as a link that opens the Windows app. */
export const linkUrl = (code: string) => 'ccsd://link/' + code;
export const isUnlinked = (e: unknown) => (e as Coded)?.code === 'UNLINKED';

export function authErr(e: unknown): string {
  const c = String((e as Coded)?.code || (e as Error)?.message || '');
  if (isNet(e) && viaLink) return L('تعذر الوصول إلى الجهاز الرئيسي. تأكد أن التطبيق مفتوح عليه وأن الجهازين على الشبكة نفسها. عملك محفوظ هنا ويُرسل عند عودة الاتصال', 'The main device cannot be reached. Check that the app is open on it and both devices are on the same network. Your work is saved here and will be sent when it is back');
  if (isNet(e) && !netOn()) return L('العمل بالإنترنت متوقف من الإعدادات', 'Internet use is turned off in Settings');
  if (/UNLINKED/.test(c)) return L('ألغى الجهاز الرئيسي الربط. بياناتك محفوظة هنا. للربط من جديد امسح رمزه', 'The main device ended the link. Your data is kept here. Scan its code to link again');
  if (/LINK_KEY/.test(c)) return L('أُلغي رمز هذا الجهاز من الجهاز الرئيسي. افصله ثم امسح الرمز الجديد', 'This device’s code was cancelled on the main device. Disconnect, then scan the new code');
  if (/LINK_SIGNUP/.test(c)) return L('هذا المستخدم غير موجود على الجهاز الرئيسي. أضفه هناك أولاً من الإعدادات ← المستخدمون', 'This user does not exist on the main device. Add it there first in Settings → Users');
  if (/USER_DISABLED/.test(c)) return L('هذا الحساب موقوف', 'This account is disabled');
  if (/CLOCK/.test(c)) return L('تاريخ هذا الجهاز غير صحيح. اضبطه ثم أعد المحاولة', 'The date on this device is wrong. Set it and try again');
  if (isNet(e)) return L('لا يوجد اتصال بالإنترنت', 'No internet connection');
  if (/INVALID_LOGIN|INVALID_PASSWORD|EMAIL_NOT_FOUND|INVALID_EMAIL/.test(c)) return L('اسم المستخدم أو كلمة المرور غير صحيحة', 'Wrong username or password');
  if (/EMAIL_EXISTS/.test(c)) return L('اسم المستخدم مسجل مسبقاً', 'Username already exists');
  if (/WEAK_PASSWORD/.test(c)) return L('كلمة المرور ضعيفة: 6 أحرف على الأقل', 'Weak password: at least 6 characters');
  if (/PERMISSION|HTTP403/.test(c)) return L('قواعد Firestore تمنع الوصول. راجع خطوة Rules في إعداد المزامنة', 'Firestore rules deny access. Check the Rules step in sync setup');
  if (/API_KEY|PROJECT|CONFIGURATION|OPERATION_NOT_ALLOWED/.test(c)) return L('إعدادات الربط غير صحيحة، أو تسجيل Email/Password غير مفعّل في Firebase', 'Invalid connection settings, or Email/Password sign-in is not enabled in Firebase');
  if (/TOO_MANY/.test(c)) return L('محاولات كثيرة، حاول لاحقاً', 'Too many attempts, try later');
  if (/NO_TOKEN|TOKEN_EXPIRED|INVALID_REFRESH/.test(c)) return L('سجّل الخروج ثم الدخول مجدداً لاستئناف المزامنة', 'Sign out and in again to resume sync');
  return c;
}
