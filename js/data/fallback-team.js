/* =========================================================================
   TIER 1 — DEFAULT TEAM DIRECTORY
   -------------------------------------------------------------------------
   Stable repId values are the anchor for printed QR codes. A QR code encodes
   ?rep=REP-ADEN-01 — never a phone number — so a number can be changed
   centrally without invalidating any printed material.

   Phone numbers below are EMPTY on purpose. Placeholder digits would send
   physicians to an unrelated WhatsApp account. Fill them in through
   Management Portal → Cloud & Team Settings (or Google Sheets).
   ========================================================================= */

export const FALLBACK_TEAM = [
  {
    repId: 'REP-ADEN-01',
    repName: 'Adrien Gagnon — Aden (Mansoura)',
    repNameAr: 'أدريان غانيون — عدن (المنصورة)',
    repTitle: 'Medical Representative',
    repTitleAr: 'مندوب طبي',
    whatsapp: '',
    email: '',
    district: 'aden',
    specialty: 'all',
    supervisorId: 'SUP-01',
    active: true,
  },
  {
    repId: 'REP-ADEN-02',
    repName: 'Adrien Gagnon — Aden (Crater)',
    repNameAr: 'أدريان غانيون — عدن (كريتر)',
    repTitle: 'Medical Representative',
    repTitleAr: 'مندوب طبي',
    whatsapp: '',
    email: '',
    district: 'crater',
    specialty: 'ortho',
    supervisorId: 'SUP-01',
    active: true,
  },
  {
    repId: 'REP-LHJ-01',
    repName: 'Adrien Gagnon — Lahij',
    repNameAr: 'أدريان غانيون — لحج',
    repTitle: 'Medical Representative',
    repTitleAr: 'مندوب طبي',
    whatsapp: '',
    email: '',
    district: 'lahij',
    specialty: 'all',
    supervisorId: 'SUP-01',
    active: true,
  },
  {
    repId: 'SUP-01',
    repName: 'Scientific Supervisor — Aden',
    repNameAr: 'المشرف العلمي — عدن',
    repTitle: 'Scientific Supervisor',
    repTitleAr: 'مشرف علمي',
    whatsapp: '',
    email: '',
    district: 'aden',
    specialty: 'all',
    supervisorId: '',
    active: true,
    isSupervisor: true,
  },
];

export const DISTRICTS = [
  { id: 'aden', en: 'Aden', ar: 'عدن' },
  { id: 'crater', en: 'Crater', ar: 'كريتر' },
  { id: 'mansoura', en: 'Mansoura', ar: 'المنصورة' },
  { id: 'lahij', en: 'Lahij', ar: 'لحج' },
  { id: 'taiz', en: 'Taiz', ar: 'تعز' },
];

export const SPECIALTIES = [
  { id: 'all', en: 'All Specialties', ar: 'جميع التخصصات' },
  { id: 'ortho', en: 'Orthopedics', ar: 'العظام' },
  { id: 'internal', en: 'Internal Medicine', ar: 'الباطنة' },
  { id: 'pharmacy', en: 'Pharmacy', ar: 'الصيدلة' },
  { id: 'gp', en: 'General Practice', ar: 'الطب العام' },
];

export const TEAM_COLUMNS = [
  'repId', 'repName', 'repTitle', 'whatsapp', 'email', 'district', 'specialty',
  'supervisorId', 'active',
];

export const ANALYTICS_COLUMNS = [
  'eventId', 'eventType', 'productId', 'productName', 'repId', 'district',
  'specialty', 'sessionId', 'deviceType', 'timestamp', 'metadata',
];
