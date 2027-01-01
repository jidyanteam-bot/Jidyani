// What stays useful around the window: icon near the clock, taskbar number, daily reminder, small always-visible window, start with Windows.
const { app, BrowserWindow, ipcMain, Menu, nativeImage, Notification, screen, Tray } = require('electron');
const fs = require('fs'), path = require('path');
const ICON = path.join(__dirname, process.platform === 'win32' ? 'icon.ico' : 'icon.png');
const exe = () => process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const time = (t) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? t : '');

/** host: { window(), show(), go(view), quit(), dark(), linked() } */
class Native {
  constructor(file, host) {
    this.file = file; this.host = host; this.tray = null; this.widget = null; this.shown = null;
    this.p = { reminder: '', background: false, widget: false };
    try { this.p = { ...this.p, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { /* first start */ }
    ipcMain.on('widget', (e, a) => { if (e.sender !== this.widget?.webContents) return; if (a === 'open') host.show(); else if (a === 'hide') this.set({ widget: false }); else this.paint(); });
  }
  get ar() { return this.p.status?.lang !== 'en'; }
  save() { try { fs.writeFileSync(this.file, JSON.stringify(this.p)); } catch { /* settings only */ } }
  start() {
    this.makeTray(); this.tasks(); if (this.p.widget) this.openWidget();
    this.timer = setInterval(() => this.remind(), 20000); setTimeout(() => this.remind(), 8000);
  }
  view() { const { reminder, background, widget } = this.p; return { reminder, background, widget }; }
  set(x) {
    if ('reminder' in x) { this.p.reminder = time(x.reminder); this.p.reminded = this.p.reminder && this.clock() >= this.p.reminder ? day() : ''; if (this.p.reminder) this.p.background = true; } // a reminder needs the app to stay near the clock
    if ('background' in x) { this.p.background = !!x.background; if (!x.background) this.p.reminder = ''; }
    if ('widget' in x) { this.p.widget = !!x.widget; if (x.widget) this.openWidget(); else { this.widget?.destroy(); this.widget = null; } }
    this.save(); this.login(); this.menu(); this.host.changed?.(); return this.view();
  }
  login() { if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: this.p.background || this.host.linked(), path: exe(), args: ['--hidden'] }); }
  clock() { return new Date().toTimeString().slice(0, 5); }
  /** Text for today. Yesterday's state says nothing about today. */
  today() { const s = this.p.status; return s?.date === day() ? s : { ...s, date: day(), big: '—', low: '', left: '', n: 0, title: this.ar ? 'لم يُسجل مخزون اليوم' : "Today's stock is not entered", text: this.ar ? 'افتح التطبيق وأكمل أرصدة اليوم.' : "Open the app and complete today's balances.", sub: this.ar ? 'لم يُسجل مخزون اليوم' : "Today's stock is not entered" }; }
  status(json) {
    const s = JSON.parse(json), pick = {}; for (const k of ['date', 'lang', 'big', 'sub', 'left', 'low', 'title', 'text']) pick[k] = String(s[k] ?? '').slice(0, 200); pick.n = Number(s.n) || 0;
    const lang = this.p.status?.lang; this.p.status = pick; this.save(); this.paint(s.badge); if (lang !== pick.lang) this.menu();
  }
  paint(badge) {
    const s = this.today(); this.tray?.setToolTip(['CocaCola SD', s.sub && `${s.sub}: ${s.big}`, s.left, s.low].filter(Boolean).join('\n').slice(0, 127));
    this.widget?.webContents.send('status', { ...s, dark: this.host.dark() });
    if (badge !== undefined && process.platform === 'win32') this.host.window()?.setOverlayIcon(typeof badge === 'string' && badge.startsWith('data:image/png;base64,') ? nativeImage.createFromDataURL(badge) : null, s.left || '');
  }
  remind() {
    if (this.shown !== day()) { if (this.shown) this.paint(null); this.shown = day(); }
    const { reminder, reminded } = this.p; if (!reminder || reminded === day() || this.clock() < reminder) return;
    this.p.reminded = day(); this.save(); const s = this.today(); if (!s.title || !Notification.isSupported()) return;
    this.note = new Notification({ title: s.title, body: s.text, icon: path.join(__dirname, 'icon.png') }); this.note.on('click', () => { this.host.show(); this.host.go('entry'); }); this.note.show(); this.last = s.title;
  }
  makeTray() { this.tray = new Tray(ICON); this.tray.on('click', () => this.host.show()); this.menu(); this.paint(); }
  menu() {
    const t = (a, e) => (this.ar ? a : e), go = (v) => () => { this.host.show(); this.host.go(v); };
    this.tray?.setContextMenu(Menu.buildFromTemplate([{ label: t('فتح CocaCola SD', 'Open CocaCola SD'), click: () => this.host.show() }, { label: t('الإدخال اليومي', 'Daily entry'), click: go('entry') }, { label: t('التقارير', 'Reports'), click: go('reports') }, { label: t('ربط جهاز برمز QR', 'Link a device with a QR code'), click: go('link') }, { type: 'separator' },
      { label: t('نافذة رصيد اليوم', "Today's stock window"), type: 'checkbox', checked: this.p.widget, click: (i) => this.set({ widget: i.checked }) }, { type: 'separator' }, { label: t('خروج', 'Exit'), click: () => this.host.quit() }]));
  }
  tasks() {
    if (process.platform !== 'win32') return; const it = (arg, title) => ({ program: exe(), arguments: `--go=${arg}`, iconPath: process.execPath, iconIndex: 0, title, description: title });
    app.setUserTasks([it('entry', this.ar ? 'الإدخال اليومي' : 'Daily entry'), it('reports', this.ar ? 'التقارير' : 'Reports'), it('causes', this.ar ? 'الأسباب الجذرية' : 'Root causes'), it('link', this.ar ? 'ربط جهاز' : 'Link a device')]);
  }
  openWidget() {
    if (this.widget) return; const size = { width: 264, height: 138 }, a = screen.getPrimaryDisplay().workArea, at = this.p.at, ok = at && screen.getAllDisplays().some(({ workArea: w }) => at[0] >= w.x - 20 && at[1] >= w.y - 20 && at[0] < w.x + w.width - 60 && at[1] < w.y + w.height - 40);
    const w = this.widget = new BrowserWindow({ ...size, x: ok ? at[0] : a.x + a.width - size.width - 18, y: ok ? at[1] : a.y + a.height - size.height - 18, frame: false, resizable: false, maximizable: false, fullscreenable: false, minimizable: false, skipTaskbar: true, alwaysOnTop: true, show: false, title: 'CocaCola SD', icon: ICON, webPreferences: { preload: path.join(__dirname, 'widget-preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false } });
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); w.webContents.on('will-navigate', (e) => e.preventDefault());
    w.once('ready-to-show', () => w.showInactive()); w.on('moved', () => { this.p.at = w.getPosition(); this.save(); }); w.on('closed', () => { if (this.widget === w) this.widget = null; }); w.loadFile(path.join(__dirname, 'widget.html'));
  }
  stop() { clearInterval(this.timer); this.widget?.destroy(); this.tray?.destroy(); this.tray = this.widget = null; }
}
module.exports = { Native };
