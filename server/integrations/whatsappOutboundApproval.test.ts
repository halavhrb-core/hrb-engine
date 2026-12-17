import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sendWhatsAppMessage } from "./whatsapp";

const keys = [
  "WHATSAPP_MODE",
  "WHATSAPP_API_TOKEN",
  "WHATSAPP_PHONE_ID",
  "WHATSAPP_GRAPH_VERSION",
  "WHATSAPP_TEST_RECIPIENTS",
  "WHATSAPP_TEST_TEMPLATES",
  "WHATSAPP_TEST_PAYLOAD_SHA256",
] as const;

afterEach(() => {
  for (const key of keys) delete process.env[key];
  vi.unstubAllGlobals();
});

function configureTestSender(): void {
  Object.assign(process.env, {
    WHATSAPP_MODE: "test",
    WHATSAPP_API_TOKEN: "synthetic-token",
    WHATSAPP_PHONE_ID: "123456",
    WHATSAPP_GRAPH_VERSION: "v23.0",
    WHATSAPP_TEST_RECIPIENTS: "15550000001",
  });
}

describe("WhatsApp outbound approval boundary", () => {
  it("rejects an unapproved template and exact payload before fetch", async () => {
    configureTestSender();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      sendWhatsAppMessage("15550000001", "unapproved_template", {}),
    ).resolves.toEqual({ success: false, error: "TEMPLATE_NOT_APPROVED" });

    process.env.WHATSAPP_TEST_TEMPLATES = "approved_template";
    await expect(
      sendWhatsAppMessage(
        "15550000001",
        "approved_template",
        { code: "123456" },
      ),
    ).resolves.toEqual({ success: false, error: "PAYLOAD_NOT_APPROVED" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("allows only the exact approved request body", async () => {
    configureTestSender();
    process.env.WHATSAPP_TEST_TEMPLATES = "approved_template";
    const body = {
      messaging_product: "whatsapp",
      to: "15550000001",
      type: "template",
      template: {
        name: "approved_template",
        language: { code: "en_US" },
        components: [{
          type: "body",
          parameters: [{ type: "text", text: "123456" }],
        }],
      },
    };
    process.env.WHATSAPP_TEST_PAYLOAD_SHA256 = createHash("sha256")
      .update(JSON.stringify(body))
      .digest("hex");
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ messages: [{ id: "wamid.synthetic" }] }),
      { status: 200, headers: { "content-type": "application/json" } },
    ));
    vi.stubGlobal("fetch", fetchMock);

    await expect(sendWhatsAppMessage(
      "15550000001",
      "approved_template",
      { code: "123456" },
    )).resolves.toEqual({ success: true, messageId: "wamid.synthetic" });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await expect(sendWhatsAppMessage(
      "15550000001",
      "approved_template",
      { code: "654321" },
    )).resolves.toEqual({ success: false, error: "PAYLOAD_NOT_APPROVED" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
