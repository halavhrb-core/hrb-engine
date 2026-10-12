import { expect, test, type Page } from "@playwright/test";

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

async function login(page: Page, role: Account) {
  const { email, password } = credentials(role);
  await openPasswordLogin(page);
  await page.locator("#hrb-email").fill(email);
  await page.locator("#hrb-password").fill(password);
  await page.getByRole("button", { name: "تسجيل الدخول", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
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
