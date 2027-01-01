import { useEffect, useRef, type ReactNode, type CSSProperties } from 'react';
import { ChevronLeft, ChevronRight, X, type LucideIcon } from 'lucide-react';
import { L } from '../core/i18n';
import { S, dayOf, emit, minDate, setDate } from '../core/store';
import { addDays, longDate, today } from '../core/util';
import { haptic } from '../core/platform';

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');
export type Tone = 'ok' | 'bad' | 'warn' | 'info' | 'mut';

export function Btn({ icon: I, children, kind = '', className, ...p }: { icon?: LucideIcon; kind?: '' | 'pri' | 'ghost' | 'danger' } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={cx('btn', kind, !children && 'icon', className)} {...p}>{I && <I />}{children}</button>;
}
export function Card({ title, icon: I, aside, children, className, style }: { title?: ReactNode; icon?: LucideIcon; aside?: ReactNode; children: ReactNode; className?: string; style?: CSSProperties }) {
  return <section className={cx('card', className)} style={style}>{title && <header className="card-h"><h3>{I && <I />}{title}</h3>{aside && <div className="aside">{aside}</div>}</header>}{children}</section>;
}
export const Tag = ({ tone = 'mut', children }: { tone?: Tone; children: ReactNode }) => <span className={'tag ' + tone}>{children}</span>;
export const Empty = ({ icon: I, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) => <div className="empty"><I /><b>{title}</b>{children}</div>;
export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, ReactNode][]; onChange: (v: T) => void; label?: string }) {
  return <div className="seg" role="group" aria-label={label}>{options.map(([k, l]) => <button key={k} type="button" aria-pressed={k === value} onClick={() => { haptic(); onChange(k); }}>{l}</button>)}</div>;
}
export const Field = ({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) => <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;

export interface BarItem { k: string; label: ReactNode; v: number; color?: string; note?: ReactNode; onClick?: () => void }
/** Horizontal bars with the value always written beside them. */
export function Bars({ items, fmt, empty }: { items: BarItem[]; fmt: (n: number) => string; empty?: string }) {
  const mx = Math.max(...items.map(i => Math.abs(i.v))) || 1;
  if (!items.length) return <p className="mut pad">{empty}</p>;
  return <div className="bars">{items.map(i => {
    const body = <><span className="n" title={typeof i.label === 'string' ? i.label : undefined}>{i.label}</span><span className="tr"><i style={{ width: `${Math.abs(i.v) / mx * 100}%`, background: i.color }} /></span><span className="v num">{fmt(i.v)}{i.note}</span></>;
    return i.onClick ? <button type="button" key={i.k} onClick={i.onClick}>{body}</button> : <div key={i.k}>{body}</div>;
  })}</div>;
}
export const CAT_COLOR: Record<string, string> = { CSD: 'var(--s1)', SAFIA: 'var(--s2)', 'External (SAYGA+CAPO)': 'var(--s3)' };
export const catColor = (c: string) => CAT_COLOR[c] ?? 'var(--ink3)';
export const catName = (c: string) => (c === 'External (SAYGA+CAPO)' ? 'SAYGA + CAPO' : c);

export function Spark({ vals, color = 'currentColor', h = 40, fill = true }: { vals: number[]; color?: string; h?: number; fill?: boolean }) {
  if (vals.length < 2) return null;
  const mn = Math.min(...vals), rg = Math.max(...vals) - mn || 1, w = 200;
  const d = vals.map((v, i) => `${i ? 'L' : 'M'}${(i / (vals.length - 1) * w).toFixed(1)} ${(h - 3 - (v - mn) / rg * (h - 6)).toFixed(1)}`).join('');
  return <svg className="spark" viewBox={`0 0 ${w} ${h}`} style={{ height: h }} preserveAspectRatio="none" aria-hidden="true">{fill && <path d={`${d}L${w} ${h}L0 ${h}Z`} fill={color} opacity=".14" />}<path d={d} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" /></svg>;
}

export function DateBar() {
  const prev = S.date <= minDate(), next = S.date >= today(), ref = useRef<HTMLInputElement>(null);
  return <div className="datebar">
    <button type="button" aria-label={L('اليوم السابق', 'Previous day')} disabled={prev} onClick={() => setDate(addDays(S.date, -1))}><ChevronLeft className="flip" /></button>
    <button type="button" className="dt" onClick={() => { try { ref.current!.showPicker(); } catch { ref.current!.focus(); } }}>{longDate(S.date)}<input ref={ref} type="date" tabIndex={-1} aria-label={L('اختر التاريخ', 'Pick a date')} value={S.date} min={minDate()} max={today()} onChange={e => e.target.value && setDate(e.target.value)} /></button>
    <button type="button" aria-label={L('اليوم التالي', 'Next day')} disabled={next} onClick={() => setDate(addDays(S.date, 1))}><ChevronRight className="flip" /></button>
    {!next && <button type="button" className="now" onClick={() => setDate(today())}>{L('اليوم', 'Today')}</button>}
  </div>;
}

/* ---------- dialogs ---------- */
let stack: { id: number; node: ReactNode; wide?: boolean }[] = [], mid = 0;
export const openModal = (node: ReactNode, wide = false) => { stack = [...stack, { id: ++mid, node, wide }]; emit(); };
export const closeModal = () => { if (!stack.length) return false; stack = stack.slice(0, -1); emit(); return true; };
export const clearModals = () => { stack = []; };
export const modalOpen = () => stack.length > 0;
function Dialog({ node, wide }: { node: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    if (!ref.current!.contains(document.activeElement)) ref.current!.focus();
    return () => before?.focus?.();
  }, []);
  return <div className="modal-bg" onMouseDown={e => { if (e.target === e.currentTarget) closeModal(); }}>
    <div className={cx('modal', wide && 'wide')} role="dialog" aria-modal="true" tabIndex={-1} ref={ref} onKeyDown={e => {
      if (e.key !== 'Tab') return;
      const f = [...ref.current!.querySelectorAll<HTMLElement>('button,input,select,textarea')].filter(x => !(x as HTMLButtonElement).disabled && x.offsetParent);
      const a = f[0], z = f[f.length - 1]; if (!a) return;
      if (e.shiftKey && (document.activeElement === a || document.activeElement === ref.current)) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    }}>{node}</div></div>;
}
export const Modals = () => <>{stack.map(m => <Dialog key={m.id} {...m} />)}</>;
export const ModalHead = ({ title }: { title: ReactNode }) => <header className="modal-h"><h2>{title}</h2><Btn icon={X} kind="ghost" aria-label={L('إغلاق', 'Close')} onClick={closeModal} /></header>;
export function confirm(title: string, text: string, action: string, fn: () => void) {
  openModal(<><ModalHead title={title} /><p className="mut">{text}</p><div className="row end"><Btn onClick={closeModal}>{L('إلغاء', 'Cancel')}</Btn><Btn kind="danger" onClick={() => { closeModal(); fn(); }}>{action}</Btn></div></>);
}
export const hasData = () => Object.keys(dayOf().data).length > 0;
