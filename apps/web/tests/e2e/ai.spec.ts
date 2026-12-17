
import { test, expect } from "@playwright/test";

const RUN_ID =
  "66666666-6666-4666-8666-666666666666";

const TRANSACTION_ID =
  "55555555-5555-4555-8555-555555555555";

test.describe("AI workspace access protection", () => {
  test("anonymous assistant access redirects to login", async ({
    page,
  }) => {
    await page.goto("/assistant");

    await expect(page).toHaveURL(
      /\/login(?:\?.*)?$/
    );
  });

  test("anonymous agent access redirects to login", async ({
    page,
  }) => {
    await page.goto("/agents");

    await expect(page).toHaveURL(
      /\/login(?:\?.*)?$/
    );
  });
});

test.describe("AI API authentication protection", () => {
  test("anonymous assistant request is rejected", async ({
    request,
  }) => {
    const response = await request.post(
      "/api/v1/assistant/chat",
      {
        data: {
          question: "What is the refund policy?",
        },
      }
    );

    expect(response.status()).toBe(401);
  });

  test("anonymous agent creation is rejected", async ({
    request,
  }) => {
    const response = await request.post(
      "/api/v1/agents/runs",
      {
        headers: {
          "Idempotency-Key": "e2e-anonymous-agent",
        },
        data: {
          transactionId: TRANSACTION_ID,
          maxSteps: 5,
        },
      }
    );

    expect(response.status()).toBe(401);
  });

  test("anonymous workflow retrieval is rejected", async ({
    request,
  }) => {
    const response = await request.get(
      `/api/v1/agents/runs/${RUN_ID}`
    );

    expect(response.status()).toBe(401);
  });

  test("anonymous workflow recovery is rejected", async ({
    request,
  }) => {
    const response = await request.post(
      `/api/v1/agents/runs/${RUN_ID}/resume`
    );

    expect(response.status()).toBe(401);
  });

  test("anonymous approval is rejected", async ({
    request,
  }) => {
    const response = await request.post(
      `/api/v1/agents/runs/${RUN_ID}/review`,
      {
        data: {
          decision: "approved",
          confirmationPassword: "test-password",
        },
      }
    );

    expect(response.status()).toBe(401);
  });

  test("anonymous refund execution is rejected", async ({
    request,
  }) => {
    const response = await request.post(
      `/api/v1/agents/runs/${RUN_ID}/execute`,
      {
        data: {
          confirmationPassword: "test-password",
        },
      }
    );

    expect(response.status()).toBe(401);
  });
});
