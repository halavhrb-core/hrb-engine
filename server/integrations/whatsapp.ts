/**
 * WhatsApp Business API Integration Adapter
 * Sends notifications and OTP via WhatsApp.
 * DISABLED by default — requires WHATSAPP_API_URL, WHATSAPP_API_TOKEN, WHATSAPP_PHONE_ID
 */

export async function sendWhatsAppMessage(
  to: string,
  template: string,
  params: Record<string, string>
): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const apiUrl = process.env.WHATSAPP_API_URL;
  const token = process.env.WHATSAPP_API_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_ID;
  if (!apiUrl || !token || !phoneId) {
    return { success: false, error: 'WhatsApp adapter not configured' };
  }
  console.log('[WhatsApp] Would send to:', to, 'template:', template);
  return { success: false, error: 'WhatsApp integration pending activation' };
}

export async function sendOtpViaWhatsApp(phone: string, code: string): Promise<boolean> {
  const result = await sendWhatsAppMessage(phone, 'otp_verification', { code });
  return result.success;
}
