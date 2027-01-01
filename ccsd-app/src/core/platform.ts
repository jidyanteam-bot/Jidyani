/* One interface over the three hosts: Windows (Electron preload), Android (WebView bridge), browser. */
import { bytesToB64 } from './util';

interface AndroidBridge {
  setDark(d: boolean): void; copy(t: string): void;
  saveFile(name: string, mime: string, b64: string): boolean;
  shareLast?(): void; shareText?(t: string): void; print?(title: string): void; openUrl?(u: string): void;
  autoBackup?(name: string, text: string): boolean; listBackups?(): string; readBackup?(name: string): string;
  canBiometric?(): boolean; biometric?(title: string, cancel: string): void; haptic?(): void;
  call?(id: number, op: string, arg: string): void; voice?(on: boolean): void; status?(json: string): void; reminder?(): string; setReminder?(t: string): void; allowBackground?(): void; backgroundAllowed?(): boolean;
  link?(id: number, cfg: string, text: string): void; linkTake?(id: number): string; deviceName?(): string;
}
interface Desktop {
  saveFile(name: string, data: Uint8Array): Promise<string | null>; reveal(path: string): void;
  pdf(name: string, landscape: boolean): Promise<string | null>;
  autoBackup(name: string, text: string): Promise<boolean>; listBackups(): Promise<BackupInfo[]>; readBackup(name: string): Promise<string>;
  openBackups(): void; openUrl(u: string): void; setDark(d: boolean): void;
  linkHost(action: 'info' | 'start' | 'stop' | 'rotate'): Promise<LinkInfo | null>; linkLocal(msg: object): Promise<LinkReply>; linkAsk(cfg: LinkCfg, text: string): Promise<string>;
  onLink(fn: () => void): void; linkBackground(on?: boolean): Promise<boolean>; firewall(): Promise<boolean>; deviceName: string;
  onFlush(fn: () => Promise<void>): void; version: string;
}
export interface LinkCfg { id: string; key: string; hosts: string[]; port: number; /** this PC is itself the meeting point */ local?: boolean }
export interface LinkReply { v?: unknown; err?: string }
export interface LinkInfo { link: LinkCfg; name: string; running: boolean; devices: { name: string; user: string; at: number }[] }
export interface BackupInfo { name: string; size: number; at: number }
declare global { interface Window { AndroidBridge?: AndroidBridge; desktop?: Desktop; __bio?: (ok: boolean) => void; onAndroidBack?: () => boolean; flushSave?: () => Promise<void>; __link?: (id: number) => void; __hub?: () => void; __voice?: (type: string, value: string) => void } }

const A = () => window.AndroidBridge, D = () => window.desktop;
export const host: 'android' | 'windows' | 'web' = A() ? 'android' : D() ? 'windows' : 'web';
export const APP_VERSION: string = __APP_VERSION__;

/** Returns where the file went, or null when cancelled/failed. */
export async function saveFile(name: string, data: Uint8Array | string, mime: string): Promise<{ where: string; open?: () => void; share?: () => void } | null> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const a = A(), d = D();
  if (a) return a.saveFile(name, mime, bytesToB64(bytes)) ? { where: name, share: a.shareLast && (() => a.shareLast!()) } : null;
  if (d) { const path = await d.saveFile(name, bytes); return path ? { where: name, open: () => d.reveal(path) } : null; }
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime })), el = document.createElement('a');
  el.href = url; el.download = name; el.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  return { where: name };
}
/** Prints the #print container: a PDF on Windows, the system print/PDF dialog elsewhere. */
export async function printPdf(name: string, landscape: boolean): Promise<(() => void) | null | undefined> {
  const a = A(), d = D();
  if (d) { const path = await d.pdf(name, landscape); return path ? () => d.reveal(path) : null; }
  if (a?.print) a.print(name); else window.print();
  return undefined;
}
export async function copyText(t: string) {
  if (A()) { A()!.copy(t); return true; }
  try { await navigator.clipboard.writeText(t); return true; } catch { return false; }
}
export const canShareText = () => !!A()?.shareText;
export const shareText = (t: string) => A()?.shareText?.(t);
export const openUrl = (u: string) => { if (A()?.openUrl) A()!.openUrl!(u); else if (D()) D()!.openUrl(u); else window.open(u, '_blank', 'noopener'); };
export const setHostDark = (dark: boolean) => { A()?.setDark(dark); D()?.setDark(dark); };
export const haptic = () => { if (A()?.haptic) A()!.haptic!(); };

export const hasAutoBackup = () => !!(A()?.autoBackup || D());
export const autoBackup = async (name: string, text: string) => (A()?.autoBackup ? A()!.autoBackup!(name, text) : D() ? D()!.autoBackup(name, text) : false);
export const listBackups = async (): Promise<BackupInfo[]> => (A()?.listBackups ? JSON.parse(A()!.listBackups!()) : D() ? D()!.listBackups() : []);
export const readBackup = async (n: string) => (A()?.readBackup ? A()!.readBackup!(n) : D()!.readBackup(n));
export const openBackups = () => D()?.openBackups();

export const canBiometric = () => { try { return !!A()?.canBiometric?.(); } catch { return false; } };
export const biometric = (title: string, cancel: string) => new Promise<boolean>(res => { window.__bio = ok => res(ok); A()!.biometric!(title, cancel); });

/* ---------- direct link (sealed messages over the local network; the key work is done by the host) ---------- */
export const canLink = () => !!(A()?.link || D()?.linkAsk);
export const canHostLink = () => !!hub();
export const desktop = () => D();
const waiting = new Map<number, (text: string) => void>(); let linkSeq = 0;
function later(start: (id: number) => void) {
  window.__link = id => { const f = waiting.get(id); waiting.delete(id); f?.(A()!.linkTake!(id)); };
  return new Promise<string>(res => { const id = ++linkSeq; waiting.set(id, res); start(id); });
}
const androidLink = (cfg: LinkCfg, text: string) => later(id => A()!.link!(id, JSON.stringify(cfg), text));
/** Longer work done by the Android part of the app. */
async function android<T>(op: string, arg = ''): Promise<T> {
  const r = JSON.parse(await later(id => A()!.call!(id, op, arg))) as LinkReply; if (r.err) throw new Error(r.err); return r.v as T;
}
type Hub = Pick<Desktop, 'linkHost' | 'linkLocal' | 'onLink'>;
const phoneHub: Hub = {
  linkHost: a => android<LinkInfo | null>(({ info: 'hubInfo', start: 'hubStart', stop: 'hubStop', rotate: 'hubRotate' } as const)[a]),
  linkLocal: async m => JSON.parse(await later(id => A()!.call!(id, 'hub', JSON.stringify(m)))),
  onLink: f => { window.__hub = f; },
};
/** This device as the meeting point for the others: the Windows app, or the phone itself. */
export const hub = (): Hub | undefined => (D()?.linkHost ? D() : A()?.call ? phoneHub : undefined);

/* ---------- abilities of the phone: everything runs on the device ---------- */
export const canHear = () => !!A()?.voice;
export const listen = (on: boolean, f?: (type: string, value: string) => void) => { window.__voice = f; A()?.voice?.(on); };
export const canRead = () => !!A()?.call;
export interface PhotoWord { t: string; x: number; y: number; w: number; h: number; a?: number }
export const readPhoto = (jpegB64: string) => android<PhotoWord[]>('read', jpegB64);
export const readCodes = (jpegB64: string) => android<string[]>('codes', jpegB64);
export const phone = () => (A()?.status ? A()! : undefined);

export async function linkCall(cfg: LinkCfg, msg: object): Promise<LinkReply> {
  const a = A(), d = D();
  if (cfg.local) return hub()?.linkLocal(msg) ?? { err: 'OFFLINE' };
  const text = JSON.stringify({ ...msg, d: a?.deviceName?.() ?? d?.deviceName ?? 'web' });
  try { return JSON.parse(a?.link ? await androidLink(cfg, text) : d ? await d.linkAsk(cfg, text) : '{"err":"OFFLINE"}'); } catch { return { err: 'OFFLINE' }; }
}
