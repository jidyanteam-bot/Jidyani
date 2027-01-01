const el = (id) => document.getElementById(id);
window.widget.onStatus((s) => {
  const ar = s.lang !== 'en'; document.documentElement.dir = ar ? 'rtl' : 'ltr'; document.documentElement.lang = ar ? 'ar' : 'en'; document.documentElement.classList.toggle('dark', !!s.dark);
  for (const k of ['sub', 'big', 'left', 'low']) el(k).textContent = s[k] ?? '';
  el('open').textContent = ar ? 'فتح' : 'Open'; el('hide').textContent = ar ? 'إخفاء' : 'Hide';
});
el('open').onclick = () => window.widget.act('open'); el('hide').onclick = () => window.widget.act('hide');
