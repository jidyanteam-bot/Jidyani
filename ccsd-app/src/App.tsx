import { Component, useEffect, useState } from 'react';
import { Archive, BarChart3, BadgeCheck, Boxes, FileChartColumn, CloudOff, Link2, CloudUpload, Download, Ellipsis, House, Languages, Microscope, QrCode, LoaderCircle, Lock, LogOut, Moon, PencilLine, Cloud, CloudAlert, Search, Settings as Cog, Sun, Undo2, WifiOff, Check, TriangleAlert, type LucideIcon } from 'lucide-react';
import logo from './logo.png';
import { S, cloud, dismissToast, emit, flush, go, goBack, isAdmin, logout, toast, redo, sync, toasts, undo, useApp, type View } from './core/store';
import { L, getLang, setLang } from './core/i18n';
import { Btn, DateBar, Modals, closeModal, cx, modalOpen, openModal, ModalHead } from './ui/kit';
import { isDark, setTheme } from './ui/theme';
import { desktop, host } from './core/platform';
import { noteError } from './core/health';
import { reportStatus } from './core/status';
import { Auth, LockScreen } from './pages/Auth';
import { Home } from './pages/Home';
import { Entry } from './pages/Entry';
import { Returns } from './pages/Returns';
import { Causes } from './pages/Causes';
import { Analytics } from './pages/Analytics';
import { Product, Products } from './pages/Products';
import { Quality } from './pages/Quality';
import { Reports } from './pages/Reports';
import { ArchivePage } from './pages/Archive';
import { JoinLink, Settings } from './pages/Settings';
import { ExportDialog } from './pages/Export';
import { Pair } from './pages/Pair';
import { Palette } from './pages/Palette';

export const NAV = (): [View, string, LucideIcon][] => [
  ['home', L('الرئيسية', 'Dashboard'), House], ['entry', L('الإدخال اليومي', 'Daily entry'), PencilLine], ['returns', L('المرتجعات', 'Returns'), Undo2],
  ['causes', L('الأسباب الجذرية', 'Root causes'), Microscope], ['quality', L('الجودة و ISO', 'Quality & ISO'), BadgeCheck], ['reports', L('التقارير', 'Reports'), FileChartColumn], ['analytics', L('التحليلات', 'Analytics'), BarChart3], ['products', L('الأصناف', 'Products'), Boxes], ['archive', L('الأرشيف', 'Archive'), Archive], ['settings', L('الإعدادات', 'Settings'), Cog]];
const PAGES: Record<View, () => React.ReactNode> = { home: Home, entry: Entry, returns: Returns, causes: Causes, quality: Quality, reports: Reports, analytics: Analytics, products: Products, product: Product, archive: ArchivePage, settings: Settings };
const DATED: View[] = ['home', 'entry', 'returns', 'causes', 'analytics', 'products', 'product'];
export const openExport = () => openModal(<ExportDialog />);
export const toggleLang = () => { setLang(getLang() === 'en' ? 'ar' : 'en'); emit(); };

/** Opened with a link or a link file: the join form, filled in. */
async function openInvite() { if (S.phase !== 'app' || S.locked) return; const t = await desktop()?.invite?.(); if (!t) return; closeModal(); if (isAdmin()) openModal(<JoinLink code={t} />); else toast(L('يربط المدير هذا الجهاز', 'The admin links this device'), undefined, 'err'); }
export function App() {
  useApp();
  useEffect(() => {
    window.onAndroidBack = () => (S.phase !== 'app' || S.locked ? false : closeModal() || goBack());
    const key = (e: KeyboardEvent) => {
      if (S.phase !== 'app' || S.locked) return;
      const mod = e.ctrlKey || e.metaKey, t = e.target as HTMLElement, typing = /INPUT|TEXTAREA|SELECT/.test(t.tagName) && !t.dataset.cell;
      if (e.key === 'Escape') { closeModal(); return; }
      if (!mod) return;
      const k = e.code;
      if (k === 'KeyK') { e.preventDefault(); if (!modalOpen()) openModal(<Palette />); }
      else if (k === 'KeyE') { e.preventDefault(); if (!modalOpen()) openExport(); }
      else if (k === 'KeyS') { e.preventDefault(); void flush(); }
      else if (!typing && !t.dataset.cell && !modalOpen() && (k === 'KeyZ' || k === 'KeyY')) { e.preventDefault(); void (k === 'KeyY' || e.shiftKey ? redo() : undo()); }
      else if (/^Digit\d$/.test(k) && !modalOpen()) { e.preventDefault(); t.blur(); go(NAV()[(+k[5] + 9) % 10][0]); }
    };
    desktop()?.onGo?.(v => { if (S.phase !== 'app' || S.locked) return; closeModal(); if (v === 'link') openModal(<Pair />); else if (v in PAGES) go(v as View); });
    desktop()?.onInvite?.(() => void openInvite());
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  }, []);
  useAutoLock();
  useEffect(() => { if (S.phase === 'app' && !S.locked) void openInvite(); }, [S.phase, S.locked]);
  return <>
    {host === 'windows' && <div className="titlebar"><img src={logo} alt="" />CocaCola SD</div>}
    {S.phase === 'boot' ? <div className="splash"><img src={logo} alt="CocaCola SD" /></div>
      : S.phase === 'fatal' ? <div className="splash"><div><b>{L('تعذر فتح قاعدة البيانات', 'The database could not be opened')}</b><p>{L('أغلق أي نافذة أخرى للتطبيق ثم أعد تشغيله. بياناتك لم تُحذف.', 'Close any other window of the app and start it again. Your data has not been deleted.')}</p></div></div>
      : S.phase === 'auth' ? <Auth /> : S.locked ? <LockScreen /> : <Shell />}
    <div className="toasts" role="status">{toasts.map(t => <div key={t.id} className={cx('toast', t.kind)}><span>{t.msg}</span>{t.actions?.map(([l, f]) => <button key={l} onClick={() => { dismissToast(t.id); f(); }}>{l}</button>)}</div>)}</div>
  </>;
}

function useAutoLock() {
  useEffect(() => {
    let last = Date.now();
    const touch = () => { last = Date.now(); }, mins = () => Number(localStorage.getItem('ccsd_lock') || 0);
    const check = () => { if (S.phase === 'app' && !S.locked && mins() > 0 && Date.now() - last > mins() * 6e4) { void flush(); S.locked = true; emit(); } };
    const ev = ['pointerdown', 'keydown', 'wheel']; ev.forEach(e => addEventListener(e, touch, { passive: true }));
    const t = setInterval(check, 15000); const vis = () => { if (!document.hidden) check(); }; document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(t); ev.forEach(e => removeEventListener(e, touch)); document.removeEventListener('visibilitychange', vis); };
  }, []);
}

/** One broken page must not take the rest of the app with it. */
class Guard extends Component<{ children: React.ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError = () => ({ bad: true });
  componentDidCatch(e: unknown) { noteError(e); setTimeout(() => this.setState({ bad: false }), 1500); }
  render() { return this.state.bad ? <div className="empty"><TriangleAlert /><b>{L('توقفت هذه الصفحة، ويُعاد تحميلها', 'This page stopped and is being loaded again')}</b><p>{L('عملك محفوظ.', 'Your work is saved.')}</p></div> : this.props.children; }
}
function Shell() {
  const nav = NAV(), Page = PAGES[S.view], active = S.view === 'product' ? 'products' : S.view, title = nav.find(n => n[0] === active)![1];
  const [slim, setSlim] = useState(localStorage.getItem('ccsd_slim') === '1');
  useEffect(() => { const t = setTimeout(reportStatus, 1500); return () => clearTimeout(t); }, [S.dataV, document.documentElement.lang]);
  return <div className={cx('shell', slim && 'slim')}>
    <aside className="side">
      <button className="brand" onClick={() => { localStorage.setItem('ccsd_slim', slim ? '0' : '1'); setSlim(!slim); }} title={L('طي القائمة', 'Collapse menu')}><img src={logo} alt="" /><span>CocaCola SD<small>{L('المخزون والمرتجعات', 'Stock & returns')}</small></span></button>
      <nav>{nav.map(([v, l, I], i) => <button key={v} aria-current={active === v ? 'page' : undefined} title={`${l}  Ctrl+${(i + 1) % 10}`} onClick={() => go(v)}><I /><span>{l}</span></button>)}</nav>
      <button className="me" onClick={() => go('settings')}><i>{(S.user?.name || '?')[0].toUpperCase()}</i><span>{S.user?.name}<small>{S.user?.role === 'admin' ? L('مدير', 'Admin') : L('مستخدم', 'User')}</small></span></button>
    </aside>
    <div className="main">
      <header className="top">
        <h1>{title}</h1>
        {DATED.includes(S.view) && <DateBar />}
        <div className="grow" />
        <SaveState /><SyncState />
        {desktop()?.linkHost && <Btn icon={QrCode} onClick={() => openModal(<Pair />)}>{L('ربط جهاز', 'Link a device')}</Btn>}
        <button className="find" onClick={() => openModal(<Palette />)}><Search /><span>{L('بحث وأوامر', 'Search & commands')}</span><kbd>Ctrl K</kbd></button>
        <Btn icon={Download} className="wide-only" aria-label={L('تصدير ومشاركة', 'Export & share')} title={L('تصدير ومشاركة (Ctrl+E)', 'Export & share (Ctrl+E)')} onClick={openExport} />
        <Btn icon={isDark() ? Sun : Moon} className="wide-only" aria-label={L('المظهر', 'Theme')} title={L('تبديل المظهر', 'Switch theme')} onClick={() => setTheme(isDark() ? 'light' : 'dark')} />
        <Btn className="wide-only lang" onClick={toggleLang} title={L('English', 'العربية')}>{L('EN', 'ع')}</Btn>
      </header>
      <main key={S.view} className={'page p-' + S.view}><Guard><Page /></Guard></main>
    </div>
    <nav className="tabs">{nav.slice(0, 4).map(([v, l, I]) => <button key={v} aria-current={active === v ? 'page' : undefined} onClick={() => go(v)}><I /><span>{v === 'entry' ? L('الإدخال', 'Entry') : v === 'causes' ? L('الأسباب', 'Causes') : l}</span></button>)}
      <button aria-current={!nav.slice(0, 4).some(n => n[0] === active) ? 'page' : undefined} onClick={() => openModal(<More />)}><Ellipsis /><span>{L('المزيد', 'More')}</span></button></nav>
    <Modals />
  </div>;
}
function More() {
  useApp(); const it = (I: LucideIcon, l: string, f: () => void) => <button key={l} onClick={() => { closeModal(); f(); }}><I />{l}</button>;
  return <><ModalHead title={L('المزيد', 'More')} /><div className="menu">
    {NAV().slice(4).map(([v, l, I]) => it(I, l, () => go(v)))}
    {it(Search, L('بحث وأوامر', 'Search & commands'), () => openModal(<Palette />))}
    {it(Download, L('تصدير ومشاركة', 'Export & share'), openExport)}
    {it(isDark() ? Sun : Moon, isDark() ? L('المظهر الفاتح', 'Light theme') : L('المظهر الداكن', 'Dark theme'), () => setTheme(isDark() ? 'light' : 'dark'))}
    {it(Languages, L('English', 'العربية'), toggleLang)}
    {localStorage.getItem('ccsd_lock') && it(Lock, L('قفل الآن', 'Lock now'), () => { S.locked = true; emit(); })}
    {it(LogOut, L('تسجيل الخروج', 'Sign out'), () => void logout())}
  </div></>;
}
function SaveState() {
  if (S.save === 'idle') return null;
  const [c, I, l] = ({ saving: ['', LoaderCircle, L('جارٍ الحفظ', 'Saving')], saved: ['ok', Check, L('حُفظ', 'Saved')], error: ['bad', TriangleAlert, L('لم يُحفظ', 'Not saved')] } as const)[S.save];
  return <span className={'state ' + c}><I className={S.save === 'saving' ? 'spin' : ''} /><span>{l}</span></span>;
}
function SyncState() {
  if (S.sync === 'off') return null;
  const link = !!cloud.cfg?.link, m: Record<string, [string, LucideIcon, string]> = { paused: ['', WifiOff, L('بدون إنترنت', 'Internet off')], idle: ['', link ? Link2 : Cloud, link ? L('مرتبط', 'Linked') : L('سحابي', 'Cloud')], ok: ['ok', Cloud, L('متزامن', 'Synced')], sync: ['', CloudUpload, L('يزامن', 'Syncing')], offline: ['warn', navigator.onLine ? CloudOff : WifiOff, link && !cloud.cfg!.link!.local ? L('الجهاز الرئيسي غير متصل', 'Main device not reachable') : L('دون اتصال', 'Offline')], err: ['bad', CloudAlert, L('خطأ مزامنة', 'Sync error')] };
  const [c, I, l] = m[S.sync];
  return <button className={'state ' + c} title={S.syncErr || L('مزامنة الآن', 'Sync now')} onClick={() => void sync()}><I /><span>{l}{S.pending ? ` (${S.pending})` : ''}</span></button>;
}
