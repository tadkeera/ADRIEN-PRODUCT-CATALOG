# البدء من صفر — نسخة مبسّطة (4 خطوات)

**الهدف:** أن يعمل رفع الصور وملفات PDF إلى Drive من لوحة الإدارة، والتزامن مع Google Sheets.

---

## 0) ما هو جاهز مسبقاً في حسابك (لا تلمسه)

| العنصر | المعرّف |
|---|---|
| مجلد **Adrien Gagnon Yemen** | `1KSVvmp8nqEwVtqiG1kMzpUHCByBrftkm` |
| مجلد **products** | `1kWs4_0L8QHtOsHIVCvzPPCLHByJJrlIA` |
| مجلد **products/images** (كتابة عامة، للرفع من الموقع) | `14iY5uj3kO41iGLKk_umnfTXrU8Dz7LLC` |
| مجلد **products/pdfs** (كتابة عامة) | `1O3IYsSfO9QQ8gqMaH4fh0gyR3p18bdg8` |
| جدول **Adrien Gagnon Yemen — Catalogue Data** (11 منتجاً جاهزاً) | `1Ns9A-gjYEsjetpQMhqKquc2piJCrar04hl5O48g93hs` |
| ملف **Code.gs.txt** (الإصدار 4.4 — يقبل رابط مجلد أو معرّفاً) | `16CGMYB7Ekjb0F25XZH1FcUglh8e7wjk4` |
| ملف **setup_addon.gs.txt** (اختياري: بلوك `setupAll` وحده) | `19_WKtbryg2ygQ6vHo8_JOxI86JDbCUqv` |
| ملف **patch_drive_folder.gs.txt** (اختياري: قبول رابط مجلد بدل معرّفه) | `1qjnEeOizPR_1ZIIEI1ybNPB0UoG1tv6u` |

تم اختبار الكتابة في مجلد `images` فعلياً (رُفع ملف تجريبي ثم حُذف) — إذا كان الرفع من الموقع يفشل، فالسبب ليس المجلد.

---

## 1) افتح Apps Script من **الجدول** (مهم)

اقرأ هذا جيداً لأن هذه هي النقطة التي تفشل عند معظم الناس:

> يجب أن تفتح Apps Script من داخل جدول البيانات نفسه:
> الجدول ← `Extensions` (ملحقات) ← `Apps Script`
>
> بهذه الطريقة يصبح السكربت **مرتبطاً** بالجدول (container-bound)، فيستطيع
> `SpreadsheetApp.getActiveSpreadsheet()` أن يجد الجدول تلقائياً.
> إذا أنشأت السكربت من `script.google.com` مباشرة، فلن يجد الجدول وسيظهر خطأ.

## 2) الصق الكود

1. في المحرّر: احذف كل المحتوى الموجود في `Code.gs`.
2. افتح **Code.gs.txt** من Drive ← حدّد الكل (Ctrl+A) ← انسخ ← الصق.
3. اضغط **Save** (أيقونة القرص 💾). تأكد أن اسم الملف هو `Code.gs`.

## 3) شغّل `setupAll`

1. من القائمة المنسدلة أعلى المحرّر اختر **`setupAll`**.
2. اضغط **Run**.
3. ستظهر نافذة صلاحيات → **Review permissions** → اختر حسابك → **Advanced**
   → **Go to (unsafe)** → **Allow**. (كلمة "unsafe" طبيعية لأي سكربت شخصي غير مُصدَّق.)
4. انظر إلى **Execution log**: يجب أن ترى سطراً مثل
   `drive=ok, folder=products, probeUrl=https://drive.google.com/file/d/...`

## 4) انشر كـ Web app

1. زر **Deploy** ← **New deployment**.
2. أيقونة الترس ⚙ ← **Web app**.
3. **Description**: أي شيء. **Execute as**: `Me`. **Who has access**: `Anyone`.
4. **Deploy** ← انسخ الرابط المنتهي بـ **`/exec`**.

## 5) في الموقع

لوحة الإدارة (الرمز **1948**) ← **السحابة والبيانات**:
- «Apps Script endpoint (/exec)» ← الصق الرابط.
- «Google Drive folder ID» ← مضبوط مسبقاً (`1KSVvmp8…`) — لا تغيّره.
- اضغط **Save** ثم **Test connection** (يجب أن تظهر ✓).
- أدخل رمز الإدارة في الحقل أعلى اللوحة: `0i0iqWOppkHB6ARNyP7Jr2FdkLqfgUdM5rzwnBSP`
- اضغط **Save & authorise** ← سيفتح مجلد Drive في متصفحك؛ وافق على الحساب.

---

## إذا ظهر خطأ — ماذا يعني

| الرسالة | المعنى | الحل |
|---|---|---|
| `SPREADSHEET_ID is not set and no container spreadsheet exists` | فتحت السكربت من خارج الجدول | أعد الخطوة 1 |
| `You do not have permission to call DriveApp` | لم توافق على الصلاحيات | Run مرة أخرى واقبل |
| `Server is not configured: ADMIN_PIN … missing` | `setupAll` لم يُشغَّل | شغّل `setupAll` |
| `unknown action` على الموقع | الرابط ليس `/exec` أو النشر قديم | أعد النشر: Deploy → Manage deployments → Edit → New version |
| `Administrator authorisation failed` | رمز الإدارة في اللوحة خطأ | الصق `ADMIN_PIN` أعلاه |

انسخ لي نص أي خطأ حرفياً وسأحدد السبب بدقة.

---

## الصلاحيات — الحالة الصحيحة (تحقّقتُ منها الآن)

| المجلد | من يرى | من يكتب |
|---|---|---|
| `Adrien Gagnon Yemen` (الجذر) | خاص — لا أحد غيرك | المالك فقط |
| `products` | خاص (يرث) | المالك فقط |
| `products/images` | أي شخص لديه الرابط (قراءة) | **أي شخص لديه الرابط** — مطلوب كي يستطيع الموقع رفع الصور دون جلسة Google |
| `products/pdfs` | أي شخص لديه الرابط (قراءة) | **أي شخص لديه الرابط** |
| `Adrien Gagnon Yemen — Catalogue Data` | خاص | المالك فقط |

تم إصلاح خلل واقعي: الجذر كان قابلاً للكتابة العامة **وكانت الصلاحية ترث لكل ما تحته**،
فصار بإمكان أي شخص لديه رابط المجلد أن يكتب داخل المجلد بأكمله. الآن الصلاحية العامة
محصورة في مجلدَي الرفع فقط، ومُختبَرة برفع ملف ثم حذفه فعلياً.
