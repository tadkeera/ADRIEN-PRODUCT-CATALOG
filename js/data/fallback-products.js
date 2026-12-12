/* =========================================================================
   TIER 1 — EMBEDDED FALLBACK DATABASE
   -------------------------------------------------------------------------
   These 11 records are transcribed exactly from the client-supplied product
   list image. Nothing has been invented: every field that was not present in
   the source is marked with a PENDING_* placeholder so that the management
   portal can complete it later with real documentation.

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
    updatedAt: '2026-12-12T00:00:00.000Z',
    ...partial,
  };
}

export const FALLBACK_PRODUCTS = [
  product({
    id: 'AG-001',
    imageUrl: './assets/products/AG-001.webp',
    nameEn: 'Ginkgo Biloba Cap',
    nameAr: 'جينكو بيلوبا كبسولات',
    originalName: 'Ginkgo Biloba Cap',
    category: 'vitamins',
  }),
  product({
    id: 'AG-002',
    imageUrl: './assets/products/AG-002.webp',
    nameEn: 'Super Energex Cap',
    nameAr: 'سوبر إنيرجكس كبسولات',
    originalName: 'Super Energex Cap',
    category: 'internal',
  }),
  product({
    id: 'AG-003',
    imageUrl: './assets/products/AG-003.webp',
    nameEn: 'Fibre Plus Cap',
    nameAr: 'فايبر بلس كبسولات',
    originalName: 'Fibre Plus Cap',
    category: 'pharmacy',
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
  }),
  product({
    id: 'AG-005',
    imageUrl: './assets/products/AG-005.webp',
    nameEn: 'Feminex Caranberry Caps',
    nameAr: 'فيمينكس كرانبيري كبسولات',
    originalName: 'Feminex Caranberry Caps',
    category: 'vitamins',
    notes: 'Spelling transcribed verbatim (Caranberry); cranberry spelling to be confirmed.',
  }),
  product({
    id: 'AG-006',
    imageUrl: './assets/products/AG-006.webp',
    nameEn: 'NeoFlex Joint Repair 90 Tabs',
    nameAr: 'نيوفليكس لترميم المفاصل ٩٠ قرصاً',
    originalName: 'NeoFlex Joint Repair 90 Tabs',
    category: 'ortho',
    packSize: '90 Tablets',
  }),
  product({
    id: 'AG-007',
    nameEn: 'Lutein 40 Caps',
    nameAr: 'لوتين ٤٠ كبسولة',
    originalName: 'Lutein 40 Caps',
    category: 'vitamins',
    packSize: '40 Capsules',
  }),
  product({
    id: 'AG-008',
    imageUrl: './assets/products/AG-008.webp',
    nameEn: 'Digest 365 30 Caps',
    nameAr: 'دايجست ٣٦٥ ٣٠ كبسولة',
    originalName: 'Digest 365 30 Caps',
    category: 'pharmacy',
    packSize: '30 Capsules',
  }),
  product({
    id: 'AG-009',
    nameEn: 'Energex To Go',
    nameAr: 'إنيرجكس تو جو',
    originalName: 'Energex To Go',
    category: 'internal',
  }),
  product({
    id: 'AG-010',
    imageUrl: './assets/products/AG-010.webp',
    nameEn: 'Melatonin 10',
    nameAr: 'ميلاتونين ١٠',
    originalName: 'Melatonin 10',
    category: 'vitamins',
  }),
  product({
    id: 'AG-011',
    imageUrl: './assets/products/AG-011.webp',
    nameEn: 'Milk Thistle',
    nameAr: 'شوك الحليب (ميلك ثيسل)',
    originalName: 'Milk Thistle',
    category: 'vitamins',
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
