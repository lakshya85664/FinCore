import { test, expect } from "@playwright/test";

test("landing page opens login", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("link", {
    name: "Sign in",
    exact: true,
  }).click();

  await expect(page).toHaveURL(/\/login$/);

  await expect(
    page.getByRole("heading", {
      name: "Welcome back",
    })
  ).toBeVisible();
});

test("login displays credential fields", async ({ page }) => {
  await page.goto("/login");

  await expect(
    page.getByLabel("Email address")
  ).toBeVisible();

  await expect(
    page.getByLabel("Password", { exact: true })
  ).toBeVisible();
});

test("registration displays required fields", async ({ page }) => {
  await page.goto("/register");

  await expect(
    page.getByLabel("Full name")
  ).toBeVisible();

  await expect(
    page.getByLabel("Confirm password")
  ).toBeVisible();
});

test("anonymous dashboard access redirects to login", async ({
  page,
}) => {
  await page.goto("/dashboard");

  await expect(page).toHaveURL(/\/login$/);
});

test("session refresh rejects missing cookies", async ({
  request,
}) => {
  const response = await request.post(
    "/api/session/refresh",
    {
      headers: {
        Origin: "http://localhost:3100",
      },
    }
  );

  expect(response.status()).toBe(401);
});

test("session bridge rejects cross-origin requests", async ({
  request,
}) => {
  const response = await request.post(
    "/api/session/refresh",
    {
      headers: {
        Origin: "https://untrusted.example",
      },
    }
  );

  expect(response.status()).toBe(403);
});

test("session bridge rejects malformed MFA input", async ({
  request,
}) => {
  const response = await request.post(
    "/api/session/verify",
    {
      headers: {
        Origin: "http://localhost:3100",
      },

      data: {
        challengeId: "invalid",
        code: "123",
      },
    }
  );

  expect(response.status()).toBe(400);
});

test("session bridge rejects unknown operations", async ({
  request,
}) => {
  const response = await request.post(
    "/api/session/unknown",
    {
      headers: {
        Origin: "http://localhost:3100",
      },
    }
  );

  expect(response.status()).toBe(404);
});