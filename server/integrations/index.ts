/**
 * HRB Integration Adapters Registry
 * All adapters are DISABLED by default.
 * Enable by setting the corresponding env vars.
 * No external calls are made unless explicitly enabled.
 */

export interface AdapterStatus {
  name: string;
  nameAr: string;
  enabled: boolean;
  configured: boolean;
  requiredEnvVars: string[];
  missingVars: string[];
}

export function getAdapterStatuses(): AdapterStatus[] {
  return [
    checkAdapter('zatca', 'فاتورة - ZATCA', ['ZATCA_API_URL', 'ZATCA_API_KEY', 'ZATCA_CERT_PATH']),
    checkAdapter('tga', 'هيئة النقل - TGA', ['TGA_API_URL', 'TGA_API_KEY', 'TGA_OPERATOR_ID']),
    checkAdapter('smtp', 'البريد الإلكتروني - SMTP', ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS']),
    checkAdapter('gps', 'تتبع GPS', ['GPS_PROVIDER_URL', 'GPS_API_KEY']),
    checkAdapter('whatsapp', 'واتساب - WhatsApp (اختبار فقط)', ['WHATSAPP_MODE', 'WHATSAPP_API_TOKEN', 'WHATSAPP_PHONE_ID', 'WHATSAPP_GRAPH_VERSION', 'WHATSAPP_VERIFY_TOKEN', 'WHATSAPP_APP_SECRET', 'WHATSAPP_TEST_RECIPIENTS']),
    checkAdapter('insurance', 'التأمين - Insurance', ['INSURANCE_PROVIDER_URL', 'INSURANCE_API_KEY', 'INSURANCE_POLICY_ID']),
    checkAdapter('elm', 'علم - ELM', ['ELM_API_URL', 'ELM_API_KEY', 'ELM_APP_ID']),
    checkAdapter('nafath', 'نفاذ - Nafath', ['NAFATH_API_URL', 'NAFATH_API_KEY', 'NAFATH_SERVICE_ID']),
  ];
}

function checkAdapter(id: string, nameAr: string, requiredVars: string[]): AdapterStatus {
  const missingVars = requiredVars.filter(v => !process.env[v]);
  return {
    name: id,
    nameAr,
    enabled: missingVars.length === 0 && (id !== 'whatsapp' || process.env.WHATSAPP_MODE === 'test'),
    configured: missingVars.length < requiredVars.length && missingVars.length > 0,
    requiredEnvVars: requiredVars,
    missingVars,
  };
}
