
import { test, expect } from "@playwright/test";

const protectedRoutes = [
  "/wallets",
  "/beneficiaries",
  "/transfers",
  "/transactions",
];

for (const route of protectedRoutes) {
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
  "/api/v1/wallets",
  "/api/v1/beneficiaries",
  "/api/v1/transactions",
];

for (const endpoint of protectedEndpoints) {
  test(
    `${endpoint} requires authentication`,
    async ({ request }) => {
      const response = await request.get(
        endpoint
      );

      expect(response.status()).toBe(401);

      const body = await response.json();

      expect(body.success).toBe(false);
      expect(body.error.code).toBe(
        "UNAUTHORIZED"
      );
    }
  );
}

test(
  "unauthenticated wallet creation is rejected",
  async ({ request }) => {
    const response = await request.post(
      "/api/v1/wallets",
      {
        data: {
          name: "Unauthorized Wallet",
        },
      }
    );

    expect(response.status()).toBe(401);
  }
);

test(
  "unauthenticated beneficiary creation is rejected",
  async ({ request }) => {
    const response = await request.post(
      "/api/v1/beneficiaries",
      {
        data: {
          nickname: "Unauthorized Beneficiary",
          walletId:
            "a0e9ba42-6487-480f-bda5-3ed43a701127",
        },
      }
    );

    expect(response.status()).toBe(401);
  }
);

test(
  "unauthenticated fund transfer is rejected",
  async ({ request }) => {
    const response = await request.post(
      "/api/v1/transfers",
      {
        headers: {
          "Idempotency-Key":
            "unauthorized-browser-test",
        },
        data: {
          sourceWalletId:
            "a0e9ba42-6487-480f-bda5-3ed43a701127",

          destinationWalletId:
            "b0e9ba42-6487-480f-bda5-3ed43a701127",

          amountMinor: 10000,

          confirmationPassword:
            "invalid-test-password",
        },
      }
    );

    expect(response.status()).toBe(401);

    const body = await response.json();

    expect(body.success).toBe(false);
  }
);
