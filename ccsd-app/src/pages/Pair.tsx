/* Linking phones and other PCs to this one: one code, any number of devices, and the link lasts until one side ends it. */
import { useEffect, useRef, useState } from 'react';
import { CircleCheck, FileDown, ImageDown, Link2, Monitor, Smartphone, Unplug } from 'lucide-react';
import QRCode from 'qrcode';
import { S, cloud, isAdmin, startLink, toast, unlinkDevice, useApp } from '../core/store';
import { linkCode, linkUrl } from '../core/cloud';
import { copyText, hub, saveFile, type LinkInfo } from '../core/platform';
import { L } from '../core/i18n';
import { JoinLink, openSync } from './Settings';
import { tstr } from '../core/util';
import { Btn, ModalHead, Tag, closeModal, confirm, openModal } from '../ui/kit';

export const useQr = (code: string) => { const [src, setSrc] = useState(''); useEffect(() => { if (code) void QRCode.toDataURL(code, { margin: 1, width: 440, errorCorrectionLevel: 'L' }).then(setSrc); }, [code]); return src; };

/** A picture with a name on it, so that it can be recognised later among other pictures. */
async function picture(code: string, name: string) {
  const qr = document.createElement('canvas'), cv = document.createElement('canvas'); await QRCode.toCanvas(qr, code, { margin: 3, width: 900, errorCorrectionLevel: 'M' }); cv.width = 900; cv.height = 1010; const g = cv.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, 900, 1010); g.drawImage(qr, 0, 0, 900, 900); g.fillStyle = '#1a1a1d'; g.textAlign = 'center'; g.font = '600 38px "Segoe UI",sans-serif'; g.fillText(`CocaCola SD: ${name}`.slice(0, 40), 450, 950);
  return new Uint8Array(await (await new Promise<Blob>(r => cv.toBlob(b => r(b!), 'image/png'))).arrayBuffer());
}
/** For a PC or phone that cannot see this screen. */
export function ShareLink({ code, name }: { code: string; name: string }) {
  const file = name.replace(/[^\p{L}\p{N}-]+/gu, '_'), save = async (n: string, d: Uint8Array | string, m: string) => { const r = await saveFile(n, d, m).catch(() => null); if (r) toast(L('حُفظ الملف', 'File saved'), r.open ? [[L('عرض', 'Show'), r.open]] : r.share ? [[L('مشاركة', 'Share'), r.share]] : undefined); };
  return <div className="row share"><Btn icon={Link2} onClick={async () => toast(await copyText(linkUrl(code)) ? L('نُسخ الرابط', 'Link copied') : L('تعذر النسخ', 'Could not copy'))}>{L('نسخ الرابط', 'Copy the link')}</Btn><Btn icon={ImageDown} onClick={async () => save(`CCSD_${file}_QR.png`, await picture(code, name), 'image/png')}>{L('حفظ الرمز كصورة', 'Save as a picture')}</Btn><Btn icon={FileDown} onClick={() => save(`CCSD_${file}.ccsdlink`, linkUrl(code), 'application/octet-stream')}>{L('حفظ ملف ربط', 'Save a link file')}</Btn></div>;
}
export function Devices({ info, reload }: { info: LinkInfo; reload: () => void }) {
  const live = (t: number) => Date.now() - t < 40000;
  if (!info.devices.length) return <p className="mut">{L('لم يُربط أي جهاز بعد.', 'No device is linked yet.')}</p>;
  const same = (x: { id: string; name: string }) => { const l = info.devices.filter(d => d.name === x.name); return l.length > 1 ? ` (${l.findIndex(d => d.id === x.id) + 1})` : ''; };
  return <ul className="rows devs">{info.devices.map(x => <li key={x.id}><div>{x.pc ? <Monitor /> : <Smartphone />}<span className="grow"><bdi>{x.name}{same(x)}</bdi><small><bdi>{x.user}</bdi></small></span><Tag tone={live(x.at) ? 'ok' : 'mut'}>{live(x.at) ? L('متصل الآن', 'Connected now') : L('آخر اتصال ', 'Last seen ') + tstr(x.at)}</Tag>
    {isAdmin() && <Btn icon={Unplug} aria-label={L('إلغاء ربط ', 'Unlink ') + x.name} title={L('إلغاء الربط', 'Unlink')} onClick={() => confirm(L('إلغاء ربط هذا الجهاز؟', 'Unlink this device?'), L(`يتوقف ${x.name} عن المزامنة وتبقى بياناته عليه. ليعود يجب أن يمسح الرمز من جديد. بقية الأجهزة لا تتأثر.`, `${x.name} stops syncing and keeps its data. To come back it must scan the code again. Other devices are not affected.`), L('إلغاء الربط', 'Unlink'), () => void unlinkDevice(x.id, x.name).then(reload, e => toast((e as Error).message, undefined, 'err')))} />}</div></li>)}</ul>;
}

export function Pair() {
  useApp(); const [i, setI] = useState<LinkInfo | null>(null), [err, setErr] = useState(''), had = useRef<Set<string> | null>(null), [joined, setJoined] = useState('');
  const other = cloud.on() && !cloud.cfg!.link?.local, load = async () => { const x = await hub()!.linkHost('info'); setI(x); if (x) { const n = had.current && x.devices.find(d => !had.current!.has(d.id)); had.current = new Set(x.devices.map(d => d.id)); if (n) setJoined(n.name); } };
  useEffect(() => {
    if (other || !isAdmin()) return; let t: ReturnType<typeof setInterval>, off = false;
    (async () => { try { if (!cloud.on()) await startLink(); await load(); if (!off) t = setInterval(() => void load(), 1500); } catch (e) { setErr((e as Error).message); } })();
    return () => { off = true; clearInterval(t); };
  }, []);
  const src = useQr(i ? linkCode(i.link, i.name, S.user?.username) : ''), more = () => { closeModal(); openSync(); };
  return <div className="pair"><ModalHead title={L('ربط جهاز', 'Link a device')} />
    {!isAdmin() ? <p>{L('يعرض المدير رمز الربط.', 'The admin can show the link code.')}</p> : other ? <><p>{cloud.cfg!.link ? L('هذا الكمبيوتر مرتبط بجهاز رئيسي آخر. امسح الرمز الظاهر على ذلك الجهاز.', 'This PC is linked to another main device. Scan the code shown on that device.') : L('هذا الكمبيوتر يستخدم المزامنة عبر سيرفر. رمز ربط الأجهزة في إعدادات المزامنة.', 'This PC syncs through a server. The code for other devices is in the sync settings.')}</p><Btn kind="pri" onClick={more}>{L('إعدادات المزامنة', 'Sync settings')}</Btn></>
    : <>{err && <p className="note bad" role="alert">{err}</p>}
      {src ? <img className="qr" src={src} alt={L('رمز الربط', 'Link code')} /> : !err && <p className="mut">{L('أجهّز الرمز…', 'Preparing the code…')}</p>}
      {joined ? <p className="note ok" role="status"><CircleCheck />{L(`ارتبط ${joined}. يمكنك استخدام الرمز نفسه لجهاز آخر.`, `${joined} is linked. You can use the same code for another device.`)}</p> : <ol className="steps"><li>{L('صل الجهاز الآخر بشبكة هذا الكمبيوتر نفسها', 'Connect the other device to the same network as this PC')}</li><li>{L('في الهاتف أو الكمبيوتر الآخر اختر «ربط بجهاز آخر»، ثم امسح الرمز أو ارفع صورته', 'On the phone or other PC choose “Link to another device”, then scan the code or upload its picture')}</li><li>{L('أدخل كلمة مرور حسابك هنا، أو حساب أضفته للموظف', 'Enter the password of your account here, or of an account you added for the employee')}</li></ol>}
      {i && <ShareLink code={linkCode(i.link, i.name, S.user?.username)} name={i.name} />}
      {i && !i.link.hosts.length && <p className="note bad">{L('هذا الكمبيوتر غير متصل بأي شبكة.', 'This PC is not on any network.')}</p>}
      {i && <><h3>{L(`الأجهزة المرتبطة (${i.devices.length})`, `Linked devices (${i.devices.length})`)}</h3><Devices info={i} reload={() => void load()} /></>}
      <p className="mut">{L('يبقى الربط بعد الإغلاق وإعادة التشغيل وتغيّر الشبكة، ولا ينتهي إلا إذا ألغاه أحد الطرفين. من يملك الرمز وكلمة مرور حساب يصل إلى البيانات من شبكتك، فلا ترسله خارج الفريق.', 'The link survives closing, restarting and a change of network. It ends only when one side ends it. Anyone with the code and an account password can reach the data from your network, so keep it inside the team.')}</p><div className="row mid"><Btn onClick={() => { closeModal(); openModal(<JoinLink />); }}>{L('لدي رمز من جهاز آخر', 'I have a code from another device')}</Btn><Btn onClick={more}>{L('خيارات الربط', 'Link options')}</Btn></div></>}</div>;
}
