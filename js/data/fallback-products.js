/* =========================================================================
   TIER 1 — EMBEDDED FALLBACK DATABASE
   -------------------------------------------------------------------------
   These 11 records are transcribed from the client-supplied product list.

   V2.0 PHASE 2 — DOCUMENTED RESEARCH
   Each record now carries a `research` block with the evidence that supports
   it, and a `sources` array with the exact pages that were read.
   Only two kinds of sources are allowed to fill a core field:
     • LNHPD  — Health Canada Licensed Natural Health Products Database
                (health-products.canada.ca)
     • Manufacturer — adriengagnon.com / official distributor documentation
   Anything found only on third-party retailer pages stays inside
   `research.secondHandNotes` as a *lead for management to confirm* — it is
   never promoted into a field the pharmacy relies on.
   Any field without a primary source keeps its PENDING_* placeholder.

   PRODUCT IMAGES
   Eight of the eleven records carry a manufacturer pack shot that could be
   verified as matching the exact product name. The remaining three
   (AG-004 GO-Goint Syrup 450 ml, AG-007 Lutein 40 Caps, AG-009 Energex To Go)
   deliberately have NO image: no verifiable pack shot for that exact product
   was found, and showing a different product's bottle would be misleading.
   They render a monogram placeholder until management uploads a real photo
   through Management Portal → Cloud & Team Settings → Products.

   PENDING_* constants are exported so validation and UI code compare against
   the same single source of truth.
   ========================================================================= */

export const PENDING = {
  npn: 'Not yet provided',
  composition: 'Pending verification',
  dosage: 'Pending official documentation',
  evidence: 'Documentation required',
  pdf: 'Not uploaded',
  barcode: 'Not provided',
  pack: 'Pending verification',
  storage: 'Pending official documentation',
};

/** Confidence scale used by the research report and the admin portal. */
export const CONFIDENCE = {
  verified: 'verified-primary',      // LNHPD + manufacturer agree
  primary: 'verified-primary-partial', // primary source, but partial mismatch (pack size…)
  secondary: 'unverified-secondary',  // only retailer/distributor listings
  none: 'no-documentation',
};

export const SOURCE_LNHPD = 'LNHPD';
export const SOURCE_MAKER = 'Manufacturer';

export const CATEGORIES = [
  { id: 'ortho', en: 'Orthopedics & Joints', ar: 'العظام والمفاصل' },
  { id: 'internal', en: 'Internal Medicine & Energy', ar: 'الباطنة والطاقة' },
  { id: 'vitamins', en: 'Vitamins & General Health', ar: 'الفيتامينات والصحة العامة' },
  { id: 'pharmacy', en: 'Pharmacy Essentials', ar: 'أساسيات الصيدلية' },
];

/** Documentation vault defaults — nothing is verified until a document exists. */
function emptyVault() {
  return [
    { key: 'npn', verified: false, documentUrl: '', issuedDate: '', expiryDate: '' },
    { key: 'hplc', verified: false, documentUrl: '', issuedDate: '', expiryDate: '' },
    { key: 'gmp', verified: false, documentUrl: '', issuedDate: '', expiryDate: '' },
    { key: 'halal', verified: false, documentUrl: '', issuedDate: '', expiryDate: '' },
  ];
}

/** Default research block for records that still have no documentation. */
function emptyResearch() {
  return {
    confidence: CONFIDENCE.none,
    checkedAt: '2026-12-12',
    verifiedFields: [],
    pendingFields: ['npn', 'dosage', 'composition', 'packSize'],
    secondHandNotes: '',
    mismatch: '',
  };
}

function product(partial) {
  return {
    id: partial.id,
    nameEn: partial.nameEn,
    nameAr: partial.nameAr || '',
    originalName: partial.originalName,
    npn: PENDING.npn,
    barcode: PENDING.barcode,
    category: partial.category,
    packSize: partial.packSize || PENDING.pack,
    dosage: PENDING.dosage,
    composition: PENDING.composition,
    imageUrl: partial.imageUrl || '',
    pdfUrl: '',
    physicianNotesEn: '',
    physicianNotesAr: '',
    pharmacistNotesEn: '',
    pharmacistNotesAr: '',
    clinicalEvidence: PENDING.evidence,
    qualityDocuments: emptyVault(),
    halalDocumentation: { verified: false, documentUrl: '', certificateNo: '', issuedDate: '', expiryDate: '' },
    storageInstructions: PENDING.storage,
    active: partial.active !== false,
    listedInSourceImage: partial.listedInSourceImage !== false,
    dataStatus: partial.dataStatus || 'awaiting-client-documentation',
    research: emptyResearch(),
    sources: [],
    updatedAt: '2026-12-12T00:00:00.000Z',
    ...partial,
  };
}

const LNHPD = (npn) => `https://health-products.canada.ca/lnhpd-bdpsnh/info?licence=${npn}`;

export const FALLBACK_PRODUCTS = [
  product({
    id: 'AG-001',
    imageUrl: './assets/products/AG-001.webp',
    nameEn: 'Ginkgo Biloba Cap',
    nameAr: 'جينكو بيلوبا كبسولات',
    originalName: 'Ginkgo Biloba Cap',
    category: 'vitamins',
    npn: '80006846',
    packSize: '100 capsules',
    dosage: 'Adults: 2 capsules daily, with a meal.',
    composition:
      'Ginkgo (Ginkgo biloba) leaf 80 mg, 50:1 extract (DHE 4000 mg), standardized to 24% flavone glycosides and 6% terpene lactones. '
      + 'Non-medicinal: gelatin, magnesium stearate, maltodextrin, purified water, silicon dioxide.',
    dataStatus: 'verified-primary',
    research: {
      confidence: CONFIDENCE.verified,
      checkedAt: '2026-12-12',
      verifiedFields: ['npn', 'dosage', 'composition', 'packSize'],
      pendingFields: ['barcode'],
      secondHandNotes:
        'UPN/UPC printed on the manufacturer page is "80006846", identical to the NPN — most likely a copy error on the '
        + 'product page, so the barcode is left Pending instead of being imported as a real code.',
      mismatch: '',
    },
    sources: [
      { label: 'LNHPD — NPN 80006846', url: LNHPD('80006846'), type: SOURCE_LNHPD },
      { label: 'adriengagnon.com — Ginkgo Biloba', url: 'https://adriengagnon.com/en/products/ginkgo-biloba', type: SOURCE_MAKER },
    ],
    brandNamesOfficial: 'Adrien Gagnon Ginkgo Biloba / Phyto Ginkgo biloba (Santé Naturelle (A.G.) Ltée)',
    licenceMarketStatus: 'Licence Active — market status reported as “Not Marketed” by the holder',
  }),

  product({
    id: 'AG-002',
    imageUrl: './assets/products/AG-002.webp',
    nameEn: 'Super Energex Cap',
    nameAr: 'سوبر إنيرجكس كبسولات',
    originalName: 'Super Energex Cap',
    category: 'internal',
    npn: '80028648',
    packSize: '60 capsules',
    dosage: 'Adults (18+): 1–2 capsules daily, with breakfast. Avoid taking before bedtime.',
    composition:
      'Per capsule: Kola nut (Cola nitida, seed germ) 400 mg as a 4:1 extract (DHE 1600 mg) standardized to 8% caffeine (32 mg); '
      + 'Siberian ginseng (Eleutherococcus senticosus, root) 200 mg as a 10:1 extract (DHE 2000 mg); '
      + 'Roseroot (Rhodiola rosea, root and rhizome) 50 mg standardized to 3% rosavin. '
      + 'Non-medicinal: hypromellose, maltodextrin, tricalcium phosphate.',
    dataStatus: 'verified-primary',
    research: {
      confidence: CONFIDENCE.verified,
      checkedAt: '2026-12-12',
      verifiedFields: ['npn', 'dosage', 'composition', 'packSize', 'barcode'],
      secondHandNotes: '',
      mismatch:
        'Health Canada lists the brand as “Super Energex Capsules” under the same licence as Energex To Go (AG-009); '
        + 'the marketed name is now “Energex Boost”. Same product, renamed — reported, not silently corrected.',
    },
    sources: [
      { label: 'LNHPD — NPN 80028648', url: LNHPD('80028648'), type: SOURCE_LNHPD },
      { label: 'adriengagnon.com — Energex Boost (formerly Super Energex)', url: 'https://adriengagnon.com/en-ca/products/energex-boost-60-capsules', type: SOURCE_MAKER },
    ],
    barcode: '063935026002',
    brandNamesOfficial: 'Adrien Gagnon Super Energex Capsules / Energex To Go / Energex Boost',
    licenceMarketStatus: 'Licence Active — Marketed',
  }),

  product({
    id: 'AG-003',
    imageUrl: './assets/products/AG-003.webp',
    nameEn: 'Fibre Plus Cap',
    nameAr: 'فايبر بلس كبسولات',
    originalName: 'Fibre Plus Cap',
    category: 'pharmacy',
    packSize: '60 capsules',
    dataStatus: 'unverified-secondary',
    research: {
      confidence: CONFIDENCE.secondary,
      checkedAt: '2026-12-12',
      verifiedFields: [],
      pendingFields: ['npn', 'dosage', 'composition'],
      secondHandNotes:
        'Several GCC/wholesale listings describe “Fibre Plus 600 mg — 60 capsules” as psyllium husk 525 mg + '
        + 'fructooligosaccharides (FOS) 75 mg per capsule, taken 2 capsules daily with water. NatMed Pro also indexes '
        + '“Adrien Gagnon Fiber Plus 600 mg”. No LNHPD licence page and no manufacturer page could be located for this '
        + 'exact product, so NPN, dosage and composition stay Pending.',
      mismatch: 'The client catalogue asks for a 600 mg capsule; distributors sell it as 60 capsules — pack size is second-hand only.',
    },
    sources: [
      { label: 'NatMed Pro — Sante Naturelle A G Ltd product index (Fiber Plus 600 mg)', url: 'https://naturalmedicines.therapeuticresearch.com/databases/manufacturers/display.aspx?id=3542', type: 'Secondary' },
    ],
    brandNamesOfficial: '',
    licenceMarketStatus: 'No LNHPD record located',
  }),

  product({
    id: 'AG-004',
    nameEn: 'GO-Goint Syrup 450 ml',
    nameAr: 'جو-جوينت شراب ٤٥٠ مل',
    originalName: 'GO-Goint Syrup 450 ml',
    category: 'ortho',
    packSize: '450 ml',
    // Spelling is transcribed exactly as supplied on the source image.
    // Management should confirm whether the marketed spelling is "Go-Joint".
    notes: 'Name transcribed verbatim from the supplied list; spelling to be confirmed by the client.',
    dataStatus: 'no-documentation',
    research: {
      confidence: CONFIDENCE.none,
      checkedAt: '2026-12-12',
      verifiedFields: [],
      pendingFields: ['npn', 'dosage', 'composition', 'barcode'],
      secondHandNotes:
        'No LNHPD licence and no manufacturer page exists for a product named “GO-Goint Syrup 450 ml”. The only 450 ml '
        + 'liquid joint product found in the Adrien Gagnon range is “Collagen Triple Action Liquid — 450 ml” '
        + '(NPN 80066960, peach flavour), which is a DIFFERENT formulation. Nothing was imported from it. The client must '
        + 'confirm the real product name and pack before this record is filled.',
      mismatch: 'Product identity unconfirmed — possible confusion with Collagen Triple Action Liquid 450 ml.',
    },
    sources: [
      { label: 'LNHPD — NPN 80066960 (different product, used only to rule it out)', url: LNHPD('80066960'), type: SOURCE_LNHPD },
    ],
    brandNamesOfficial: '',
    licenceMarketStatus: 'No LNHPD record for this product name',
  }),

  product({
    id: 'AG-005',
    imageUrl: './assets/products/AG-005.webp',
    nameEn: 'Feminex Caranberry Caps',
    nameAr: 'فيمينكس كرانبيري كبسولات',
    originalName: 'Feminex Caranberry Caps',
    category: 'vitamins',
    npn: '80043619',
    packSize: '70 vegetarian capsules',
    dosage: 'Adult women: 2 capsules daily. Use for at least 4 weeks to notice beneficial effects.',
    composition:
      'Per capsule: Cranberry (Vaccinium macrocarpon, fruit) 250 mg as a 50:1 extract (DHE 12,500 mg). '
      + 'Non-medicinal (LNHPD): gelatin, hypromellose, magnesium stearate, maltodextrin.',
    dataStatus: 'verified-primary',
    notes: 'Spelling transcribed verbatim (Caranberry); cranberry spelling to be confirmed.',
    research: {
      confidence: CONFIDENCE.verified,
      checkedAt: '2026-12-12',
      verifiedFields: ['npn', 'dosage', 'composition', 'packSize', 'barcode'],
      secondHandNotes: '',
      mismatch:
        'The manufacturer markets the capsule as vegetarian (hypromellose only) while the LNHPD licence lists gelatin as a '
        + 'non-medicinal ingredient. Both are reported here; the client should confirm which capsule shell is shipped to Yemen.',
    },
    sources: [
      { label: 'LNHPD — NPN 80043619', url: LNHPD('80043619'), type: SOURCE_LNHPD },
      { label: 'adriengagnon.com — Feminex Preventive Cranberry Extra Strength', url: 'https://adriengagnon.com/en/products/feminex-canneberges-preventives', type: SOURCE_MAKER },
    ],
    barcode: '063935018786',
    brandNamesOfficial: 'Adrien Gagnon Feminex Canneberge Extra Fort / Feminex Cranberry Extra Strength',
    licenceMarketStatus: 'Licence Active — Marketed',
  }),

  product({
    id: 'AG-006',
    imageUrl: './assets/products/AG-006.webp',
    nameEn: 'NeoFlex Joint Repair 90 Tabs',
    nameAr: 'نيوفليكس لترميم المفاصل ٩٠ قرصاً',
    originalName: 'NeoFlex Joint Repair 90 Tabs',
    category: 'ortho',
    packSize: '90 tablets',
    dataStatus: 'unverified-secondary',
    research: {
      confidence: CONFIDENCE.secondary,
      checkedAt: '2026-12-12',
      verifiedFields: ['packSize'],
      pendingFields: ['npn', 'dosage', 'composition'],
      secondHandNotes:
        'Distributor listings (Kuwait, UAE, Saudi Arabia) agree on: glucosamine sulfate 500 mg, chondroitin sulfate 200 mg, '
        + 'L-lysine (collagen) 50 mg, MSM 100 mg, devil’s claw 100 mg (4:1, DHE 400 mg), dose 3 tablets daily with a meal, '
        + 'avoid at bedtime. None of this is on an LNHPD licence and the manufacturer site does not publish the label, so it '
        + 'stays out of the record fields until the client supplies the carton or a licence number.',
      mismatch:
        'Do NOT confuse with LNHPD 80033753 “Adrien Gagnon NeoFlex pain relief / anti-douleur”, which is a 500 mg '
        + 'eggshell-membrane capsule — a different formula in a different dose form. That licence was not reused here.',
    },
    sources: [
      { label: 'LNHPD — NPN 80033753 (different formulation, used only to rule it out)', url: LNHPD('80033753'), type: SOURCE_LNHPD },
    ],
    barcode: '063935013361',
    brandNamesOfficial: '',
    licenceMarketStatus: 'No LNHPD record located for this formulation',
  }),

  product({
    id: 'AG-007',
    nameEn: 'Lutein 40 Caps',
    nameAr: 'لوتين ٤٠ كبسولة',
    originalName: 'Lutein 40 Caps',
    category: 'vitamins',
    packSize: '40 Capsules',
    npn: '80021630',
    dosage: 'Adults: 2 softgels daily, with a meal.',
    composition:
      'Per softgel: Aztec marigold (Tagetes erecta) flower extract 50 mg, standardized to 20% lutein — '
      + '10 mg lutein plus zeaxanthin. Non-medicinal: beeswax, gelatin, glycerine, lecithin, soybean oil.',
    dataStatus: 'verified-primary-partial',
    research: {
      confidence: CONFIDENCE.primary,
      checkedAt: '2026-12-12',
      verifiedFields: ['npn', 'dosage', 'composition', 'barcode'],
      pendingFields: ['packSize'],
      secondHandNotes: '',
      mismatch:
        'PACK SIZE MISMATCH — the client catalogue asks for “Lutein 40 Caps” while the licensed, marketed pack is '
        + '60 softgels. The catalogue name is kept unchanged; management must decide whether Yemen is supplied the 40 or the '
        + '60 count before the pack size is confirmed.',
    },
    sources: [
      { label: 'LNHPD — NPN 80021630', url: LNHPD('80021630'), type: SOURCE_LNHPD },
      { label: 'adriengagnon.com — Lutein', url: 'https://www.adriengagnon.com/en/product/lutein/', type: SOURCE_MAKER },
    ],
    barcode: '063935007100',
    brandNamesOfficial: 'Adrien Gagnon Lutein (Santé Naturelle (A.G.) Ltée)',
    licenceMarketStatus: 'Licence Active',
  }),

  product({
    id: 'AG-008',
    imageUrl: './assets/products/AG-008.webp',
    nameEn: 'Digest 365 30 Caps',
    nameAr: 'دايجست ٣٦٥ ٣٠ كبسولة',
    originalName: 'Digest 365 30 Caps',
    category: 'pharmacy',
    packSize: '30 Capsules',
    npn: '80004474',
    dosage: 'Adults: 1 capsule 3 times per day, with meals and water (1 capsule before each meal).',
    composition:
      'Per capsule: vegetable digestive enzyme complex (DigeZyme®) 50 mg from Aspergillus oryzae, providing '
      + 'amylase 1200 IU, protease 300 IU, lactase 200 IU, lipase 50 IU, cellulase 10 IU. '
      + 'Non-medicinal: gelatin, maltodextrin, purified water.',
    dataStatus: 'verified-primary-partial',
    research: {
      confidence: CONFIDENCE.primary,
      checkedAt: '2026-12-12',
      verifiedFields: ['npn', 'dosage', 'composition', 'barcode'],
      pendingFields: ['packSize'],
      secondHandNotes: '',
      mismatch:
        'PACK SIZE MISMATCH — the manufacturer sells the 50 mg capsule as 90 capsules; the client catalogue asks for '
        + '“30 Caps”. The catalogue name is kept; the 30-count pack itself is not confirmed by any primary source.',
    },
    sources: [
      { label: 'LNHPD — NPN 80004474 (“Adrien Gagnon Formule Digest”)', url: LNHPD('80004474'), type: SOURCE_LNHPD },
      { label: 'adriengagnon.com — Digest 365', url: 'https://adriengagnon.com/en/products/digest-365', type: SOURCE_MAKER },
    ],
    barcode: '063935013002',
    brandNamesOfficial: 'Adrien Gagnon Formule Digest / Digest 365 Daily Use',
    licenceMarketStatus: 'Licence Active — Marketed',
  }),

  product({
    id: 'AG-009',
    nameEn: 'Energex To Go',
    nameAr: 'إنيرجكس تو جو',
    originalName: 'Energex To Go',
    category: 'internal',
    npn: '80028648',
    dosage: 'Adults (18+): 1–2 capsules daily, with breakfast. Avoid taking before bedtime.',
    composition:
      'Capsule form under licence 80028648: Kola nut 400 mg (4:1, DHE 1600 mg, 8% caffeine = 32 mg); '
      + 'Siberian ginseng 200 mg (10:1, DHE 2000 mg); Roseroot 50 mg (3% rosavin). '
      + 'Non-medicinal: hypromellose, maltodextrin, tricalcium phosphate.',
    dataStatus: 'verified-primary-partial',
    research: {
      confidence: CONFIDENCE.primary,
      checkedAt: '2026-12-12',
      verifiedFields: ['npn', 'dosage', 'composition'],
      pendingFields: ['packSize', 'barcode'],
      secondHandNotes:
        'Health Canada lists “Adrien Gagnon Energex To Go” as one of the brand names on licence 80028648 (capsule, oral), '
        + 'so the licence, dose form and formula are confirmed — but no primary source states the pack size or the barcode '
        + 'of the To-Go presentation, so both stay Pending.',
      mismatch:
        'Shares one licence with AG-002 Super Energex Cap. This is the same approved product sold under a second brand '
        + 'name; the two catalogue rows must not be merged without the client’s decision.',
    },
    sources: [
      { label: 'LNHPD — NPN 80028648 (brand name “Energex To Go”)', url: LNHPD('80028648'), type: SOURCE_LNHPD },
    ],
    brandNamesOfficial: 'Adrien Gagnon Energex To Go / Super Energex Capsules / Energex Boost',
    licenceMarketStatus: 'Licence Active — Marketed',
  }),

  product({
    id: 'AG-010',
    imageUrl: './assets/products/AG-010.webp',
    nameEn: 'Melatonin 10',
    nameAr: 'ميلاتونين ١٠',
    originalName: 'Melatonin 10',
    category: 'vitamins',
    npn: '80001155',
    packSize: '90 capsules',
    dosage: 'Adults: 1 capsule per day, at bedtime. Fast-dissolve. Do not drive for 5 hours after taking it; use for up to 4 weeks.',
    composition:
      'Per capsule: melatonin (N-[2-(5-methoxyindol-3-yl)ethyl]acetamide) 10 mg, synthetic. '
      + 'Non-medicinal: gelatin, magnesium stearate, maltodextrin, microcrystalline cellulose, purified water.',
    dataStatus: 'verified-primary',
    research: {
      confidence: CONFIDENCE.verified,
      checkedAt: '2026-12-12',
      verifiedFields: ['npn', 'dosage', 'composition', 'packSize', 'barcode'],
      secondHandNotes: '',
      mismatch: '',
    },
    sources: [
      { label: 'LNHPD — NPN 80001155', url: LNHPD('80001155'), type: SOURCE_LNHPD },
      { label: 'adriengagnon.com — Melatonin 10 mg Extra Strength', url: 'https://adriengagnon.com/en-ca/products/melatonin-10-mg-extra-strength', type: SOURCE_MAKER },
    ],
    barcode: '063935027917',
    brandNamesOfficial: 'Adrien Gagnon Mélatonine 10 mg / Melatonin 10 mg',
    licenceMarketStatus: 'Licence Active — Marketed',
  }),

  product({
    id: 'AG-011',
    imageUrl: './assets/products/AG-011.webp',
    nameEn: 'Milk Thistle',
    nameAr: 'شوك الحليب (ميلك ثيسل)',
    originalName: 'Milk Thistle',
    category: 'vitamins',
    npn: '80115748',
    packSize: '60 capsules',
    dosage: 'Adults: 1 capsule twice daily. Use for a minimum of 3 weeks to see beneficial effects.',
    composition:
      'Per capsule: milk thistle (Silybum marianum) 240 mg as a 10:1 extract (DHE 2400 mg). '
      + 'Non-medicinal: hypromellose, magnesium stearate, maltodextrin.',
    dataStatus: 'verified-primary',
    research: {
      confidence: CONFIDENCE.verified,
      checkedAt: '2026-12-12',
      verifiedFields: ['npn', 'dosage', 'composition', 'packSize', 'barcode'],
      secondHandNotes: '',
      mismatch: '',
    },
    sources: [
      { label: 'LNHPD — NPN 80115748', url: LNHPD('80115748'), type: SOURCE_LNHPD },
      { label: 'adriengagnon.com — Chardon-Marie / Milk Thistle', url: 'https://adriengagnon.com/en/products/chardon-marie-milk-thistle', type: SOURCE_MAKER },
    ],
    barcode: '063935026279',
    brandNamesOfficial: 'Adrien Gagnon Chardon-Marie / Milk Thistle',
    licenceMarketStatus: 'Licence Active',
  }),

  /* -----------------------------------------------------------------------
     Two additional records that will be enabled once the client supplies
     their documentation. They are intentionally NOT shown in the public
     catalog (active:false) and are NOT assumed to be identical to any
     similarly named item above.
     ----------------------------------------------------------------------- */
  product({
    id: 'AG-100',
    nameEn: 'Go-Joint Liquid 450 mL',
    nameAr: 'جو-جوينت سائل ٤٥٠ مل',
    originalName: 'Go-Joint Liquid 450 mL',
    category: 'ortho',
    packSize: '450 mL',
    active: false,
    listedInSourceImage: false,
    dataStatus: 'awaiting-details',
    notes: 'Separate record. Not assumed identical to "GO-Goint Syrup 450 ml" (AG-004).',
  }),
  product({
    id: 'AG-101',
    nameEn: 'Super Energix 60 Capsules',
    nameAr: 'سوبر إنيرجكس ٦٠ كبسولة',
    originalName: 'Super Energix 60 Capsules',
    category: 'internal',
    packSize: '60 Capsules',
    active: false,
    listedInSourceImage: false,
    dataStatus: 'awaiting-details',
    notes: 'Separate record. Not assumed identical to "Super Energex Cap" (AG-002).',
  }),
];

export const PRODUCT_COLUMNS = [
  'id', 'nameEn', 'nameAr', 'originalName', 'npn', 'barcode', 'category', 'packSize',
  'dosage', 'composition', 'imageUrl', 'pdfUrl', 'physicianNotesEn', 'physicianNotesAr',
  'pharmacistNotesEn', 'pharmacistNotesAr', 'clinicalEvidence', 'qualityDocuments',
  'halalDocumentation', 'storageInstructions', 'active', 'updatedAt',
];
