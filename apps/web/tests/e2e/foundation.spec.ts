import {
  test,
  expect,
} from "@playwright/test";

test("FinCore frontend loads successfully", async ({
  page,
}) => {
  await page.goto("/");

  await expect(
    page.getByRole("heading", {
      name: "Financial Intelligence Platform",
    })
  ).toBeVisible();

  await expect(
    page.getByText("Simulation", { exact: true })
  ).toBeVisible();
});

test("protected wallet API requires authentication", async ({
  request,
}) => {
  const response = await request.get(
    "/api/v1/wallets"
  );

  expect(response.status()).toBe(401);
});

test("protected notification API requires authentication", async ({
  request,
}) => {
  const response = await request.get(
    "/api/v1/notifications"
  );

  expect(response.status()).toBe(401);
});