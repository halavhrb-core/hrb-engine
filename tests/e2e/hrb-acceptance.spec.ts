import { expect, test, type Page } from "@playwright/test";

type Account = "OWNER" | "TENANT_A" | "TENANT_B";
function credentials(role: Account) {
  const email = process.env[`HRB_E2E_${role}_EMAIL`];
  const password = process.env[`HRB_E2E_${role}_PASSWORD`];
  if (!email || !password) throw new Error(`MISSING_STAGING_CREDENTIALS_${role}`);
  return { email, password };
}
async function login(page: Page, role: Account) {
  const { email, password } = credentials(role);
  await page.goto("/login");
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
  await page.goto("/login");
  await expect(page.locator("#hrb-email")).toBeVisible();
  await expect(page.locator("#hrb-password")).toBeVisible();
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
  await expect(page.getByText("منصة HRB", { exact: true })).toHaveCount(0);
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
