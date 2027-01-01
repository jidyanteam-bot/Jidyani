/* Three ways to enter figures without typing, all on the device: speech, a photo of a printed report, barcodes. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Check, ImageUp, Mic, MicOff, ScanBarcode, SkipForward, StepBack, TriangleAlert, Undo2 } from 'lucide-react';
import { S, dayOf, edit, isAdmin, log, saveProduct, toast, undo, useApp } from '../core/store';
import { activeProducts } from '../core/calc';
import { listen, haptic, readCodes, readPhoto } from '../core/platform';
import { understand } from '../core/spoken';
import { aliasOf, readSheet, type SheetRow } from '../core/sheet';
import { L } from '../core/i18n';
import { blank, fmtq } from '../core/util';
import type { Change, Num, Product } from '../core/types';
import { Btn, Field, ModalHead, Tag, catColor, closeModal, cx } from '../ui/kit';

export interface Col { f: string; i?: number; l: string }
const val = (code: string, c: Col): Num => { const v = dayOf().data[code]?.[c.f]; return ((c.i != null ? (Array.isArray(v) ? v[c.i] : null) : v) ?? null) as Num; };

/* ---------- speech ---------- */
export function Voice({ title, cols }: { title: string; cols: Col[] }) {
  useApp(); const ps = activeProducts(), [k, setK] = useState(0), [i, setI] = useState(0), [skip, setSkip] = useState(true);
  const [st, setSt] = useState<'load' | 'on' | 'busy' | 'off' | 'denied' | 'err'>('load'), [lv, setLv] = useState(0), [heard, setHeard] = useState<{ t: string; n?: number; sure?: boolean; p?: string } | null>(null), [n, setN] = useState(0);
  const c = cols[k], p = ps[Math.min(i, ps.length - 1)], end = i >= ps.length;
  const from = (at: number, kk = k) => { let j = at; while (skip && j < ps.length && !blank(val(ps[j].code, cols[kk]))) j++; return j; };
  const cmd = (x: 'next' | 'back' | 'clear' | 'undo' | 'stop') => {
    if (x === 'next') setI(Math.min(ps.length, from(i + 1))); else if (x === 'back') setI(Math.max(0, i - 1)); else if (x === 'stop') closeModal();
    else if (x === 'undo') { if (n) { void undo(); setN(n - 1); setI(Math.max(0, i - 1)); } }
    else if (!end) edit([{ date: S.date, code: p.code, f: c.f, i: c.i, old: val(p.code, c), val: null }]);
  };
  const on = useRef<(type: string, v: string) => void>(() => {});
  on.current = (type, v) => {
    if (type === 'level') { setLv(Math.min(1, (Number(v) || 0) / 100)); return; }
    if (type === 'ready') setSt('on'); else if (type === 'busy') setSt('busy'); else if (type === 'denied') setSt('denied'); else if (type === 'error') setSt('err');
    else if (type === 'text') {
      setSt('on'); let r: string[]; try { r = JSON.parse(v); } catch { r = [v]; }
      const t = r.find(Boolean) ?? ''; if (!t) { setHeard({ t: '' }); return; }
      const u = understand(r); if (!u) { setHeard({ t }); return; }
      haptic(); if ('cmd' in u) { setHeard(null); cmd(u.cmd); return; }
      if (end) return;
      edit([{ date: S.date, code: p.code, f: c.f, i: c.i, old: val(p.code, c), val: u.n }]); setN(n + 1); setHeard({ t, n: u.n, sure: u.sure, p: p.name }); setI(Math.min(ps.length, from(i + 1)));
    }
  };
  const start = () => { setSt('load'); listen(true, (a, b) => on.current(a, b)); };
  useEffect(() => { setI(from(0)); start(); return () => listen(false); }, []);
  const msg = { load: L('تجهيز السماعة…', 'Getting ready…'), on: L('تكلم الآن', 'Speak now'), busy: L('أفهم ما قلت…', 'Working it out…'), off: L('متوقف', 'Stopped'), denied: L('اسمح للتطبيق باستخدام الميكروفون', 'Allow the app to use the microphone'), err: L('تعذر تشغيل الميكروفون', 'The microphone could not start') }[st];
  return <div className="voice"><ModalHead title={L('الإدخال بالصوت', 'Voice entry')} />
    <div className="row"><select aria-label={L('العمود', 'Column')} value={k} onChange={e => { setK(+e.target.value); setI(from(0, +e.target.value)); }}>{cols.map((x, j) => <option key={j} value={j}>{title}: {x.l}</option>)}</select><label className="chk"><input type="checkbox" checked={skip} onChange={e => setSkip(e.target.checked)} />{L('تخطي المعبأ', 'Skip filled')}</label></div>
    {end ? <div className="vnow"><Check className="ok" /><b>{L('اكتمل هذا العمود', 'This column is complete')}</b></div> : <div className="vnow"><small><i className="dot" style={{ background: catColor(p.cat) }} />{i + 1} / {ps.length}</small><b><bdi>{p.name}</bdi></b><span className="num">{val(p.code, c) == null ? '—' : fmtq(val(p.code, c))}</span></div>}
    <button type="button" className={cx('mic', st)} style={{ '--lv': lv } as React.CSSProperties} aria-label={st === 'on' ? L('إيقاف الاستماع', 'Stop listening') : L('بدء الاستماع', 'Start listening')} onClick={() => { if (st === 'on' || st === 'busy') { listen(false); setSt('off'); } else start(); }}>{st === 'on' || st === 'busy' || st === 'load' ? <Mic /> : <MicOff />}</button>
    <p className="vmsg" role="status">{msg}</p>
    {heard && <p className={cx('note', heard.n == null ? 'bad' : 'ok')} role="status">{heard.n == null ? <>{L('لم أفهم رقماً، أعد من فضلك', 'I did not catch a number, please repeat')}{heard.t && <small> «{heard.t}»</small>}</> : <><bdi>{heard.p}</bdi>: <b className="num">{fmtq(heard.n)}</b> <small>«{heard.t}»</small>{!heard.sure && <> {L('، تأكد منه', ', please check')}</>}</>}</p>}
    <div className="row mid"><Btn icon={StepBack} className="flipbtn" aria-label={L('السابق', 'Back')} onClick={() => cmd('back')} /><Btn icon={Undo2} disabled={!n} onClick={() => cmd('undo')}>{L('تراجع', 'Undo')}</Btn><Btn icon={SkipForward} onClick={() => cmd('next')}>{L('التالي', 'Next')}</Btn></div>
    <p className="mut">{L('قل الرقم كاملاً، مثل «ألف ومئتان وخمسون». وللتنقل قل: التالي، السابق، تراجع، امسح، توقف. الصوت يُعالج على الهاتف ولا يُرسل.', 'Say the whole number in Arabic. Commands: التالي (next), السابق (back), تراجع (undo), امسح (clear), توقف (stop). Speech is processed on the phone and never sent.')}</p></div>;
}

/* ---------- camera ---------- */
const b64 = (cv: HTMLCanvasElement, q = .9) => cv.toDataURL('image/jpeg', q).split(',')[1];
function useCamera(onErr: (m: string) => void, width: number) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    let off = false, s: MediaStream | undefined;
    (async () => { try { s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: width } } }); if (off || !ref.current) { s.getTracks().forEach(t => t.stop()); return; } ref.current.srcObject = s; await ref.current.play(); } catch { if (!off) onErr(L('تعذر فتح الكاميرا. اسمح بالوصول إليها من إعدادات الهاتف', 'The camera could not be opened. Allow access in the phone settings')); } })();
    return () => { off = true; s?.getTracks().forEach(t => t.stop()); };
  }, []);
  return ref;
}
export function ScanCode({ onCode }: { onCode: (codes: string[]) => void }) {
  const [err, setErr] = useState(''), v = useCamera(setErr, 1920);
  useEffect(() => {
    let off = false; const cv = document.createElement('canvas');
    const tick = async () => {
      const x = v.current; if (off) return;
      if (x?.videoWidth) { const k = Math.min(1, 1280 / x.videoWidth); cv.width = x.videoWidth * k; cv.height = x.videoHeight * k; cv.getContext('2d')!.drawImage(x, 0, 0, cv.width, cv.height); const r = await readCodes(b64(cv, .8)).catch(() => []); if (off) return; if (r.length) { off = true; haptic(); onCode(r); return; } }
      setTimeout(() => void tick(), 150);
    };
    void tick(); return () => { off = true; };
  }, []);
  return <><ModalHead title={L('مسح الباركود', 'Scan a barcode')} />{err ? <p className="note bad" role="alert">{err}</p> : <video ref={v} className="scan" muted playsInline />}<p className="mut">{L('وجّه الكاميرا إلى باركود الكرتون.', 'Point the camera at the barcode on the carton.')}</p></>;
}
/** A barcode nobody has recorded yet: the admin picks its SKU once. */
export function NewCode({ code, onPick }: { code: string; onPick: (p: Product) => void }) {
  const [sel, setSel] = useState('');
  return <><ModalHead title={L('باركود غير مسجل', 'Unknown barcode')} /><p><bdi className="num">{code}</bdi></p>{isAdmin() ? <><Field label={L('لأي صنف؟', 'Which SKU is it?')}><select value={sel} onChange={e => setSel(e.target.value)}><option value="">{L('اختر الصنف', 'Choose a SKU')}</option>{activeProducts().map(p => <option key={p.code} value={p.code}>{p.name}</option>)}</select></Field><div className="row end"><Btn kind="pri" disabled={!sel} onClick={async () => { const p = S.products.find(x => x.code === sel)!; await saveProduct({ ...p, barcode: code }, false); closeModal(); onPick(p); }}>{L('حفظ ومتابعة', 'Save and continue')}</Btn></div></> : <p className="mut">{L('اطلب من المدير تسجيله في صفحة الأصناف.', 'Ask the admin to record it in Products.')}</p>}</>;
}

/* ---------- printed report ---------- */
const TARGETS = (): [string, string][] => [['bo', L('افتتاح دفتري SAP ERP', 'SAP ERP opening book')], ['po', L('الجرد الفعلي', 'Physical count')], ['nb', L('دفتري الغد', 'Next-day book')], ['grn', L('استلام GRN', 'GRN')], ['rg', L('مرتجع جيد', 'Good returns')], ['rd', L('تالف', 'Damage')], ['rf', L('مرتجع FS', 'FS returns')]];
export function SheetReader({ field }: { field?: string }) {
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false), [img, setImg] = useState<{ url: string; w: number; h: number } | null>(null), [rows, setRows] = useState<SheetRow[]>([]);
  const T = TARGETS(), [f, setF] = useState(T.some(t => t[0] === field) ? field! : 'bo'), [c, setC] = useState(0), file = useRef<HTMLInputElement>(null);
  const read = async (src: CanvasImageSource, w: number, h: number) => {
    setBusy(true); setErr('');
    try {
      const k = Math.min(1, 3200 / Math.max(w, h)), cv = document.createElement('canvas'); cv.width = w * k; cv.height = h * k; cv.getContext('2d')!.drawImage(src, 0, 0, cv.width, cv.height);
      const r = readSheet(await readPhoto(b64(cv)), activeProducts()); if (!r.length) throw new Error(L('لم أجد أرقاماً واضحة. صوّر الورقة من فوقها مباشرة وفي إضاءة جيدة', 'No clear figures found. Photograph the page from straight above in good light'));
      setImg({ url: cv.toDataURL('image/jpeg', .7), w: cv.width, h: cv.height }); setRows(r); setC(0);
    } catch (e) { setErr((e as Error).message); } setBusy(false);
  };
  const cols = useMemo(() => Math.max(0, ...rows.map(r => r.nums.length)), [rows]), usual = useMemo(() => { const m = new Map<number, number>(); rows.filter(r => r.code).forEach(r => m.set(r.nums.length, (m.get(r.nums.length) ?? 0) + 1)); return [...m].sort((a, b) => b[1] - a[1])[0]?.[0]; }, [rows]);
  const ps = activeProducts(), set = (i: number, x: Partial<SheetRow>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...x } : x.code && r.code === x.code ? { ...r, code: null } : r)));
  const ready = rows.filter(r => r.code && r.nums[c] != null);
  const save = async () => {
    const d = dayOf(), ch: Change[] = ready.map(r => ({ date: S.date, code: r.code!, f, i: undefined, old: (d.data[r.code!]?.[f] ?? null) as Num, val: r.nums[c] })), n = edit(ch);
    // a description that a person matched is remembered for the next report
    if (isAdmin()) for (const r of rows.filter(r => r.code && r.hand)) { const p = S.products.find(x => x.code === r.code)!, a = aliasOf(r.text); if (a && !p.alias?.includes(a)) await saveProduct({ ...p, alias: [...(p.alias ?? []), a].slice(-12) }, false); }
    void log(L('قراءة تقرير مصوّر', 'Report read from a photo'), `${T.find(t => t[0] === f)![1]}: ${n}`); closeModal(); toast(L(`سُجلت ${n} قيمة`, `${n} values entered`), n ? [[L('تراجع', 'Undo'), () => void undo()]] : undefined);
  };
  if (!rows.length) return <><ModalHead title={L('قراءة تقرير مطبوع', 'Read a printed report')} /><Shoot busy={busy} onShot={read} onErr={setErr} />{err && <p className="note bad" role="alert">{err}</p>}
    <div className="row"><Btn icon={ImageUp} disabled={busy} onClick={() => file.current!.click()}>{L('اختيار صورة', 'Choose a picture')}</Btn><input ref={file} type="file" accept="image/*" hidden onChange={async e => { const x = e.target.files?.[0]; e.target.value = ''; if (!x) return; try { const b = await createImageBitmap(x); await read(b, b.width, b.height); } catch { setErr(L('تعذر فتح الصورة', 'The picture could not be opened')); } }} /></div>
    <p className="mut">{L('صوّر تقرير المخزون من SAP بحيث تظهر الأسطر كاملة. تُقرأ الصورة على الهاتف، ثم تراجع الأرقام قبل حفظها. يقرأ الحروف الإنجليزية والأرقام.', 'Photograph the SAP stock report with whole lines visible. It is read on the phone, and you check the figures before they are saved. It reads Latin letters and digits.')}</p></>;
  return <><ModalHead title={L('راجع ما قُرئ', 'Check what was read')} />
    <div className="two"><Field label={L('ضع الأرقام في', 'Put the figures in')}><select value={f} onChange={e => setF(e.target.value)}>{T.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field><Field label={L('عمود الكمية في الورقة', 'Quantity column on the page')}><select value={c} onChange={e => setC(+e.target.value)}>{Array.from({ length: cols }, (_, i) => <option key={i} value={i}>{L(`الرقم ${i + 1}`, `Number ${i + 1}`)}: {rows.map(r => r.nums[i]).filter(x => x != null).slice(0, 3).map(fmtq).join('، ')}</option>)}</select></Field></div>
    <ul className="read">{rows.map((r, i) => { const cur = r.code ? (dayOf().data[r.code]?.[f] as Num) : null, b = r.box!, k = 280 / (b.w || 1); return <li key={i} className={cx(!r.code && 'dim')}>
      <div className="crop" aria-hidden="true"><i style={{ aspectRatio: `${b.w} / ${b.h}`, backgroundImage: `url(${img!.url})`, backgroundSize: `${img!.w / b.w * 100}% auto`, backgroundPosition: `${b.x / (img!.w - b.w || 1) * 100}% ${b.y / (img!.h - b.h || 1) * 100}%`, maxHeight: k ? 60 : 60 }} /></div>
      <select aria-label={r.text} value={r.code ?? ''} onChange={e => set(i, { code: e.target.value || null, hand: true })}><option value="">{L('تجاهل السطر', 'Ignore this line')}</option>{ps.map(p => <option key={p.code} value={p.code}>{p.name}</option>)}</select>
      <input className="num" inputMode="decimal" aria-label={L('الكمية', 'Quantity')} value={r.nums[c] ?? ''} onChange={e => { const s = e.target.value.trim(), v = s === '' ? null : Number(s); if (v === null || !isNaN(v)) set(i, { nums: Object.assign([...r.nums], { [c]: v }) }); }} />
      {r.code && (r.nums.length !== usual || r.nums[c] == null) ? <Tag tone="warn"><TriangleAlert />{L('تأكد', 'Check')}</Tag> : r.code && !blank(cur) && cur !== r.nums[c] ? <Tag>{L('كان', 'was')} <b className="num">{fmtq(cur)}</b></Tag> : null}</li>; })}</ul>
    <div className="row end stickyend"><Btn icon={Camera} onClick={() => setRows([])}>{L('تصوير من جديد', 'Take another')}</Btn><Btn kind="pri" icon={Check} disabled={!ready.length} onClick={() => void save()}>{L(`حفظ ${ready.length} قيمة`, `Save ${ready.length} values`)}</Btn></div></>;
}
function Shoot({ busy, onShot, onErr }: { busy: boolean; onShot: (v: HTMLVideoElement, w: number, h: number) => void; onErr: (m: string) => void }) {
  const v = useCamera(onErr, 3840);
  return <><video ref={v} className="scan tall" muted playsInline /><div className="row mid"><Btn kind="pri" icon={busy ? ScanBarcode : Camera} disabled={busy} onClick={() => { const x = v.current!; if (x.videoWidth) { haptic(); onShot(x, x.videoWidth, x.videoHeight); } }}>{busy ? L('أقرأ الورقة…', 'Reading…') : L('التقاط', 'Take photo')}</Btn></div></>;
}
