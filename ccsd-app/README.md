# CocaCola SD v3

صفحة واحدة يستخدمها تطبيقا ويندوز (`../desktop-ccsd`) وأندرويد (`../cocacola-sd`). React وTypeScript وVite.

```
npm ci
npm run dev         # تشغيل أثناء التطوير
npm test            # الحسابات والدمج والمزامنة والنسخ، مقارنةً بمحرك v1
npm run build       # ينتج dist/ ويعمل من file:// مباشرة
npm run e2e         # اختبار كامل في المتصفح، يبدأ بالترقية من v1
node test/phone.mjs # شاشات الصوت والكاميرا والباركود والمركز، ببديل عن الجزء الأصلي
```

- ويندوز: `cd ../desktop-ccsd && npm ci && npm run page && npm start`، والمثبّت: `npm run dist` على ويندوز.
- أندرويد: بعد `npm run build` شغّل `bash fetch.sh` (ينزّل نموذج الصوت، نحو 150 ميجابايت) ثم `gradle assembleRelease` داخل `../cocacola-sd`.

## النشر

يُنشر الإصداران تلقائياً عند الدمج في الفرع الرئيسي. لا يُنشر APK إلا بعد إضافة سرّي GitHub:
`DDF_KEYSTORE` (محتوى ملف المفتاح بصيغة base64) و`DDF_KEYSTORE_PASSWORD`.
احتفظ بالمفتاح خارج المستودع: من دونه لا يمكن تحديث التطبيق على الهواتف التي ثُبّت عليها.

## الربط بين الأجهزة

- **مباشر**: جهاز واحد هو نقطة الحفظ داخل الشبكة، إما ويندوز (`../desktop-ccsd/link.js`) أو هاتف أندرويد (`Hub.java`). يُمسح رمز QR بالهاتف، والرسائل مشفرة بـ AES-256-GCM، ولا يلزم إنترنت.
- **سيرفر**: مشروع Firebase للعمل من أماكن مختلفة.
- خيار «بدون إنترنت» في الإعدادات يوقف كل اتصال خارج الشبكة المحلية.

## الأسباب الجذرية والإصلاح الذاتي

- `src/core/rca.ts`: كل سبب محتمل فرضية تُختبر على الأرقام (تبديل رقمين، صفر زائد، صنف خاطئ، حركة غير مرحّلة في SAP، رحلة مكررة، نمط متكرر…). ما يفسر الفرق كاملاً يُعرض مع تصحيحه، والباقي يُعرض احتمالاً. العرض بطريقة «لماذا × 5» وهيكل السمكة وباريتو.
- `src/core/health.ts`: فحوص تقنية كل 3 دقائق وبعد كل خطأ. كل فحص يعرف السبب والإصلاح، ثم يُعاد الفحص للتأكد.
- التصحيح التلقائي لأرقام اليوم يعمل من البداية، ويوقفه المدير من صفحة الأسباب. لا يُطبَّق إلا إذا فسّر السبب الفرق كاملاً، وأكده رقم مستقل ثانٍ، ولم ينافسه تفسير آخر، وكان الفرق أكبر من أن يكون عجزاً حقيقياً. يُسجل كل تصحيح، والتراجع عنه يعلّم التطبيق ألا يكرره.

## الجودة والتقارير
- `src/core/spc.ts`: مخططات الضبط، CUSUM، مستوى سيجما، واختبارات الدلالة.
- `src/core/process.ts`: تحليل العمليات، FMEA، أين تقع الأخطاء، المقترحات، التحقق من فعالية الإجراءات، وبوابة إقفال اليوم.
- `src/core/iso.ts`: سجل الشهادات وفحصها، والجاهزية لمعايير 9001 و22000 و14001 و45001. فحص ذاتي وليس شهادة. راجع التواريخ في `EDITIONS` عند صدور إصدار جديد.
- `src/core/sections.ts` و`dept.ts`: تعريف واحد لكل الأقسام ومؤشراتها، ومنه تقارير اليوم والشهر والسنة لكل قسم وللشركة.
- السجلات المشتركة (إجراءات، إقفال، شهادات) في مجموعة `quality`، وتُزامن مثل الأيام.

## Windows: the same abilities as the phone (3.3)

- **Speech** (`desktop-ccsd/speech.js`): the Android model through sherpa-onnx, in a process of its own. The sound never leaves the PC.
- **Reading** (`desktop-ccsd/vision.js`): photo, pasted screenshot, open window (SAP GUI), PDF with text or scanned. PP-OCRv5 through ONNX Runtime; every line is read twice and a doubtful figure is marked. Barcodes with ZXing, and USB scanners on the entry page.
- **Around the window** (`native.js`, `hello.js`): tray, taskbar number, daily reminder, small always-visible window, jump list, start with Windows, Windows Hello.
- The models are downloaded by `desktop-ccsd/fetch.sh`, pinned by SHA-256. `test/abilities.mjs` runs everything with the real engines.

## Linking devices

"Link a device" on the PC shows a QR code; it can also be copied as a link (`ccsd://link/…`), saved as a picture or as a `.ccsdlink` file, and uploaded, pasted, dropped or opened on another PC. One code serves any number of phones and PCs. A link lasts until one side ends it: restarts, a new address, a new password or signing in again do not end it. Each device has its own identity, so one can be unlinked alone. Changes are pushed at once over the local network; through Firebase the other devices look every 3 seconds.

## Daily report in four parts (3.4)

`core/daily.ts` builds the daily report as totals, details, performance, and errors with solutions and prevention, for the company and for each department, in Excel, PDF and CSV. Performance is judged against the last 30 recorded days (beyond two standard deviations). Corrections are kept as shared `fix` records and listed while the corrected value still stands.

## Monthly and yearly reports in the same four parts (3.5)

`core/period.ts` builds totals, details, performance, and errors for a month or a year; `report(who, period, part)` serves every span. Totals run from the opening of the first recorded day to the closing of the last. Details include each SKU by day (month) or by month (year). A change is called real only when the daily values of both periods show it (2.7 standard errors, at least 7 days each). The error log lists the 300 most important errors; the summaries count all of them. SKU details are kept for 400 days, so older days contribute their totals only, and the report says how many days had details.

## Report heading and signatures (3.6)

`core/letterhead.ts`: every PDF and every Excel sheet carries the company logo (black, no background), the preparer's name, and signature boxes for the data analyst, the supervisor and the warehouse manager; CSV carries the names. Settings > Report heading sets the preparer (per device and user), and, for the admin, the logo and the names of the signatories (synced).

## Custom report (3.7)

`core/custom.ts`: Reports > Custom report takes any choice of items (GRN, returns, damage, channels, loads, balances, 5 Gallon), for a day, a month or a year, as totals, in detail or both, for all SKUs, one group or one SKU. Balances take the first or last day, everything else is summed. The choice is remembered on the device.
