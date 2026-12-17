
import { test, expect } from "@playwright/test";

const protectedPages = [
  "/operations",
  "/reconciliation",
  "/support",
  "/audit",
];

for (const route of protectedPages) {
  test(`anonymous access to ${route} redirects to login`,
    async ({ page }) => {
      await page.goto(route);

      await expect(page).toHaveURL(
        /\/login(?:[/?#]|$)/
      );
    }
  );
}

const protectedEndpoints = [
  "/api/v1/operations/summary",
  "/api/v1/operations/notification-summary",
  "/api/v1/operations/payment-reconciliation",
  "/api/v1/operations/payment-reconciliation/ffed4efc-cf92-4889-9050-3e7f17bb246f/findings",
  "/api/v1/disputes",
  "/api/v1/operations/audit",
];

for (const endpoint of protectedEndpoints) {
  test(`anonymous API access is rejected: ${endpoint}`,
    async ({ request }) => {
      const response = await request.get(endpoint);

      expect(response.status()).toBe(401);
    }
  );
}

test("anonymous dispute mutation is rejected",
  async ({ request }) => {
    const response = await request.patch(
      "/api/v1/disputes/ffed4efc-cf92-4889-9050-3e7f17bb246f",
      {
        data: {
          status: "resolved",
          resolution: "Unauthorized mutation test.",
        },
      }
    );

    expect(response.status()).toBe(401);
  }
);
