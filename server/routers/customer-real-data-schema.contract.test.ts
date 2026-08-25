import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  new URL("../../drizzle/0038_customer_real_data_fields.sql", import.meta.url),
  "utf8",
);
const schema = readFileSync(new URL("../../drizzle/schema.ts", import.meta.url), "utf8");
const router = readFileSync(new URL("./customers.ts", import.meta.url), "utf8");
const client = readFileSync(
  new URL("../../client/src/pages/logistics/Customers.tsx", import.meta.url),
  "utf8",
);

describe("customer real-data persistence contract", () => {
  it.each([
    "vat_number",
    "contact_name",
    "address",
    "credit_limit",
    "payment_terms_days",
  ])("persists %s", column => {
    expect(migration).toContain(column);
    expect(schema).toContain(column);
  });

  it("maps API fields explicitly instead of spreading unknown input", () => {
    expect(router).not.toContain(".values({ ...input, tenantId })");
    expect(router).toContain("vatNumber: input.vatNumber ?? null");
    expect(router).toContain("creditLimit: input.creditLimit === undefined");
    expect(router).toContain("paymentTermsDays: input.paymentTermsDays ?? 0");
  });

  it.each([
    "customerType",
    "commercialRegNo",
    "vatNumber",
    "contactName",
    "address",
    "creditLimit",
    "paymentTermsDays",
  ])("accepts %s from the canonical customer screen", field => {
    expect(client).toContain(field);
  });
});
