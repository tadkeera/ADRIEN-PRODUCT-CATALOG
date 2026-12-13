/* =========================================================================
   Hotspot copy. Every clinical/regulatory statement below is either an
   anatomical/physiological fact (general education, no product claim) or is
   copied from the product record in js/data/fallback-products.js.

   RULES (do not break):
   · Never invent an ingredient, dose, NPN, certification or efficacy claim.
   · Anything the owner has not supplied stays "Pending verification" /
     "Documentation required".
   · Label wording comes from the supplied label images only.
   ========================================================================= */

export const HOTSPOT_CONTENT = {
  'knee-joint': {
    cartilage: {
      titleEn: 'Articular cartilage',
      titleAr: 'الغضروف المفصلي',
      bodyEn:
        'Smooth hyaline cartilage covering the femoral condyles and the tibial plateau. It spreads load across the joint and lets the surfaces glide with very low friction. It is avascular, so it heals poorly after injury.',
      bodyAr:
        'غضروف زجاجي أملس يغطي لقم الفخذ وسطح الظنبوب. يوزّع الحمل على المفصل ويسمح بانزلاق الأسطح باحتكاك منخفض جداً. وهو بلا أوعية دموية، لذلك يكون شفاؤه ضعيفاً بعد الإصابة.',
      status: 'anatomy',
      sourceEn: 'Standard musculoskeletal anatomy',
      sourceAr: 'تشريح الجهاز العضلي الهيكلي المعياري',
    },
    collagen: {
      titleEn: 'Collagen framework',
      titleAr: 'شبكة الكولاجين',
      bodyEn:
        'Type II collagen is the dominant structural protein of hyaline cartilage, arranged in arcades that resist tensile and shear forces. Nutritional supplements that contain collagen are regulated as natural health products, not as treatments for cartilage disease.',
      bodyAr:
        'الكولاجين من النوع الثاني هو البروتين البنيوي الأساسي في الغضروف الزجاجي، ويترتب في أقواس تقاوم قوى الشد والقص. المكمّلات الغذائية المحتوية على الكولاجين تُنظَّم كمنتجات صحية طبيعية، وليست علاجاً لأمراض الغضروف.',
      status: 'anatomy',
      sourceEn: 'Standard histology of hyaline cartilage',
      sourceAr: 'علم الأنسجة المعياري للغضروف الزجاجي',
    },
    menisci: {
      titleEn: 'Menisci',
      titleAr: 'الغضاريف الهلالية',
      bodyEn:
        'Two fibrocartilage wedges (medial and lateral) that deepen the tibial surface, absorb shock and improve congruence between femur and tibia. The medial meniscus is the more commonly injured of the two.',
      bodyAr:
        'إسفينان من الغضروف الليفي (إنسي ووحشي) يعمّقان سطح الظنبوب، ويمتصّان الصدمات، ويحسّنان تطابق الفخذ مع الظنبوب. الهلال الإنسي هو الأكثر تعرضاً للإصابة بين الاثنين.',
      status: 'anatomy',
      sourceEn: 'Standard musculoskeletal anatomy',
      sourceAr: 'تشريح الجهاز العضلي الهيكلي المعياري',
    },
    delivery: {
      titleEn: 'Why liquid delivery matters',
      titleAr: 'لماذا يهمّ الشكل السائل',
      bodyEn:
        'A liquid dosage form needs no tablet disintegration step, so it can be measured in millilitres. This is a pharmaceutical formulation point only — it is not a claim that any specific product is absorbed faster or works better.',
      bodyAr:
        'الشكل السائل لا يحتاج إلى خطوة تفكّك القرص، لذلك يُقاس بالملّيلتر. هذه نقطة صيدلانية تتعلّق بالشكل الدوائي فقط — وليست ادعاءً بأن منتجاً معيناً يُهضم أسرع أو يعمل أفضل.',
      status: 'pending',
      sourceEn: 'General pharmaceutics — product-specific claim Pending verification',
      sourceAr: 'صيدلانيات عامة — الادعاء الخاص بالمنتج قيد التحقق',
    },
    docs: {
      titleEn: 'What we do not have yet',
      titleAr: 'ما لا نملكه بعد',
      bodyEn:
        'No Health Canada licence, NPN, composition or dosing document has been supplied for the 450 ml joint product shown in the second tab. Those fields stay Pending until the manufacturer documents arrive.',
      bodyAr:
        'لم يُزوَّدنا بأي رخصة من وزارة الصحة الكندية، ولا NPN، ولا وثيقة تركيب أو جرعة للمنتج المفصلي ٤٥٠ مل المعروض في التبويب الثاني. تبقى هذه الحقول قيد التحقق حتى تصل وثائق المصنّع.',
      status: 'docs',
      sourceEn: 'Product record AG-004 — no documentation supplied',
      sourceAr: 'سجل المنتج AG-004 — لا توجد وثائق مقدَّمة',
    },
  },

  'gojoint-bottle': {
    label: {
      titleEn: 'Label front (supplied image)',
      titleAr: 'واجهة الملصق (صورة مقدَّمة)',
      bodyEn:
        'The model texture is cropped from the photograph supplied by the owner. It reads “ADRIEN GAGNON / GO JOINTS / QUICK ABSORB” with a liquid-form indication and a 450 ml volume. Nothing was redrawn or added.',
      bodyAr:
        'نسيج النموذج مقصوص من الصورة التي زوّدنا بها المالك. يظهر عليها «ADRIEN GAGNON / GO JOINTS / QUICK ABSORB» مع إشارة إلى الشكل السائل وحجم ٤٥٠ مل. لم يُعَد رسم أي عنصر ولم يُضَف شيء.',
      status: 'label',
      sourceEn: 'Owner-supplied product photograph',
      sourceAr: 'صورة منتج مقدَّمة من المالك',
    },
    ingredients: {
      titleEn: 'Composition & NPN',
      titleAr: 'التركيب ورقم NPN',
      bodyEn:
        'Not visible on the supplied photograph, so it is not shown here. The formulation, NPN and dosing for “GO-Goint Syrup 450 ml” remain Documentation required. Ask the manufacturer for the licence sheet and the back-of-pack panel.',
      bodyAr:
        'غير ظاهر في الصورة المقدَّمة، لذلك لا يُعرض هنا. يبقى التركيب ورقم NPN والجرعة لمنتج «GO-Goint Syrup 450 ml» في خانة «مطلوب توثيق». اطلب من المصنّع ورقة الرخصة ولوحة ظهر العبوة.',
      status: 'pending',
      sourceEn: 'Product record AG-004 — fields unverified',
      sourceAr: 'سجل المنتج AG-004 — الحقول غير موثّقة',
    },
    docs: {
      titleEn: 'Identity caution',
      titleAr: 'تنبيه على هوية المنتج',
      bodyEn:
        'The name “GO-Goint Syrup 450 ml” came from the client list verbatim. The closest 450 ml liquid in the Adrien Gagnon range is Collagen Triple Action Liquid (NPN 80066960) — a different formulation. Confirm the real product name before publishing.',
      bodyAr:
        'الاسم «GO-Goint Syrup 450 ml» مأخوذ حرفياً من قائمة العميل. أقرب منتج سائل ٤٥٠ مل في تشكيلة أدريان غانيون هو Collagen Triple Action Liquid (NPN 80066960) — بتركيبة مختلفة. يجب تأكيد الاسم الحقيقي قبل النشر.',
      status: 'docs',
      sourceEn: 'Formulary record AG-004 — flagged, not resolved',
      sourceAr: 'سجل الدليل AG-004 — مُعلَّم ولم يُحلّ',
    },
  },

  'energex-bottle': {
    label: {
      titleEn: 'Label front (supplied image)',
      titleAr: 'واجهة الملصق (صورة مقدَّمة)',
      bodyEn:
        'Texture taken from the owner-supplied photograph of the 60-capsule bottle. Brand, product name and pack details are as printed on that label; no claim was added to it.',
      bodyAr:
        'النسيج مأخوذ من الصورة التي زوّدنا بها المالك لعبوة ٦٠ كبسولة. العلامة واسم المنتج وتفاصيل العبوة كما هي مطبوعة على الملصق؛ لم يُضَف إليها أي ادعاء.',
      status: 'label',
      sourceEn: 'Owner-supplied product photograph',
      sourceAr: 'صورة منتج مقدَّمة من المالك',
    },
    ingredients: {
      titleEn: 'Composition (Health Canada record)',
      titleAr: 'التركيب (سجل وزارة الصحة الكندية)',
      bodyEn:
        'Per capsule: kola nut (Cola nitida, seed germ) 400 mg as a 4:1 extract (DHE 1600 mg), standardised to 8% caffeine (32 mg). Adults 18+: 1–2 capsules daily with breakfast; avoid taking before bedtime.',
      bodyAr:
        'لكل كبسولة: جوز الكولا (Cola nitida، بذرة) ٤٠٠ ملغ كمستخلص ٤:١ (DHE ١٦٠٠ ملغ)، معيَّر على ٨٪ كافيين (٣٢ ملغ). للبالغين ١٨+: ١–٢ كبسولة يومياً مع الإفطار؛ يُفضَّل تجنّبها قبل النوم.',
      status: 'verified',
      sourceEn: 'Formulary record AG-002 · NPN 80028648',
      sourceAr: 'سجل الدليل AG-002 · NPN 80028648',
    },
    docs: {
      titleEn: 'Licence & naming',
      titleAr: 'الرخصة والتسمية',
      bodyEn:
        'Health Canada lists “Super Energex Capsules” under licence 80028648, shared with Energex To Go; the marketed name is now Energex Boost. Same product, renamed — reported here, not silently corrected.',
      bodyAr:
        'تُدرج وزارة الصحة الكندية «Super Energex Capsules» تحت الرخصة 80028648، وهي مشتركة مع Energex To Go؛ والاسم المسوَّق حالياً هو Energex Boost. المنتج نفسه باسم جديد — نُبلّغ عنه هنا ولا نصحّحه بصمت.',
      status: 'verified',
      sourceEn: 'LNHPD licence 80028648 · adriengagnon.com',
      sourceAr: 'رخصة LNHPD ‏80028648 · adriengagnon.com',
    },
  },
};

/* Hotspot ids in hotspots.json are "<model>-<local id>"; the content above is
   keyed by the local id so both bottles can reuse `label` / `ingredients`. */
export function localHotspotId(modelFile, id) {
  const prefixes = [modelFile];
  // hotspots are authored as "<tab>-<local id>" (knee-…) while the exported
  // GLB is "<model>" (knee-joint), so accept both spellings.
  if (modelFile === 'knee-joint') prefixes.push('knee');
  if (modelFile === 'gojoint-bottle') prefixes.push('gojoint', 'gojoint-bottle');
  if (modelFile === 'energex-bottle') prefixes.push('energex', 'energex-bottle');
  const match = prefixes.find((p) => id.startsWith(`${p}-`));
  return match ? id.slice(match.length + 1) : id;
}

/* Maps a hotspot id prefix to the product record id it belongs to. */
export const HOTSPOT_PRODUCT = {
  'gojoint-bottle': 'AG-004',
  'energex-bottle': 'AG-002',
};
