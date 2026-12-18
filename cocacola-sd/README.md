# CocaCola SD — تطبيق أندرويد

دمج ملفّي `CocaCola_Stock_Tracking_Fixed.xlsx` و `Return_Variance_Formatted_1.xlsx` في تطبيق واحد.

- المخزون: الافتتاح، موجة الغد (Horeca / Safia / CSD)، الصرف خلال اليوم (القنوات + رحلات LKD / KD / DEPOT)، التحميل، GRN، صرف الأقسام، الإقفال الدفتري والفعلي، مطابقة الغد.
- المرتجعات: GatePass مقابل الفعلي، مقابل FS، صباحي/ليلي، وتقرير 5 جالون (ممتلئ وفارغ).
- حدود لوحة التحكم (حرج، نقطة إعادة الطلب، أولوية الجرد) قابلة للتعديل وتتزامن.
- يُبنى ملف APK تلقائياً عبر `.github/workflows/build-cocacola.yml` ويظهر في Releases بوسم `ccsd-v…`.
