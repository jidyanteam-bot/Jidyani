import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Camera, Eye, EyeOff, Fingerprint, Link2, LogOut, Upload } from 'lucide-react';
import jsQR from 'jsqr';
import logo from '../logo.png';
import { S, checkPassword, cloud, createAdmin, disconnectCloud, emit, login, logout, restoreBackup, setCloud, toast } from '../core/store';
import { parseCloudInput } from '../core/cloud';
import { L } from '../core/i18n';
import { Btn, Field } from '../ui/kit';
import { bioReady, biometric, canBiometric, canRead, desktop, host, readCodes } from '../core/platform';
import { toggleLang } from '../App';

function Password(p: React.InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return <span className="pw"><input {...p} type={show ? 'text' : 'password'} /><button type="button" tabIndex={-1} aria-label={show ? L('إخفاء كلمة المرور', 'Hide password') : L('إظهار كلمة المرور', 'Show password')} onClick={() => setShow(!show)}>{show ? <EyeOff /> : <Eye />}</button></span>;
}
export { Password };

export function Auth() {
  const fresh = !S.users.length && !cloud.on();
  const [mode, setMode] = useState<'login' | 'setup' | 'connect'>(fresh ? 'setup' : 'login');
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false), file = useRef<HTMLInputElement>(null);
  const run = async (f: () => Promise<unknown>) => { setErr(''); setBusy(true); try { await f(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  const use = (t: string) => run(async () => { const c = parseCloudInput(t); if (!c) throw new Error(L('هذا ليس رمز ربط', 'That is not a connection code')); await setCloud(c); setMode('login'); });
  useEffect(() => { const f = () => void desktop()?.invite?.().then(t => { if (t && !cloud.on()) { setMode('connect'); void use(t); } }); f(); desktop()?.onInvite?.(() => { if (S.phase === 'auth') f(); }); }, []);
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const d = new FormData(e.currentTarget), g = (k: string) => String(d.get(k) ?? '');
    if (mode === 'connect') return run(async () => { const c = parseCloudInput(g('code')); if (!c) throw new Error(L('رمز الربط غير صالح', 'That connection code is not valid')); await setCloud(c); setMode('login'); });
    if (mode === 'setup') return run(async () => { if (g('p') !== g('p2')) throw new Error(L('كلمتا المرور غير متطابقتين', 'Passwords do not match')); await createAdmin(g('u'), g('n'), g('p')); });
    return run(() => login(g('u'), g('p'), !!d.get('keep')));
  };
  return <div className="auth">
    <div className="auth-side"><img src={logo} alt="" /><h1>CocaCola SD</h1><p>{L('المخزون والمرتجعات اليومية، من الافتتاح حتى الإقفال.', 'Daily stock and returns, from opening to closing.')}</p></div>
    <form className="auth-form" onSubmit={submit} key={mode}>
      <div className="row"><h2>{{ login: L('تسجيل الدخول', 'Sign in'), setup: L('إنشاء حساب المدير', 'Create the admin account'), connect: L('ربط بجهاز آخر', 'Link to another device') }[mode]}</h2><Btn onClick={toggleLang}>{L('English', 'العربية')}</Btn></div>
      {mode === 'connect' ? <>
        <p className="mut">{L('على الكمبيوتر الآخر اضغط «ربط جهاز»، ثم امسح الرمز، أو ارفع صورته أو ملف الربط، أو الصق الرابط. يعمل دون إنترنت على الشبكة نفسها.', 'On the other PC press “Link a device”, then scan the code, upload its picture or the link file, or paste the link. It works without internet on the same network.')}</p>
        <CodeFrom onCode={use} />
        <Field label={L('رمز الربط', 'Connection code')}><textarea name="code" dir="ltr" placeholder="CCSD…" rows={3} /></Field>
      </> : <>
        {cloud.on() && <p className="note ok">{cloud.cfg!.link ? L('مرتبط بالجهاز الرئيسي. ادخل بالحساب نفسه المستخدم عليه', 'Linked to the main device. Use the same account as on it') : L('هذا الجهاز مرتبط بقاعدة بيانات الشركة', 'This device is connected to the company database')}</p>}
        <Field label={L('اسم المستخدم', 'Username')}><input name="u" defaultValue={cloud.cfg?.link?.user} autoComplete="username" autoCapitalize="none" spellCheck={false} dir="ltr" required autoFocus /></Field>
        {mode === 'setup' && <Field label={L('الاسم الكامل (اختياري)', 'Full name (optional)')}><input name="n" /></Field>}
        <Field label={L('كلمة المرور', 'Password')}><Password name="p" required autoComplete={mode === 'setup' ? 'new-password' : 'current-password'} /></Field>
        {mode === 'setup' ? <Field label={L('تأكيد كلمة المرور', 'Confirm password')}><Password name="p2" required autoComplete="new-password" /></Field>
          : <label className="chk"><input type="checkbox" name="keep" defaultChecked />{L('تذكرني على هذا الجهاز', 'Remember me on this device')}</label>}
      </>}
      {err && <p className="note bad" role="alert">{err}</p>}
      <Btn kind="pri" type="submit" disabled={busy}>{{ login: L('دخول', 'Sign in'), setup: L('إنشاء الحساب', 'Create account'), connect: L('ربط الجهاز', 'Connect device') }[mode]}</Btn>
      <div className="alt">
        {mode === 'connect' ? <button type="button" onClick={() => setMode(fresh ? 'setup' : 'login')}><ArrowLeft className="flip" />{L('رجوع', 'Back')}</button>
          : !cloud.on() && <button type="button" onClick={() => setMode('connect')}><Link2 />{L('ربط بجهاز آخر أو بالسيرفر', 'Link to another device or the server')}</button>}
        {mode === 'setup' && !S.users.length && <><button type="button" onClick={() => file.current!.click()}><Upload />{L('استعادة من نسخة احتياطية', 'Restore from a backup')}</button>
          <input ref={file} type="file" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void run(async () => { const n = await restoreBackup(await f.text()); toast(L(`استُعيد ${n} يوم. سجّل الدخول بحسابك السابق`, `Restored ${n} days. Sign in with your previous account`)); if (S.users.length) setMode('login'); }); }} /></>}
        {mode !== 'connect' && cloud.on() && !S.users.length && <button type="button" onClick={() => void disconnectCloud().then(() => setMode('setup'))}><ArrowLeft className="flip" />{L('إلغاء الربط', 'Cancel the link')}</button>}
        {mode === 'login' && cloud.on() && !cloud.cfg!.link && !S.users.length && <button type="button" onClick={() => setMode('setup')}>{L('شركة جديدة؟ إنشاء حساب المدير', 'New company? Create the admin account')}</button>}
        {mode === 'setup' && cloud.on() && <button type="button" onClick={() => setMode('login')}>{L('لدي حساب', 'I have an account')}</button>}
      </div>
    </form></div>;
}

export function Scanner({ onCode }: { onCode: (t: string) => void }) {
  const [on, setOn] = useState(false), [err, setErr] = useState(''), video = useRef<HTMLVideoElement>(null), cb = useRef(onCode); cb.current = onCode;
  useEffect(() => {
    if (!on) return; let stop = false, stream: MediaStream | undefined; const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true })!;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); if (stop) { stream.getTracks().forEach(t => t.stop()); return; }
        const v = video.current!; v.srcObject = stream; await v.play();
        const tick = () => {
          if (stop) return;
          if (v.videoWidth) { const k = Math.min(1, 640 / v.videoWidth); cv.width = v.videoWidth * k; cv.height = v.videoHeight * k; g.drawImage(v, 0, 0, cv.width, cv.height); const r = jsQR(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height); if (r?.data) { setOn(false); cb.current(r.data); return; } }
          setTimeout(tick, 120);
        }; tick();
      } catch { if (!stop) { setErr(L('تعذر فتح الكاميرا. اسمح بالوصول إليها أو الصق الرمز نصاً', 'The camera could not be opened. Allow access or paste the code')); setOn(false); } }
    })();
    return () => { stop = true; stream?.getTracks().forEach(t => t.stop()); };
  }, [on]);
  return <>{on ? <video ref={video} className="scan" muted playsInline /> : <Btn icon={Camera} onClick={() => { setErr(''); setOn(true); }}>{L('مسح رمز QR', 'Scan QR code')}</Btn>}{err && <p className="note bad">{err}</p>}</>;
}

/** The code inside a picture. Large photos are also tried smaller, and then with the reader for difficult barcodes. */
export async function codeInPicture(f: Blob): Promise<string> {
  const b = await createImageBitmap(f), cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true })!;
  for (const max of [1000, 1800, 600]) { const k = Math.min(max === 1000 ? 2 : 1, max / Math.max(b.width, b.height)); cv.width = b.width * k; cv.height = b.height * k; g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(b, 0, 0, cv.width, cv.height); const r = jsQR(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height); if (r?.data) return r.data; }
  if (canRead()) { const k = Math.min(1, 2400 / Math.max(b.width, b.height)); cv.width = b.width * k; cv.height = b.height * k; g.drawImage(b, 0, 0, cv.width, cv.height); const r = await readCodes(cv.toDataURL('image/jpeg', .92).split(',')[1]).catch(() => []); if (r[0]) return r[0]; }
  return '';
}
/** Every way to receive a link code: camera, picture, link file, pasted or dropped. */
export function CodeFrom({ onCode }: { onCode: (t: string) => void }) {
  const [err, setErr] = useState(''), file = useRef<HTMLInputElement>(null), cb = useRef(onCode); cb.current = onCode;
  const take = async (f: File) => { setErr(''); try { const t = /^image\//.test(f.type) ? await codeInPicture(f) : f.size < 20000 ? await f.text() : ''; if (!t || !parseCloudInput(t)) throw 0; cb.current(t); } catch { setErr(L('لا يوجد رمز ربط واضح في هذا الملف. استخدم صورة الرمز كاملة أو ملف الربط', 'No clear link code in this file. Use a picture of the whole code, or the link file')); } };
  useEffect(() => {
    const paste = (e: ClipboardEvent) => { const f = e.clipboardData?.files[0]; if (f) { e.preventDefault(); void take(f); } }, over = (e: DragEvent) => e.preventDefault(), drop = (e: DragEvent) => { const f = e.dataTransfer?.files[0]; if (f) { e.preventDefault(); void take(f); } };
    addEventListener('paste', paste); addEventListener('dragover', over); addEventListener('drop', drop); return () => { removeEventListener('paste', paste); removeEventListener('dragover', over); removeEventListener('drop', drop); };
  }, []);
  return <><div className="row"><Btn icon={Upload} onClick={() => file.current!.click()}>{L('رفع صورة الرمز أو ملف الربط', 'Upload the code picture or link file')}</Btn><Scanner onCode={onCode} /></div><input ref={file} type="file" hidden accept={host === 'windows' ? 'image/*,.ccsdlink,.txt' : undefined} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void take(f); }} />{err && <p className="note bad" role="alert">{err}</p>}</>;
}

export function LockScreen() {
  const [err, setErr] = useState(''), [bio, setBio] = useState(canBiometric);
  const open = () => { S.locked = false; emit(); };
  const tryBio = async () => { if (await biometric('CocaCola SD', L('استخدام كلمة المرور', 'Use password'))) open(); };
  useEffect(() => { if (!bio) void bioReady.then(v => v && setBio(true)); }, []);
  useEffect(() => { if (bio && document.hasFocus()) void tryBio(); }, [bio]);
  return <div className="auth locked"><form className="auth-form" onSubmit={async e => { e.preventDefault(); const p = String(new FormData(e.currentTarget).get('p')); if (await checkPassword(p)) open(); else setErr(L('كلمة المرور غير صحيحة', 'Wrong password')); }}>
    <img src={logo} alt="" className="lk" /><h2>{L('التطبيق مقفل', 'App locked')}</h2><p className="mut">{S.user?.name}</p>
    <Field label={L('كلمة المرور', 'Password')}><Password name="p" autoFocus={!bio} required /></Field>{err && <p className="note bad" role="alert">{err}</p>}
    <Btn kind="pri" type="submit">{L('فتح', 'Unlock')}</Btn>{bio && <Btn icon={Fingerprint} onClick={tryBio}>{host === 'windows' ? 'Windows Hello' : L('البصمة أو الوجه', 'Fingerprint or face')}</Btn>}
    <div className="alt"><button type="button" onClick={() => void logout()}><LogOut />{L('تسجيل الخروج', 'Sign out')}</button></div></form></div>;
}
