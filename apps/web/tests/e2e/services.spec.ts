import { test, expect } from "@playwright/test";

const protectedPages = [
  "/payments",
  "/statements",
  "/disputes",
  "/notifications",
];

for (const route of protectedPages) {
  test(
    `anonymous access to ${route} redirects to login`,
    async ({ page }) => {
      await page.goto(route);

      await expect(page).toHaveURL(
        /\/login(?:\?.*)?$/
      );
    }
  );
}

const protectedEndpoints = [
  "/api/v1/payments/intents",
  "/api/v1/disputes",
  "/api/v1/notifications",
];

for (const endpoint of protectedEndpoints) {
  test(
    `${endpoint} requires authentication`,
    async ({ request }) => {
      const response = await request.get(endpoint);

      expect(response.status()).toBe(401);

      const body = await response.json();

      expect(body.success).toBe(false);
    }
  );
}

test(
  "unauthenticated payment creation is rejected",
  async ({ request }) => {
    const response = await request.post(
      "/api/v1/payments/intents",
      {
        headers: {
          "Idempotency-Key":
            "anonymous-payment-security-test",
        },
        data: {
          walletId:
            "00000000-0000-4000-8000-000000000001",
          amountMinor: 50000,
        },
      }
    );

    expect(response.status()).toBe(401);

    const body = await response.json();

    expect(body.success).toBe(false);
  }
);

test(
  "unauthenticated dispute creation is rejected",
  async ({ request }) => {
    const response = await request.post(
      "/api/v1/disputes",
      {
        data: {
          transactionId:
            "00000000-0000-4000-8000-000000000002",
          reason:
            "Unauthorized dispute security test.",
        },
      }
    );

    expect(response.status()).toBe(401);

    const body = await response.json();

    expect(body.success).toBe(false);
  }
);

test(
  "unauthenticated wallet statement access is rejected",
  async ({ request }) => {
    const response = await request.get(
      "/api/v1/wallets/" +
        "00000000-0000-4000-8000-000000000001" +
        "/statement"
    );

    expect(response.status()).toBe(401);

    const body = await response.json();

    expect(body.success).toBe(false);
  }
);