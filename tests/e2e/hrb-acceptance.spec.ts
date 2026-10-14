import { expect, test, type Page, type BrowserContext } from "@playwright/test";

type Account = "OWNER" | "TENANT_A" | "TENANT_B";
function credentials(role: Account) {
  const email = process.env[`HRB_E2E_${role}_EMAIL`];
  const password = process.env[`HRB_E2E_${role}_PASSWORD`];
  if (!email || !password) throw new Error(`MISSING_STAGING_CREDENTIALS_${role}`);
  return { email, password };
}
async function openPasswordLogin(page: Page) {
  await page.goto("/login");
  const email = page.locator("#hrb-email");
  if (!(await email.isVisible().catch(() => false))) {
    await page.getByRole("button", { name: "البريد وكلمة المرور", exact: true }).click();
  }
  await expect(email).toBeVisible();
  await expect(page.locator("#hrb-password")).toBeVisible();
}

const sessions = new Map<Account, Awaited<ReturnType<BrowserContext["cookies"]>>>();
async function login(page: Page, role: Account) {
  const cached = sessions.get(role);
  if (cached) {
    await page.context().addCookies(cached);
    await page.goto("/");
    await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
    return;
  }
  const { email, password } = credentials(role);
  await openPasswordLogin(page);
  await page.locator("#hrb-email").fill(email);
  await page.locator("#hrb-password").fill(password);
  await page.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
  sessions.set(role, await page.context().cookies());
}
async function assertFunctionalPage(page: Page) {
  await expect(page.locator("body")).not.toContainText("In Development");
  await expect(page.locator("body")).not.toContainText("undefined");
  await expect(page.getByText("الصفحة غير موجودة")).toHaveCount(0);
}

test("public entry and authentication are functional", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("HRB", { exact: true }).first()).toBeVisible();
  await openPasswordLogin(page);
});

test("platform owner reaches owner workspace", async ({ page }) => {
  await login(page, "OWNER");
  await page.goto("/admin/platform");
  await expect(page).toHaveURL(/\/admin\/platform/);
  await assertFunctionalPage(page);
  await expect(page.getByText("هذه منطقة مالك منصة HRB")).toHaveCount(0);
});

test("tenant can reload its own inventory route", async ({ page }) => {
  await login(page, "TENANT_A");
  await page.goto("/sectors/inventory");
  await assertFunctionalPage(page);
  await expect(page.getByText("المستودعات والمخزون")).toBeVisible();
  await page.reload();
  await expect(page.getByText("المستودعات والمخزون")).toBeVisible();
});

test("tenant B is denied owner control plane", async ({ page }) => {
  await login(page, "TENANT_B");
  await page.goto("/admin/platform");
  await expect(page.getByText("هذه منطقة مالك منصة HRB")).toBeVisible();
  await expect(page.getByText("إدارة المؤسسة لا تمنح صلاحية تشغيل المنصة أو الوصول إلى مستأجرين آخرين.")).toBeVisible();
});

test("new item persists after reload in isolated staging", async ({ page }) => {
  await login(page, "TENANT_A");
  await page.goto("/sectors/inventory");
  await expect(page.getByText("المستودعات والمخزون")).toBeVisible();
  const sku = `E2E-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  await page.getByRole("button", { name: "صنف جديد" }).click();
  await page.getByPlaceholder("SKU *").fill(sku);
  await page.getByPlaceholder("اسم الصنف *").fill("E2E acceptance item");
  await page.getByRole("button", { name: "حفظ الصنف" }).click();
  await expect(page.getByText(sku, { exact: false }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByText(sku, { exact: false }).first()).toBeVisible();
});

test("cashier records 3/10 then 7/10 partial goods receipt through the browser", async ({ page, browserName }) => {
  await login(page, "TENANT_A");
  await page.goto("/retail/operations");
  await expect(page.getByText("تسجيل استلام فعلي — جزئي أو كامل")).toBeVisible();

  const request = page.getByTestId("receipt-request-select");
  const option = request.locator("option").filter({ hasText: browserName }).first();
  await expect(option).toHaveCount(1);
  const requestId = await option.getAttribute("value");
  expect(requestId).toBeTruthy();
  await request.selectOption(requestId!);
  await expect(page.getByText(/المتبقي 10(?:\.000)?/)).toBeVisible();

  const qty = page.locator('[data-testid^="receipt-qty-"]').first();
  const unitCost = page.locator('[data-testid^="receipt-cost-"]').first();
  await page.getByTestId("supplier-invoice-ref").fill(`INV-E2E-A-${Date.now()}`);
  await qty.fill("3");
  await unitCost.fill("10");
  await page.getByTestId("record-receipt-button").click();
  await expect(page.getByTestId("receipt-success")).toBeVisible();
  await expect(page.getByText(/المستلم 3(?:\.000)?/)).toBeVisible();

  await page.getByTestId("supplier-invoice-ref").fill(`INV-E2E-B-${Date.now()}`);
  await qty.fill("7");
  await unitCost.fill("10");
  await page.getByTestId("record-receipt-button").click();
  await expect(page.getByTestId("receipt-success")).toBeVisible();

  await page.reload();
  await expect(page.getByText(/RECEIVED/).first()).toBeVisible();
});

const socialServices = ["salla", "tiktok", "snapchat", "whatsapp", "instagram", "telegram"] as const;
for (const role of ["OWNER", "TENANT_B"] as const) {
  test(role + " social setup stays inside HRB and survives reload", async ({ page }) => {
    await login(page, role);
    const path = role === "OWNER" ? "/admin/integrations" : "/integrations";
    await page.goto(path);
    for (const id of socialServices) {
      if (role !== "OWNER") await page.goto(path + "?service=" + (id === "salla" ? "commerce" : "communications"));
      const card = page.getByTestId("connector-" + id);
      await expect(card).toBeVisible();
      const portal = card.getByRole("link");
      await expect(portal).toHaveAttribute("href", /^https:\/\//);
      await expect(portal).toHaveAttribute("rel", "noopener noreferrer");
      await card.getByRole("button", { name: "إعداد الربط مع HRB", exact: true }).click();
      await expect(page).toHaveURL(new RegExp("connector=" + id));
      await expect(page.getByRole("heading", { name: /إعداد ربط/ })).toBeVisible();
      await page.reload();
      await expect(page.getByRole("heading", { name: /إعداد ربط/ })).toBeVisible();
      await assertFunctionalPage(page);
      await page.getByRole("button", { name: "إغلاق الإعداد", exact: true }).click();
      await expect(page).not.toHaveURL(/connector=/);
    }
  });
}
test("social source metadata persists only for its tenant", async ({ page, browserName }) => {
  await login(page, "TENANT_B");
  await page.goto("/integrations?connector=snapchat");
  const alias = "Synthetic Snap acceptance";
  await page.getByRole("textbox", { name: "اسم تعريفي للمصدر" }).fill(alias);
  await page.getByRole("button", { name: "حفظ إعداد المصدر", exact: true }).click();
  await expect(page.getByText(/حُفظ الإعداد/).first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole("textbox", { name: "اسم تعريفي للمصدر" })).toHaveValue(alias);
  await expect(page.getByTestId("connector-snapchat")).not.toContainText("تفويض متحقق");
  await page.context().clearCookies();
  await login(page, "TENANT_A");
  await page.goto("/integrations?connector=snapchat");
  await expect(page.locator("body")).not.toContainText(alias);
});


test("five business services preserve native and hybrid execution choices", async ({ page }) => {
  test.setTimeout(120_000);
  await login(page, "TENANT_B");
  await page.goto("/integrations");
  await expect(page.getByTestId("connector-salla")).toHaveCount(0);
  for (const [service, provider] of Object.entries({accounting:"retail_erp_generic",commerce:"salla",communications:"whatsapp",vision:"hik_connect",fleet:"gps"})) {
    await page.getByTestId("service-" + service).click();
    await expect(page.getByTestId("service-path-panel")).toBeVisible();
    await expect(page.getByTestId("start-hrb-path")).toBeEnabled();
    await page.getByTestId("start-hrb-path").click();
    await expect(page.getByTestId("saved-service-path")).toContainText("المسار المحفوظ: HRB");
    await expect(page.getByTestId("native-service-workspace")).toHaveAttribute("href", /^\//);
    await page.reload();
    await expect(page.getByTestId("saved-service-path")).toContainText("المسار المحفوظ: HRB");
    await page.getByTestId("link-existing-path").click();
    await page.getByTestId("existing-provider-select").selectOption(provider);
    await page.getByTestId("complete-with-hrb").check();
    await page.getByTestId("save-existing-path").click();
    await expect(page.getByTestId("saved-service-path")).toContainText("الموجود مع استكمال HRB");
    await expect(page).toHaveURL(new RegExp("connector=" + provider));
    await page.reload();
    await expect(page.getByTestId("saved-service-path")).toContainText("الموجود مع استكمال HRB");
    await expect(page.getByTestId("saved-service-path")).not.toContainText("تشغيل متحقق");
    await assertFunctionalPage(page);
  }
  await page.context().clearCookies();
  await login(page, "TENANT_A");
  await page.goto("/integrations?service=fleet");
  await expect(page.getByTestId("saved-service-path")).toHaveCount(0);
  await expect(page.getByTestId("start-hrb-path")).toBeDisabled();
});

test("@mobile scoped navigation and tenant redirects survive reload without horizontal overflow", async ({ page }) => {
  await login(page, "OWNER");
  await page.goto("/admin/platform");
  await expect(page.getByLabel("التنقل السريع")).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(/\/admin\/platform(?:\?|$)/);
  await expect(page.getByLabel("التنقل السريع")).toBeVisible();

  await page.context().clearCookies();
  await login(page, "TENANT_A");
  for (const [legacy, canonical] of [
    ["/sectors/accounting", "/accounting"],
    ["/sectors/finance", "/accounting"],
    ["/sectors/inventory", "/inventory"],
    ["/sectors/warehouse", "/inventory"],
  ] as const) {
    await page.goto(legacy);
    await expect(page).toHaveURL(new RegExp(`${canonical}(?:\\?|$)`));
    await assertFunctionalPage(page);
    await page.reload();
    await expect(page).toHaveURL(new RegExp(`${canonical}(?:\\?|$)`));
    await assertFunctionalPage(page);
  }

  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport + 1);
});

test("@mobile tenant administrator cannot expose platform-owner shortcuts", async ({ page }) => {
  await login(page, "TENANT_B");
  await page.goto("/");
  await expect(page.getByLabel("وصول مالك HRB")).toHaveCount(0);
  await page.goto("/admin/platform");
  await expect(page.getByText("هذه منطقة مالك منصة HRB")).toBeVisible();
  await expect(page.getByText("إدارة المؤسسة لا تمنح صلاحية تشغيل المنصة أو الوصول إلى مستأجرين آخرين.")).toBeVisible();
});

test("@mobile owner shortcuts fail closed when the ownership scope request loses network", async ({ page }) => {
  // This acceptance must not inherit the worker-level OWNER cookie cache. A
  // fresh login proves that the shell itself reaches the authoritative scope
  // query before rendering owner navigation.
  sessions.delete("OWNER");
  await page.context().clearCookies();

  let interceptedScopeRequest = false;
  await page.route("**/api/trpc/modules.current**", async route => {
    interceptedScopeRequest = true;
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: { message: "synthetic mobile outage" } }),
    });
  });

  await login(page, "OWNER");
  await expect.poll(() => interceptedScopeRequest).toBe(true);
  await expect(page.getByText("تعذر التحقق من نطاق الجلسة")).toBeVisible();
  await expect(page.getByLabel("التنقل السريع")).toHaveCount(0);
});

test("@mobile synthetic connector metadata saves, reopens and stays tenant-bound", async ({ page }) => {
  await login(page, "TENANT_B");
  await page.goto("/integrations?connector=snapchat");
  const alias = `Mobile acceptance ${Date.now()}`;
  const aliasInput = page.getByRole("textbox", { name: "اسم تعريفي للمصدر" });
  await aliasInput.fill(alias);
  await page.getByRole("button", { name: "حفظ إعداد المصدر", exact: true }).click();
  await expect(page.getByText(/حُفظ الإعداد/).first()).toBeVisible();
  await page.reload();
  await expect(aliasInput).toHaveValue(alias);

  await page.context().clearCookies();
  await login(page, "TENANT_A");
  await page.goto("/integrations?connector=snapchat");
  await expect(page.locator("body")).not.toContainText(alias);
});

