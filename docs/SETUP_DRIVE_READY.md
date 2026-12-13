# تركيب Drive — 3 خطوات فقط (كل الملفات جاهزة)

**أُنشئ تلقائياً:** 12 ديسمبر 2026 · **إصدار الموقع:** 2.0.0

## ما أُنشئ فعلاً في Drive بحسابك

| العنصر | المعرّف |
|---|---|
| مجلد **Adrien Gagnon Yemen** | `1KSVvmp8nqEwVtqiG1kMzpUHCByBrftkm` |
| مجلد الرفع **products** (عام للقراءة) | `1kWs4_0L8QHtOsHIVCvzPPCLHByJJrlIA` |
| جدول **Adrien Gagnon Yemen — Catalogue Data** (ورقة Products كاملة: 22 عموداً + 11 منتجاً) | `1Ns9A-gjYEsjetpQMhqKquc2piJCrar04hl5O48g93hs` |
| ملف **Code.gs.txt** (753 سطراً، 29,366 بايت، جاهز للنسخ) | `1FM_4cWXkoF1v8zVeC0VRUxS5tbfVTQM4` |
| هذا الدليل (Google Doc) | `1yk2_Hu5tf0v_pNqU9682XrOVa3MJR0JszjzvVzyTeWI` |

**ADMIN_PIN الجاهز داخل الكود:** `0i0iqWOppkHB6ARNyP7Jr2FdkLqfgUdM5rzwnBSP`

---

## الخطوة 1 — جدول البيانات (جاهز مسبقاً)

افتح الجدول أعلاه. ورقة **Products** فيها الرأس و11 سجلاً كاملاً، وكل حقل غير موثّق
مكتوب صراحةً `Not yet provided` / `Pending verification` / `Documentation required`.
الورقتان `Team_Contacts` و`Analytics` تنشئهما `setupAll()` تلقائياً برؤوسهما.

## الخطوة 2 — Apps Script (دقيقتان)

1. من **الجدول**: `Extensions → Apps Script`.
2. احذف محتوى `Code.gs` الافتراضي.
3. افتح **Code.gs.txt** من Drive ← حدّد الكل ← انسخ ← الصق ← **حفظ**.
4. من قائمة الدوال اختر **`setupAll`** واضغط **Run**، واقبل صلاحيات Drive/Sheets.
   تفعل هذه الدالة كل ما كان مطلوباً يدوياً:
   - تكتب `ADMIN_PIN` و`SPREADSHEET_ID` و`DRIVE_FOLDER_ID` في Script Properties.
   - تنشئ ورقتَي `Team_Contacts` و`Analytics` برؤوسهما.
   - تزرع المنتجات الـ11 (بلا تكرار: تتخطى أي معرّف موجود).
   - تشغّل **اختبار Drive حقيقي**: تنشئ ملفاً في مجلد `products`، تتأكد من رابطه، ثم تحذفه —
     وتطبع النتيجة في السجل (`drive=ok, folder=products, probeUrl=…`).
   - لا حاجة لتشغيل `setupSpreadsheet()` أو `seedProducts()` يدوياً.
5. `Deploy → New deployment → Web app` · `Execute as: Me` · `Who has access: Anyone`
   ← انسخ رابط **`/exec`**.

## الخطوة 3 — في الموقع (نقرتان)

لوحة الإدارة (1948) ← **السحابة والبيانات**:

- «نقطة Apps Script» ← رابط `/exec`
- «معرّف مجلد Google Drive» ← `1KSVvmp8nqEwVtqiG1kMzpUHCByBrftkm`
- اضغط **«فحص الاتصال»** — يجب أن تظهر ✓ لكل صف، ثم **«حفظ ثم تفويض»**.
- أدخل `ADMIN_PIN` أعلاه في حقل رمز الإدارة أعلى اللوحة كي تُكتب التعديلات في الشيت.

## التحقق النهائي

ارفع صورة منتج من المحرّر ← يجب أن يظهر رابط `drive.google.com/file/d/…/view`،
ويُخزَّن **الرابط فقط** لا الصورة، ويظهر الملف داخل مجلد `products`.

> ⚠️ **أمان:** `ADMIN_PIN` مكتوب داخل `Code.gs` لتسهيل التركيب. بعد أن يعمل كل شيء،
> احذفه من الكود واتركه في Script Properties فقط، أو بدّله — لأن أي شخص يفتح الملف يرى الرمز.
> وملف `Code.gs.txt` عام للقراءة كي تستطيع نسخه؛ يمكنك جعله خاصاً بعد التركيب.


---

## ما يبقى عليك بالضبط (دقيقتان)

| # | الخطوة | لماذا لا يمكن أتمتتها |
|---|---|---|
| 1 | لصق `Code.gs.txt` في محرّر Apps Script | إنشاء مشروع Apps Script يحتاج جلسة متصفح Google؛ لا واجهة API لهذا الغرض |
| 2 | تشغيل `setupAll()` مرة واحدة | تنفيذ الكود بصلاحية حسابك على Drive/Sheets |
| 3 | `Deploy → Web app` ونسخ `/exec` | النشر يحتاج موافقتك وحسابك |
| 4 | لصق `/exec` في اللوحة + «حفظ ثم تفويض» | يفتح مجلد Drive في متصفحك لإنشاء جلسة Drive لهذا الجهاز |

كل ما قبل ذلك **منجز**: المجلدات، الجدول بالبيانات، الكود، والرمز.
