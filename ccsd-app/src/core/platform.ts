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
  hear(on: boolean): Promise<void>; sound(samples: Float32Array): void; onHeard(fn: (type: string, value: string) => void): void;
  read(image: Uint8Array): Promise<PhotoWord[]>; readPdf(pdf: Uint8Array): Promise<PdfPage[]>; codes(image: Uint8Array): Promise<string[]>;
  screens(): Promise<{ id: string; name: string; image: string }[]>; grab(id: string): Promise<Uint8Array>;
  status(json: string): Promise<void>; native(set?: Partial<PcSettings>): Promise<PcSettings>; onNative(fn: () => void): void; onGo(fn: (view: string) => void): void;
  /** a link or link file this app was opened with */ invite(): Promise<string>; onInvite(fn: () => void): void;
  helloReady(): Promise<boolean>; hello(title: string): Promise<boolean>;
}
/** What the Windows app does around its window. */
export interface PcSettings { reminder: string; background: boolean; widget: boolean }
/** A page of a PDF: its words, and its picture when it was a scan. */
export interface PdfPage { words: PhotoWord[]; image?: string; w?: number; h?: number }
export interface LinkCfg { id: string; key: string; hosts: string[]; port: number; /** this PC is itself the meeting point */ local?: boolean; /** scanned just now, not signed in yet */ fresh?: boolean; /** the account on the other device, to save typing */ user?: string }
export interface LinkReply { v?: unknown; err?: string }
export interface LinkInfo { link: LinkCfg; name: string; running: boolean; devices: { id: string; pc?: boolean; name: string; user: string; at: number }[] }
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

let hello = false;
/** Windows Hello needs a moment to answer whether it is set up. */
export const bioReady: Promise<boolean> = D()?.helloReady ? D()!.helloReady().then(v => (hello = v), () => false) : Promise.resolve(false);
export const canBiometric = () => { try { return hello || !!A()?.canBiometric?.(); } catch { return false; } };
export const biometric = (title: string, cancel: string) => new Promise<boolean>(res => { if (D()) { D()!.hello(title).then(res, () => res(false)); return; } window.__bio = ok => res(ok); A()!.biometric!(title, cancel); });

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

/* ---------- speech, paper and barcodes: everything runs on the device ---------- */
export const canHear = () => !!(A()?.voice || D()?.hear);
export const listen = (on: boolean, f?: (type: string, value: string) => void) => { window.__voice = f; if (A()) A()!.voice?.(on); else void micTo(on); };
let mic: (() => void) | undefined, micTurn = 0;
/** Windows: the page takes the sound and the speech engine, a separate process of the app, turns it into text. */
async function micTo(on: boolean) {
  const d = D()!, turn = ++micTurn; mic?.(); mic = undefined; if (!on) { void d.hear(false); return; }
  const say = (type: string, value = '') => { if (turn === micTurn) window.__voice?.(type, value); };
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true } }), ctx = new AudioContext({ sampleRate: 16000 }), src = ctx.createMediaStreamSource(s), p = ctx.createScriptProcessor(2048, 1, 1), stop = () => { p.onaudioprocess = null; p.disconnect(); src.disconnect(); s.getTracks().forEach(t => t.stop()); void ctx.close(); };
    if (turn !== micTurn) { stop(); return; }
    mic = stop; await d.hear(true); await ctx.resume(); s.getTracks()[0].onended = () => say('error'); p.onaudioprocess = e => d.sound(new Float32Array(e.inputBuffer.getChannelData(0))); src.connect(p); p.connect(ctx.destination);
  } catch (e) { say((e as Error).name === 'NotAllowedError' ? 'denied' : (e as Error).name === 'NotFoundError' ? 'none' : 'error'); }
}
D()?.onHeard?.((type, value) => window.__voice?.(type, value));
export const canRead = () => !!(A()?.call || D()?.read);
export interface PhotoWord { t: string; x: number; y: number; w: number; h: number; a?: number; c?: number }
const raw = (b64: string) => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
export const readPhoto = (jpegB64: string) => (D() ? D()!.read(raw(jpegB64)) : android<PhotoWord[]>('read', jpegB64));
export const readCodes = (jpegB64: string) => (D() ? D()!.codes(raw(jpegB64)) : android<string[]>('codes', jpegB64));
export const phone = () => (A()?.status ? A()! : undefined);

/** Two phones of the same model are still two devices. */
const deviceId = () => { let i = localStorage.getItem('ccsd_device'); if (!i) localStorage.setItem('ccsd_device', i = [...crypto.getRandomValues(new Uint8Array(12))].map(x => x.toString(16).padStart(2, '0')).join('')); return i; };
export async function linkCall(cfg: LinkCfg, msg: object): Promise<LinkReply> {
  const a = A(), d = D();
  if (cfg.local) return hub()?.linkLocal(msg) ?? { err: 'OFFLINE' };
  const text = JSON.stringify({ ...msg, i: deviceId(), pc: !!d, d: a?.deviceName?.() ?? d?.deviceName ?? 'web' });
  try { return JSON.parse(a?.link ? await androidLink(cfg, text) : d ? await d.linkAsk(cfg, text) : '{"err":"OFFLINE"}'); } catch { return { err: 'OFFLINE' }; }
}
