# CocaCola SD v3

صفحة واحدة يستخدمها تطبيقا ويندوز (`../desktop-ccsd`) وأندرويد (`../cocacola-sd`). React وTypeScript وVite.

```
npm ci
npm run dev         # تشغيل أثناء التطوير
npm test            # الحسابات والدمج والمزامنة والنسخ، مقارنةً بمحرك v1
npm run build       # ينتج dist/ ويعمل من file:// مباشرة
npm run e2e         # اختبار كامل في المتصفح، يبدأ بالترقية من v1
```

- ويندوز: `cd ../desktop-ccsd && npm ci && npm run page && npm start`، والمثبّت: `npm run dist` على ويندوز.
- أندرويد: بعد `npm run build` شغّل `gradle assembleRelease` داخل `../cocacola-sd`.

## النشر

يُنشر الإصداران تلقائياً عند الدمج في الفرع الرئيسي. لا يُنشر APK إلا بعد إضافة سرّي GitHub:
`DDF_KEYSTORE` (محتوى ملف المفتاح بصيغة base64) و`DDF_KEYSTORE_PASSWORD`.
احتفظ بالمفتاح خارج المستودع: من دونه لا يمكن تحديث التطبيق على الهواتف التي ثُبّت عليها.
