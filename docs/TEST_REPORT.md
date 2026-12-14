# تقرير الاختبار الموحَّد — Adrien Gagnon Yemen

**التاريخ:** 2026-12-13 · **الإصدار:** `10adab6` + المرحلة 5 (الوحدة ب) · **الـ Service Worker:** `v2.5.0`

كل رقم في هذا التقرير مأخوذ من تشغيل فعلي لسكربتات الاختبار، لا من تقدير.
الأوامر موجودة أسفل كل جدول ليتمكّن أي شخص من إعادة تشغيلها.

---

## الملخص

| المجموعة | الملف | النتيجة |
|---|---|---|
| بنية التطبيق والواجهة | `test_app.py` | ✅ ناجح |
| العمل دون اتصال (PWA) | `test_pwa.py` | ✅ ناجح |
| الأمان | `test_security.py` | ✅ ناجح |
| Google Sheets + Apps Script | `test_phase3.py` | ✅ **15/15** |
| الكاميرا (باركود + OCR) | `test_phase4_final.py` | ✅ **14/14** |
| إصلاحات الواجهة | `test_ui_fixes.py` | ✅ **4/4** |
| جاهزية التسليم | `test_phase5.py` | ✅ **19/19** |
| المسح دون إنترنت | `test_offline_scan.py` / `test_offline_app_scan.py` | ✅ ناجح |
| الاستوديو ثلاثي الأبعاد و WebAR | `test_phase5_3d.py` | ✅ **20/20** |

**الإجمالي: 52 نتيجة اختبار صريحة + 4 مجموعات بنيوية.** صفر أخطاء JavaScript غير ملتقطة
في جميع المسارات المختبرة.

---

## 1 · بنية التطبيق (`test_app.py`)

```
productCards        11          mobileCards          11
categoryChips        5          mobileOverflow        0
portalTabs           3          qrCanvas              2
kpis                 8          settingsPanels        5
charts               4          productRows          17
ERRORS              []          CONSOLE (warn/err)   []
```
الشاشة بعرض 390px **بلا تمرير أفقي** (`mobileOverflow: 0`).

```bash
python3 test_app.py
```

---

## 2 · العمل دون اتصال (`test_pwa.py`)

```
OFFLINE RELOAD: OK
  cards: 11 · ready: 1 · images from cache: 8 · logo: True
  conn pill: offline · modal offline: Fibre Plus Cap
PAGEERRORS: []
```

قطع الشبكة كاملاً ثم إعادة تحميل: التطبيق يفتح، الصور تُخدَم من الـ cache (8 صور + الشعار)،
وسجل المنتج يعمل.

---

## 3 · الأمان (`test_security.py`)

| الفحص | النتيجة |
|---|---|
| XSS مخزَّن: `<img src=x onerror=window.__xss=1>` | يُعرض **كنص** — `window.__xss: 0` |
| `safeUrl` | `['', 'https://ok.test/a', '']` — `javascript:` و`data:` مرفوضان |
| رابط NPN | `…/info?licence=80012345` ✅ |
| تحقق الصيغة | 8 أرقام ✅ · 5 أرقام ❌ (`length`) · فارغ ❌ (`empty`) |
| روابط واتساب | `967771234567` ✅ · `002…` يُطبَّع ✅ · تالف → فارغ |
| vCard | CRLF صحيح |

---

## 4 · Google Sheets + Apps Script (`test_phase3.py`) — 15/15

```
PASS 1a. products CSV fetched                 2026-12-12T20:57:01Z
PASS 1b. team CSV merged                      967771111111
PASS 2.  HTML-instead-of-CSV rejected         11 products intact · state=failed
PASS 3a. events queued while offline          2
PASS 3b. queue flushed on reconnect           left=0
PASS 3c. server received the events           0 -> 2
PASS 3d. duplicate batch is idempotent        accepted: 0
PASS 4a. wrong admin token rejected
PASS 4b. missing token rejected
PASS 5.  verified without document -> false
PASS 6a. QR carries only the rep id           ?rep=REP-ADEN-01&area=aden&spec=all
PASS 6b. old QR -> new number on a 2nd device 967779999999
PASS 6c. WhatsApp link uses the new number
PASS 7.  cloud analytics summary              scope=cloud · total=3
PASS 8.  no uncaught page errors
```

**الخلل الجوهري الذي كشفته هذه المجموعة:** تغيير رقم مندوب في الشيت لم يكن يصل إلى الهاتف،
لأن الدمج كان يقارن `updatedAt` فقط، وسجل الشيت والمدمج بلا تاريخ → تعادل → المدمج يفوز.
أُصلح بترتيب صريح: `local-edit(3) > cloud(2) > cache(1) > embedded(0)` ثم التاريخ.
**تحذير للمطوّر القادم: لا تُعِد مقارنة التاريخ وحدها.**

---

## 5 · الكاميرا (`test_phase4_final.py`) — 14/14

الكاميرا الحقيقية غير متاحة في بيئة الاختبار، فلم أزعم نجاحاً. استُخدمت **كاميرا Chromium
وهمية** تُغذّى بملف فيديو Y4M غير مضغوط يحتوي باركود EAN-13 وملصق NPN حقيقيين.

```
PASS A2. EAN-13 decoded                    6252730123458
PASS B1. OCR recovers the NPN              800123455100 -> 80012345
PASS C.  UPC-A <-> EAN-13                  4/4 spellings -> AG-001
PASS D1-D3. camera denied: clear message, manual entry, no ghost video
PASS D4. manual entry opens a record with no camera
PASS F1. #barcode-start acquires a real camera track   1056x420
PASS F2. decoded barcode opens the product record      "Ginkgo Biloba Cap"
PASS F3. camera released after the read                tracks:['ended'] videos:0
PASS E1/E2. zero uncaught errors (both runs)
```

### خمسة أخطاء حقيقية كُشفت وأُصلحت
1. `qrbox` + `aspectRatio` كانا يقصّان الإطار فتُقطع أشرطة حماية الباركود → صفر قراءات.
2. حاوية المكتبة كانت بصفر بكسل → لا فك تشفير.
3. مسار الكاميرا بقي **حيّاً** بعد نجاح القراءة → ضوء الكاميرا يبقى مضاءً.
4. `showNotFound` كان يرمي `ReferenceError` بسبب `state` غير المستورد.
5. `tessedit_pageseg_mode: '7'` (سطر واحد) كان يُرجع نصاً فارغاً حين يلتقط الإطار سطرين.

---

## 6 · إصلاحات الواجهة (`test_ui_fixes.py`) — 4/4

| الفحص | النتيجة |
|---|---|
| لا نصوص PENDING إنجليزية داخل المودال العربي (4 منتجات) | ✅ |
| تُستخدم الصياغة العربية `بانتظار التحقق` / `بانتظار الوثيقة الرسمية` | ✅ |
| زر واتساب لا يغطي أي عنصر عند 390px | ✅ |
| زر واتساب لا يغطي أي عنصر عند 1366px | ✅ |

---

## 7 · المسح دون إنترنت — تحقق إضافي

| السيناريو | النتيجة |
|---|---|
| `tools/scanner-test.html` بلا شبكة بعد زيارة واحدة | باركود مقروء `6252730123458` · **صفر طلبات CDN** |
| التطبيق الرئيسي بلا شبكة | «Ginkgo Biloba Cap» · **صفر طلبات خارجية** |

السبب: المكتبة موجودة محلياً في `vendor/html5-qrcode.min.js` وتُحمَّل **قبل** الـ CDN،
والصفحة تُسجّل Service Worker. قبل هذا الإصلاح كانت الصفحة لا تُسجّل Service Worker إطلاقاً
والمسح يفشل دون إنترنت.

---

## 8 · جاهزية التسليم (`test_phase5.py`) — 19/19

يتحقق من الوثائق **مقابل الواقع**، لا من وجود ملفات فقط:

- الوثائق السبع موجودة وليست هيكلاً فارغاً
- **لا يوجد أي token** في أي ملف مشحون
- كل ملف مذكور في `README.md` موجود فعلاً
- `python3 -m http.server 8080` يخدم التطبيق (HTTP 200)
- نسخة الـ cache مرفوعة (`v1.1.0`) والمكتبة المحلية وصفحة الفحص داخل الـ shell
- المكتبة تُحمَّل محلياً **قبل** الـ CDN
- `ADMIN_PIN` في Script Properties ويُتحقق منه في كل كتابة
- الدليل يحذّر أن مفتاح `1948` ليس أماناً
- أعداد المنتجات (13) والمندوبين (4) في الوثائق = البيانات الفعلية
- **AG-004 / AG-007 / AG-009 بلا صورة** كما طُلب
- كل روابط `docs/*.md` تعمل

---

## 9 · حدود حقيقية — ما لا يُثبته هذا التقرير

1. **لا يوجد اختبار على هاتف حقيقي** في هذه البيئة. صحة المسار مؤكَّدة بكاميرا افتراضية
   بإطار حقيقي، لكن جودة عدسة هاتف معيّن تُختبر بصفحة `tools/scanner-test.html` على الجهاز.
2. **OCR يعتمد على الإضاءة:** ملصق لامع أو مائل قد يحتاج محاولة ثانية. الإدخال اليدوي بديل دائم.
3. **مكتبة OCR (tesseract) ما زالت تُحمَّل من CDN** في أول استخدام ثم تُخزَّن في `ag-libs`.
   المسح بالباركود يعمل دون إنترنت؛ قراءة NPN تحتاج اتصالاً واحداً أولاً.
4. **محاكي Sheets محلي**، ليس Google الفعلي: نفس منطق `Code.gs` مُنفَّذ في Node، لكن سلوك
   Google في الصلاحيات والنشر يجب تجربته مرة واحدة على الشيت الحقيقي.

---

## إعادة التشغيل الكامل

```bash
cd /path/to/repo && python3 -m http.server 8080 &
cd tools/local-sync-simulator && node server.js &     # للمرحلة 3

cd /home/user
python3 test_app.py && python3 test_pwa.py && python3 test_security.py \
  && python3 test_phase3.py && python3 test_phase4_final.py \
  && python3 test_ui_fixes.py && python3 test_phase5.py
```

الكاميرا تحتاج Chromium مع:
`--use-fake-device-for-media-stream --use-file-for-fake-video-capture=barcode_only.y4m`

---

## 9 · الاستوديو ثلاثي الأبعاد و WebAR (`test_phase5_3d.py`) — 20/20

التشغيل: `python3 test_phase5_3d.py` (يتطلب خادماً على `:8091` من جذر المستودع).

```
PASS  1. three binary GLB models exist        {'knee-joint': 464312, 'gojoint-bottle': 557148, 'energex-bottle': 779760}
PASS  2. each GLB is valid glTF 2.0, < 5 MB, with PBR materials
PASS  3. label textures survive export (textured primitive present)
PASS  4. knee-joint.glb uses the palette split into 7 material groups
PASS  5. iOS USDZ companions exist, re-open and are 64-byte aligned
PASS  6. hotspots.json holds 5 knee + 3 + 3 markers
PASS  7. every hotspot has a position and a normal
PASS  8. every hotspot lies on real geometry (raycast back onto the surface)
PASS  9. studio section with three tabs exists
PASS 10. toolbar has auto-rotate, reset, hotspots and fullscreen
PASS 11. AR button is present in both languages
PASS 12. calibrate mode is implemented behind ?calibrate=true
PASS 13. QR code keeps tab and rep parameter
PASS 14. no camera / barcode scanner added to the studio
PASS 15. service worker bumped (v2.5.0) and pre-caches the 3D shell
PASS 16. vercel.json serves GLB/USDZ with the right content types
PASS 17. no Netlify configuration files exist
PASS 18. vendor library is bundled locally (works offline)
PASS 19. browser: model-viewer loads the GLB and shows the tab's markers
PASS 20. browser: QR keeps rep+tab, AR fallback, hotspot cards, tab switching,
         Arabic RTL and no horizontal scroll at 390px
```

**إعادة تشغيل كامل الحزمة بعد تعديلات النماذج** (2026-12-14):
`test_phase1v2` 23/23 · `test_phase3v2` 28/28 · `test_phase4v2` 33/33 ·
`test_phase5` 19/19 · `test_phase5_3d` 20/20 — بلا أي تراجع.

الاختبار 19–20 يعمل في Chromium حقيقي (Playwright + SwiftShader) وليس بتفتيش نصّي. القيم
المقاسة: `model-viewer.loaded === true`، عدد النقاط 3 للتبويب النشط و5 للركبة بعد التبديل
(أي أن نقاط التبويب السابق تُزال فعلياً)، بطاقة النقطة تأخذ الصنف `is-filled`،
`document.documentElement.dir === 'rtl'` بعد التحويل للعربية، و
`scrollWidth <= 391` على شاشة 390px.

### حدود هذا الاختبار
لم يُجرَّب الواقع المعزّز على جهاز حقيقي (لا كاميرا في بيئة الاختبار). ما جُرِّب هو:
تحميل النموذج، عرض النقاط، فتح البطاقات، تبديل التبويبات، QR، بديل AR عند عدم الدعم،
RTL، والعرض على 390px.
