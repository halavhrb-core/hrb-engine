/**
 * HRB Integration Adapters Registry
 * All adapters are DISABLED by default.
 * Enable by setting the corresponding env vars.
 * No external calls are made unless explicitly enabled.
 */

export interface AdapterStatus {
  name: string;
  nameAr: string;
  category: string;
  enabled: boolean;
  configured: boolean;
  requiredEnvVars: string[];
  missingVars: string[];
  setupUrl: string;
  guideAr: string;
}

export function getAdapterStatuses(): AdapterStatus[] {
  return [
    // ── Government / Compliance ──
    checkAdapter('zatca',       'فاتورة - ZATCA',          'compliance',    ['ZATCA_API_URL', 'ZATCA_API_KEY', 'ZATCA_CERT_PATH'],                  'https://fatoora.zatca.gov.sa/',                                              'سجّل المنشأة في بوابة فاتورة → احصل على شهادة التوقيع'),
    checkAdapter('tga',         'هيئة النقل - TGA',        'compliance',    ['TGA_API_URL', 'TGA_API_KEY', 'TGA_OPERATOR_ID'],                      'https://www.tga.gov.sa/',                                                    'سجّل ترخيص النقل → ربط API الناقل'),
    checkAdapter('nafath',      'نفاذ - Nafath',            'compliance',    ['NAFATH_API_URL', 'NAFATH_API_KEY', 'NAFATH_SERVICE_ID'],               'https://www.nafath.gov.sa/',                                                 'سجّل الخدمة في بوابة نفاذ → احصل على Service ID'),
    checkAdapter('elm',         'علم - ELM',                  'compliance',    ['ELM_API_URL', 'ELM_API_KEY', 'ELM_APP_ID'],                           'https://www.elm.sa/',                                                        'اشترك في خدمات علم → احصل على App ID'),
    // ── Maps & Location ──
    checkAdapter('google_maps', 'خريطة Google Maps',       'maps',          ['VITE_GOOGLE_MAPS_KEY'],                                                'https://console.cloud.google.com/apis/library/maps-backend.googleapis.com',  'فعّل Maps JavaScript API → انسخ المفتاح في VITE_GOOGLE_MAPS_KEY'),
    checkAdapter('gps',         'تتبع GPS - Traccar',        'maps',          ['GPS_PROVIDER_URL', 'GPS_API_KEY'],                                     'https://www.traccar.org/',                                                   'ثبّت Traccar Server → أضف الأجهزة → انسخ رابط API'),
    // ── AI & Automation ──
    checkAdapter('openai',      'ذكاء اصطناعي - OpenAI',  'ai',            ['OPENAI_API_KEY'],                                                      'https://platform.openai.com/api-keys',                                       'أنشئ API Key في OpenAI Platform → انسخ في OPENAI_API_KEY'),
    checkAdapter('n8n',         'أتمتة - n8n',               'automation',    ['N8N_WEBHOOK_URL', 'N8N_API_KEY'],                                     'https://n8n.io/cloud/',                                                      'أنشئ Workflow في n8n → انسخ Webhook URL'),
    // ── Communication ──
    checkAdapter('smtp',        'البريد - SMTP',             'communication', ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'],                                 'https://www.mailgun.com/',                                                   'أنشئ حساب Mailgun → احصل على SMTP credentials'),
    checkAdapter('whatsapp',    'واتساب Business',         'communication', ['WHATSAPP_API_URL', 'WHATSAPP_API_TOKEN', 'WHATSAPP_PHONE_ID'],          'https://business.whatsapp.com/',                                             'أنشئ تطبيق Meta Business → احصل على Access Token'),
    // ── Payments ──
    checkAdapter('moyasar',     'دفع - Moyasar',              'payments',      ['MOYASAR_API_KEY', 'MOYASAR_PUBLISHABLE_KEY'],                          'https://dashboard.moyasar.com/',                                             'أنشئ حساب Moyasar → API Keys → انسخ المفتاح'),
    // ── Insurance ──
    checkAdapter('insurance',   'التأمين - Insurance',     'insurance',     ['INSURANCE_PROVIDER_URL', 'INSURANCE_API_KEY', 'INSURANCE_POLICY_ID'],  'https://www.tawuniya.com.sa/',                                               'تواصل مع شركة التأمين → احصل على Policy ID وAPI Key'),
  ];
}

function checkAdapter(
  id: string, nameAr: string, category: string,
  requiredVars: string[], setupUrl: string, guideAr: string
): AdapterStatus {
  const missingVars = requiredVars.filter(v => !process.env[v]);
  return {
    name: id, nameAr, category,
    enabled: missingVars.length === 0,
    configured: missingVars.length < requiredVars.length && missingVars.length > 0,
    requiredEnvVars: requiredVars, missingVars,
    setupUrl, guideAr,
  };
}
