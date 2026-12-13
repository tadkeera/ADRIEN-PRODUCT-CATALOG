# دليل النشر — Adrien Gagnon Yemen

دليل تنفيذي كامل: من الملفات إلى تطبيق يعمل على هواتف المندوبين، ثم ربط Google Sheets.
**الزمن المتوقع: 25–40 دقيقة.** لا يحتاج أي أدوات بناء ولا Node.js.

---

## 1 · المتطلبات

| العنصر | مطلوب؟ | ملاحظة |
|---|---|---|
| استضافة ملفات ثابتة | ✅ | **Vercel** (المستخدم حالياً) — أو GitHub Pages |
| HTTPS | ✅ **إلزامي** | بدون HTTPS لا تعمل الكاميرا ولا الـ Service Worker |
| حساب Google | ✅ للشيت | لتشغيل Apps Script |
| نطاق خاص | اختياري | النطاق الفرعي للمستضيف يكفي |

> **تحذير:** فتح `index.html` من القرص (نقر مزدوج) يعطي `file://` — عندها لا كاميرا،
> ولا تخزين مؤقت، ولا جلب شيتات. يجب أن يُخدَم عبر HTTP/HTTPS.

---

## 2 · النشر على GitHub Pages (بديل احتياطي — ليس المسار الحالي)

```bash
# 1) من جهازك أو من هذه المساحة
cd repo
git add -A && git commit -m "Deploy"
git push origin main
```

2. في GitHub: **Settings → Pages**
3. **Source:** `Deploy from a branch` · **Branch:** `main` · **Folder:** `/ (root)`
4. اضغط **Save** وانتظر دقيقة
5. الرابط يصبح: `https://<account>.github.io/ADRIEN-PRODUCT-CATALOG/`

### تحقق فوري بعد النشر

| # | افتح | المتوقع |
|---|---|---|
| 1 | الرابط الرئيسي | الدليل يظهر (11–13 منتجاً) والشعار أعلى الصفحة |
| 2 | `…/tools/scanner-test.html` | HTTPS = yes · getUserMedia = available |
| 3 | أيقونة القفل في المتصفح | اتصال آمن (شهادة صحيحة) |

### ملاحظة: لا نستخدم Netlify (لا ملفات `netlify.toml` ولا `_redirects`)

اسحب مجلد المشروع إلى <https://app.netlify.com/drop> — نشر فوري مع HTTPS.

---

## 3 · Google Sheets + Apps Script

### 3.1 إنشاء الشيت

1. أنشئ جدول Google جديداً وسمّه `Adrien Gagnon — Yemen`
2. أنشئ ثلاثة تابات بالأسماء **الحرفية**:

```
Products        Team_Contacts        Analytics
```

3. رؤوس الأعمدة **بالترتيب نفسه** موجودة في `GOOGLE_SHEETS_TEMPLATE.md` — انسخها كما هي.
   تغيير ترتيب الأعمدة يكسر قراءة الصفوف.

### 3.2 لصق الكود

1. من الشيت: **Extensions → Apps Script**
2. امسح المحتوى الافتراضي والصق كامل ملف `Code.gs`
3. احفظ (Ctrl/Cmd + S)

### 3.3 إعداد Script Properties — الخطوة الأمنية الحقيقية

**Project Settings (⚙) → Script Properties → Add property** ثلاث مرات:

| Property | القيمة | إلزامي |
|---|---|---|
| `ADMIN_PIN` | نص طويل عشوائي (32 حرفاً) — **ليس** `1948` | ✅ |
| `SPREADSHEET_ID` | من رابط الشيت: `…/spreadsheets/d/`**`هذا`**`/edit` | ✅ |
| `ALLOWED_ORIGIN` | `https://<account>.github.io` | اختياري (للسجلات) |

> `1948` في الواجهة يحجب الشاشة فقط ولا يحمي شيئاً. الحماية الفعلية هي `ADMIN_PIN` هنا.

### 3.4 النشر كتطبيق ويب

**Deploy → New deployment → Select type: Web app**

| الحقل | القيمة |
|---|---|
| Description | `Adrien Gagnon API` |
| Execute as | **Me** |
| Who has access | **Anyone** |

اضغط **Deploy** ووافق على الصلاحيات، ثم انسخ رابط **`/exec`** (ليس `/dev`).

بعد أي تعديل على `Code.gs` يجب **Deploy → Manage deployments → Edit → Version: New version**.
بدون ذلك يبقى الكود القديم يعمل وتبدو التعديلات «بلا أثر».

---

## 4 · نشر بيانات الشيت (الفخ الأكثر شيوعاً)

الواجهة تقرأ المنتجات والفريق من **رابط CSV منشور**، وتكتب إلى `/exec`.

1. **File → Share → Publish to web**
2. اختر تاب `Products` → صيغة **Comma-separated values (.csv)** → **Publish**
3. كرّر للتاب `Team_Contacts`
4. انسخ الرابطين؛ يبدوان هكذا:

```
https://docs.google.com/spreadsheets/d/e/2PACX-.../pub?gid=0&single=true&output=csv
```

**لا تستخدم** الرابط المصدَّر من File → Download. المتصفح لا يستطيع قراءته (CORS)، وسترى
خطأ «HTML not CSV».

### الربط في التطبيق

**لوحة الإدارة (المفتاح 1948) → الإعدادات → السحابة والفريق:**

| الحقل | ما يُلصق |
|---|---|
| Products CSV URL | رابط `output=csv` للتاب Products |
| Team CSV URL | رابط `output=csv` لتاب Team_Contacts |
| Apps Script endpoint | رابط `/exec` |
| Admin token | قيمة `ADMIN_PIN` نفسها |

ثم اضغط **اختبار الاتصال**. النتيجة المتوقعة:

```
Products CSV    11 row(s)          ✅
Team CSV         4 row(s)          ✅
Apps Script      <endpoint>        ✅
Admin PIN        accepted          ✅
```

إن ظهر «HTML not CSV» فالرابط مصدَّر بطريقة خاطئة، والفريق يعمل بالبيانات المدمجة حتى يُصلح.

---

## 5 · تحديث أرقام المندوبين

**هذا هو السيناريو الذي أُصلح في المرحلة 3.**

1. عدّل رقم المندوب في تاب `Team_Contacts`
2. لا تعِد نشر الرابط إن كان منشوراً مسبقاً — التغيير يظهر تلقائياً
3. على الهاتف: اسحب للتحديث، أو أغلق التطبيق وافتحه

**رموز QR القديمة تبقى صالحة.** الرمز يحمل `?rep=REP-ADEN-01` فقط، وأي تغيير في الرقم أو
المنطقة أو التخصص يصل عبر التحديث — لا حاجة لإعادة طباعة البطاقات.

---

## 6 · التحقق على هاتف مندوب

افتح `…/tools/scanner-test.html` على الهاتف ونفّذ الخمس خطوات:

| الخطوة | المعنى إن فشلت |
|---|---|
| Secure context = no | الصفحة ليست على HTTPS — الكاميرا مستحيلة |
| getUserMedia = missing | متصفح قديم أو WebView مضمَّن |
| فتح الكاميرا فشل | ارفض الإذن من إعدادات الموقع ثم أعد المحاولة |
| الباركود لا يُقرأ | أبعِد الكاميرا 15–20 سم، أضِف إضاءة، امسح بثبات |
| OCR لا يقرأ | قرّب الملصق حتى يملأ الإطار الذهبي |

الإدخال اليدوي يعمل دائماً كبديل — التطبيق لا يتوقف على الكاميرا.

---

## 7 · استكشاف الأخطاء

| العرض | السبب | الحل |
|---|---|---|
| «الكاميرا غير مدعومة» | `file://` أو HTTP | انشر على HTTPS |
| «تعذّر الوصول» | الإذن مرفوض | إعدادات الموقع → الكاميرا → السماح |
| «HTML not CSV» | رابط Download بدل Publish | استخدم `output=csv` المنشور |
| الأرقام القديمة تظهر | الشيت غير منشور بعد التعديل | File → Share → Publish to web → Republish |
| التحليلات لا تصل | `/exec` خطأ أو token مرفوض | اختبار الاتصال → تحقق من `ADMIN_PIN` |
| التعديلات لا تظهر | نسخة قديمة من الـ deployment | Manage deployments → New version |
| التطبيق لا يعمل دون اتصال | زيارة واحدة لم تحدث بعد | افتحه مرة على الشبكة ثم أعد التحميل |
| الشعار لا يظهر | مسار خاطئ | يجب أن يكون `assets/logo.png` |

---

## 8 · قائمة تحقق نهائية قبل التسليم

- [ ] التطبيق يفتح على HTTPS ويظهر الدليل
- [ ] `tools/scanner-test.html` يعرض HTTPS = yes
- [ ] الباركود يُمسح على هاتف واحد حقيقي على الأقل
- [ ] إدخال NPN يدوياً يفتح سجل Health Canada
- [ ] `ADMIN_PIN` طويل وعشوائي ومختلف عن `1948`
- [ ] اختبار الاتصال: أربعة أسطر ✅
- [ ] تغيير رقم في الشيت يظهر على الهاتف
- [ ] وضع الطيران: التطبيق يفتح ويُظهر البيانات المخزّنة
- [ ] AG-004 / AG-007 / AG-009 بلا صورة (حتى تُرفع صورها)
- [ ] لا يوجد أي token أو كلمة مرور داخل ملفات الموقع

---

## 9 · الصيانة

| المهمة | التكرار |
|---|---|
| تحديث أرقام الفريق | عند تغيّر مندوب |
| نسخة احتياطية من الشيت | أسبوعياً (File → Make a copy) |
| مراجعة التحليلات | شهرياً |
| تحديث `VERSION` في `service-worker.js` | عند أي تغيير في الملفات |

تغيير `VERSION` هو ما يجبر المتصفح على إنزال النسخة الجديدة بدل الاحتفاظ بالقديمة.

---

## 10 · النشر على Vercel (منفَّذ فعلاً)

التطبيق منشور ويعمل الآن على:

```
https://adrien-gagnon-yemen.vercel.app
```

| البند | القيمة |
|---|---|
| المشروع | `adrien-gagnon-yemen` |
| الحساب | `tadkeeras-projects` |
| النوع | موقع ثابت (بلا بناء) |
| صفحة فحص الكاميرا | `…/tools/scanner-test.html` |
| الربط بـ GitHub | ✅ `tadkeera/ADRIEN-PRODUCT-CATALOG` |

### ماذا يفعل `vercel.json`

| القاعدة | السبب |
|---|---|
| `max-age=0, must-revalidate` لـ `index.html` و`service-worker.js` و`js/` و`css/` | حتى لا يبقى المتصفح على نسخة قديمة بعد أي تحديث |
| `max-age=604800` لـ `assets/` و`vendor/` | صور ومكتبات لا تتغير كثيراً |
| `immutable` لـ `fonts/` | لا تتغير أبداً |
| `Permissions-Policy: camera=(self)` | يسمح بالكاميرا لهذا النطاق فقط |
| `X-Content-Type-Options: nosniff` | يمنع تفسير ملف بنوع خاطئ |
| `cleanUrls` | روابط بلا `.html` |

### التحديث بعد اليوم

بما أن GitHub مربوط بالمشروع، **كل `git push` على `main` يُنشر تلقائياً**.
إن رفعت `VERSION` في `service-worker.js` مع كل تعديل، تصل النسخة الجديدة للمندوبين.

### إعادة النشر يدوياً

```bash
npx vercel --prod          # بعد تسجيل الدخول، من مجلد المشروع
```

### تحقق سريع على الرابط الحقيقي

| # | المتوقع |
|---|---|
| 1 | الدليل يفتح ويظهر الشعار والمنتجات |
| 2 | `…/tools/scanner-test.html` → HTTPS = yes |
| 3 | الكاميرا تفتح والباركود يُقرأ على الهاتف |
| 4 | وضع الطيران → التطبيق يفتح بـ 11 منتجاً من الـ cache |


---

## 11 · أصول الاستوديو ثلاثي الأبعاد على Vercel

الملفات التالية تُرفع مع المستودع كما هي، ولا تحتاج أي خطوة بناء:

```
assets/models/knee-joint.glb          453 KB   model/gltf-binary
assets/models/gojoint-bottle.glb      544 KB   model/gltf-binary
assets/models/energex-bottle.glb      762 KB   model/gltf-binary
assets/models/*.usdz                   1.6 MB  model/vnd.usdz+zip   (AR على آيفون)
assets/models/hotspots.json             3 KB   application/json
assets/models/*-poster.jpg             4 × 40 KB  poster
vendor/model-viewer.min.js            935 KB   (مستضاف محلياً — لا CDN)
```

`vercel.json` يضبط `Content-Type` الصحيح لـ `.glb` و`.usdz` ونوع `hotspots.json` وكاش
أسبوع لها، ويُبقي `js/` و`css/` و`service-worker.js` بلا كاش طويل كي يصل التحديث فوراً.
ملفات `assets/models/*.glb` ليست سرّية ولا تحتاج متغيرات بيئة.

### قائمة تحقق بعد النشر (3D)

| # | افتح | المتوقع |
|---|---|---|
| 1 | `…/#studio` | النموذج يظهر ويدور، 5 نقاط على الركبة |
| 2 | تبويب GO JOINTS | الملصق مقروء والنقاط الثلاث على الملصق |
| 3 | زر AR على أندرويد (Chrome) | يفتح Scene Viewer ويضع العبوة على سطح |
| 4 | زر AR على آيفون (Safari) | يفتح AR Quick Look عبر `.usdz` |
| 5 | جهاز بلا دعم AR | الزر يتحول إلى «كيف أعرضه بالواقع المعزّز» + شرح |
| 6 | امسح QR بالهاتف | يفتح نفس التبويب ويحفظ `?rep=` |
| 7 | `?calibrate=true` | لوحة معايرة ونسخ JSON |
| 8 | وضع الطيران بعد أول زيارة | الاستوديو يعمل (GLB و model-viewer في الكاش) |
