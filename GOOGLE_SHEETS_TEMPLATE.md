# قالب Google Sheets — Adrien Gagnon Yemen

> انسخ الهيدرات **حرفياً** (نفس الترتيب ونفس الإملاء). النظام يتعرف على الأعمدة
> بالاسم لا بالموقع، لكن الترتيب المطابق يجعل الاستيراد والتصدير بلا مفاجآت.

---

## 1) الورقة الأولى: `Products`

| # | العمود | نوع القيمة | مثال | إلزامي |
|---|---|---|---|---|
| 1 | `id` | معرّف قصير `AG-001` | `AG-001` | ✅ |
| 2 | `nameEn` | نص إنجليزي | `Ginkgo Biloba Cap` | ✅ |
| 3 | `nameAr` | نص عربي | `جينكو بيلوبا كبسولات` | — |
| 4 | `originalName` | الاسم كما ورد في القائمة الأصلية | `Ginkgo Biloba Cap` | — |
| 5 | `npn` | 8 أرقام أو `Not yet provided` | `80012345` | — |
| 6 | `barcode` | أرقام EAN/UPC أو `Not provided` | `625273012345` | — |
| 7 | `category` | `ortho` \| `internal` \| `vitamins` \| `pharmacy` | `vitamins` | ✅ |
| 8 | `packSize` | حجم العبوة | `30 Capsules` | — |
| 9 | `dosage` | الجرعة (من الوثيقة الرسمية فقط) | `Pending official documentation` | — |
| 10 | `composition` | التركيب (من الوثيقة الرسمية فقط) | `Pending verification` | — |
| 11 | `imageUrl` | رابط https أو `data:image/...` أو فارغ | `https://…/AG-001.webp` | — |
| 12 | `pdfUrl` | رابط المونوغراف | `https://…/monograph.pdf` | — |
| 13 | `physicianNotesEn` | ملاحظات الطبيب EN | … | — |
| 14 | `physicianNotesAr` | ملاحظات الطبيب AR | … | — |
| 15 | `pharmacistNotesEn` | ملاحظات الصيدلي EN | … | — |
| 16 | `pharmacistNotesAr` | ملاحظات الصيدلي AR | … | — |
| 17 | `clinicalEvidence` | الأدلة السريرية | `Documentation required` | — |
| 18 | `qualityDocuments` | **JSON** لخزانة الوثائق | 👇 | — |
| 19 | `halalDocumentation` | **JSON** لشهادة الحلال | 👇 | — |
| 20 | `storageInstructions` | ظروف الحفظ | `Pending official documentation` | — |
| 21 | `active` | `TRUE` / `FALSE` | `TRUE` | — |
| 22 | `updatedAt` | ISO 8601 | `2026-12-12T20:00:00.000Z` | — |

### شكل `qualityDocuments` (خلية JSON واحدة)

```json
[
  {"key":"npn", "verified":true,  "documentUrl":"https://…/npn-ag001.pdf", "issuedDate":"2025-03-01", "expiryDate":""},
  {"key":"hplc","verified":false, "documentUrl":"", "issuedDate":"", "expiryDate":""},
  {"key":"gmp", "verified":false, "documentUrl":"", "issuedDate":"", "expiryDate":""},
  {"key":"halal","verified":false,"documentUrl":"", "issuedDate":"", "expiryDate":""}
]
```

> ⚠️ **قاعدة صارمة يفرضها الكود في مكانين (الواجهة والخادم):**
> `verified` لا تُقرأ إلا إذا كان `documentUrl` رابطاً http/https صالحاً.
> أي `"verified": true` بلا رابط **يُعاد كتابته إلى `false` تلقائياً**. لا شهادة بلا مستند.

### شكل `halalDocumentation`

```json
{"verified": true, "documentUrl": "https://…/halal-ag001.pdf", "certificateNo": "HAL-2025-1234", "issuedDate": "2025-01-10", "expiryDate": "2027-01-09"}
```

---

## 2) الورقة الثانية: `Team_Contacts`

| # | العمود | نوع القيمة | مثال | إلزامي |
|---|---|---|---|---|
| 1 | `repId` | معرّف ثابت يُشفَّر في QR | `REP-ADEN-01` | ✅ |
| 2 | `repName` | الاسم EN | `Adrien Gagnon — Aden (Mansoura)` | ✅ |
| 3 | `repNameAr` | الاسم AR | `أدريان غانيون — عدن (المنصورة)` | — |
| 4 | `repTitle` | المسمى EN | `Medical Representative` | — |
| 5 | `repTitleAr` | المسمى AR | `مندوب طبي` | — |
| 6 | `whatsapp` | أرقام دولية بلا `+` وبلا `00` | `967771234567` | — |
| 7 | `email` | بريد صحيح | `rep@example.com` | — |
| 8 | `district` | `aden` \| `crater` \| `mansoura` \| `lahij` \| `taiz` | `aden` | — |
| 9 | `specialty` | `all` \| `ortho` \| `internal` \| `pharmacy` \| `gp` | `all` | — |
| 10 | `supervisorId` | معرّف المشرف العلمي | `SUP-01` | — |
| 11 | `active` | `TRUE` / `FALSE` | `TRUE` | — |

> 🔑 **قاعدة الـ QR:** الكود المطبوع يحمل `?rep=REP-ADEN-01` فقط. لا يوجد رقم هاتف
> داخل أي كود. لذلك **تغيير `whatsapp` في هذه الورقة لا يُبطل أي QR مطبوع** — وهذا
> هو جوهر اختبارك الثاني.

---

## 3) الورقة الثالثة: `Analytics`

| # | العمود | مثال |
|---|---|---|
| 1 | `eventId` | `evt_9f2c1a7b3d4e5f60` |
| 2 | `eventType` | `visit` \| `qr_scan` \| `product_view` \| `npn_attempt` \| `pdf_download` \| `whatsapp_lead` \| `contact_save` \| `ocr_scan` |
| 3 | `productId` | `AG-001` |
| 4 | `productName` | `Ginkgo Biloba Cap` |
| 5 | `repId` | `REP-ADEN-01` |
| 6 | `district` | `aden` |
| 7 | `specialty` | `ortho` |
| 8 | `sessionId` | `ses_ab12cd34ef56gh78` |
| 9 | `deviceType` | `mobile` \| `tablet` \| `desktop` |
| 10 | `timestamp` | `2026-12-12T20:15:00.000Z` |
| 11 | `metadata` | `{"npn":"80012345","foundLocal":true}` |

> هذه الورقة **تُكتب من الخادم فقط**. لا تُعدّلها يدوياً — يكفي أن تكون موجودة.
> الخادم يرفض أي `eventId` مكرر، فالطابور الذي يُعاد إرساله بعد انقطاع الشبكة
> **لا يضاعف الأرقام**.

---

## 4) خطوات الإعداد (10 دقائق)

### أ) إنشاء الجدول
1. افتح <https://sheets.new> وسمّه `Adrien Gagnon — Yemen Database`.
2. أنشئ 3 أوراق بأسماء **حرفية**: `Products` · `Team_Contacts` · `Analytics`.
3. الصق الهيدرات من الجداول أعلاه في الصف الأول.
4. (اختياري) لتعبئة المنتجات الـ11 تلقائياً: افتح Apps Script ونفّذ `seedProducts()`.

### ب) نشر الورقتين للقراءة (CSV)
لكل من `Products` و`Team_Contacts`:
1. `File → Share → Publish to web`.
2. اختر الورقة (مثلاً `Products`) → الصيغة **CSV** → `Publish`.
3. انسخ الرابط. شكله:
   `https://docs.google.com/spreadsheets/d/e/2PACX-…/pub?gid=0&single=true&output=csv`

> ⚠️ استخدم رابط **Publish to web** وليس رابط `export?format=csv` العادي.
> الثاني يطلب تسجيل دخول ويفشل داخل المتصفح (CORS).

### ج) نشر Apps Script
1. من الجدول: `Extensions → Apps Script`.
2. الصق محتوى `Code.gs` كاملاً.
3. `Project Settings → Script Properties` → أضف:
   | Property | القيمة |
   |---|---|
   | `ADMIN_PIN` | سلسلة طويلة عشوائية (هذا هو رمز الإدارة الحقيقي) |
   | `SPREADSHEET_ID` | معرّف الجدول من الرابط بين `/d/` و`/edit` |
4. `Deploy → New deployment → Web app` → *Execute as: Me* · *Who has access: Anyone*.
5. انسخ رابط `/exec`.

### د) الربط بالواجهة
1. افتح الموقع → **لوحة الإدارة** → `1948` → تبويب **«السحابة والفريق»**.
2. الصق: Products CSV · Team CSV · Apps Script endpoint.
3. في حقل **Admin PIN** اكتب نفس قيمة `ADMIN_PIN` (يُحفظ في ذاكرة الصفحة فقط، لا في المتصفح).
4. **حفظ** ثم **مزامنة الآن**.

---

## 5) اختبار القبول (الاختبار الثاني من اختباراتك الثلاثة)

1. على الهاتف أ: افتح رابط الموقع.
2. على الكمبيوتر: في `Team_Contacts` غيّر `whatsapp` للمندوب `REP-ADEN-01`.
3. على الهاتف ب (أو أعد فتح الهاتف أ): يجب أن يظهر الرقم الجديد.
4. اسحب QR قديم للمندوب نفسه → يجب أن يفتح واتساب على **الرقم الجديد**، لأن الكود يحمل المعرّف لا الرقم.

---

## 6) استكشاف الأخطاء

| العَرَض | السبب المحتمل | الحل |
|---|---|---|
| «تلقّينا HTML لا CSV» | رابط `export` بدل `pub` | أعد النشر عبر Publish to web |
| «لا توجد صفوف صالحة — تم تجاهل استجابة السحابة» | عمود `id` أو `nameEn` فارغ، أو `category` غير معروف | راجع الشروط الإلزامية أعلاه |
| «فشلت المزامنة — تُستخدم البيانات المحلية» | الشبكة أو رابط خاطئ | البيانات المحلية تبقى سليمة؛ صحّح الرابط وأعد المحاولة |
| زر واتساب يظهر «رقم غير مُهيأ» | `whatsapp` فارغ | أدخل الرقم بالصيغة الدولية بلا `+` |
| كتابة إدارية مرفوضة | `ADMIN_PIN` مختلف بين الواجهة والخادم | أعد إدخال الرمز في تبويب الإعدادات |
