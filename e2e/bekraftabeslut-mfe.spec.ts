import {
  expect,
  gotoPortal,
  mockBekraftabeslutEndpoints,
  mockBekraftabeslutUppgift,
  mockBffApis,
  test,
  uppgiftINavigering,
} from "./fixtures";

// Exercises the real bekraftabeslut-fe micro frontend (built and served on :3033
// by the playwright.config.ts webServer entry) through Module Federation, the
// same way the portal loads it in production — only the downstream BFF calls the
// remote itself makes are mocked (handlaggning data, 4 referensdata endpoints,
// PATCH, done, uppgiftsbeskrivning).
const listLabel = "Bekräfta beslut";

test.describe("bekraftabeslut MFE", () => {
  test("laddar och visar beslutsdata", async ({ page }) => {
    await mockBffApis(page, [mockBekraftabeslutUppgift]);
    await mockBekraftabeslutEndpoints(page);
    await gotoPortal(page);

    await uppgiftINavigering(page, listLabel).click();
    await expect(page).toHaveURL(/\/items\/uppg-bekrafta-001/);

    await expect(page.getByText("Lisa Tass")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("Region Dalarna")).toBeVisible();
    await expect(page.locator(".error-message")).not.toBeVisible();
  });

  test("bekräftar beslut när alla val är gjorda", async ({ page }) => {
    await mockBffApis(page, [mockBekraftabeslutUppgift]);
    await mockBekraftabeslutEndpoints(page);
    await gotoPortal(page);

    await uppgiftINavigering(page, listLabel).click();
    await expect(page.getByText("Lisa Tass")).toBeVisible({ timeout: 15_000 });

    await page
      .locator("#avslutstyp")
      .selectOption({ label: "Automatiskt avslut" });
    await page.locator("#beslutstyp").selectOption({ label: "Bifall" });
    await page.locator("#beslutsutfall").selectOption({ label: "Ja" });

    const patchRequest = page.waitForRequest(
      (req) =>
        req.url().includes("/api/regel/bekraftabeslut/") &&
        !req.url().includes("handlaggning") &&
        req.method() === "PATCH",
    );
    const doneRequest = page.waitForRequest(
      (req) =>
        req.url().includes("/api/regel/bekraftabeslut/done") &&
        req.method() === "POST",
    );
    await page
      .getByRole("button", { name: "Bekräfta beslut", exact: true })
      .click();
    await patchRequest;
    await doneRequest;
  });

  test("visar fel när fastställt-status saknas i referensdata", async ({
    page,
  }) => {
    await mockBffApis(page, [mockBekraftabeslutUppgift]);
    await mockBekraftabeslutEndpoints(page, undefined, {
      avslutstyp: [
        { id: "a1", kod: "AUTOMATISKT", namn: "Automatiskt avslut" },
      ],
      beslutstyp: [{ id: "b1", kod: "BIFALL", namn: "Bifall" }],
      beslutsutfallstyp: [{ id: "u1", kod: "JA", namn: "Ja" }],
      yrkandestatus: [],
    });
    await gotoPortal(page);

    await uppgiftINavigering(page, listLabel).click();
    await expect(
      page.getByText(
        "Det är inte möjligt att bekräfta beslut eftersom referensdata saknas.",
      ),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByRole("button", { name: "Bekräfta beslut", exact: true }),
    ).toBeDisabled();
  });

  // bekraftabeslut-fe shows the error when the data fetch fails (fixed in
  // FKPOC-1496). The test used to assert the old blank page, which only passed
  // when the check ran before the 503 response arrived.
  test("visar felmeddelande vid backend-fel", async ({ page }) => {
    await mockBffApis(page, [mockBekraftabeslutUppgift]);
    await mockBekraftabeslutEndpoints(page, { status: 503 });
    await gotoPortal(page);

    await uppgiftINavigering(page, listLabel).click();
    await expect(page).toHaveURL(/\/items\/uppg-bekrafta-001/);
    await expect(
      page.getByText("Tjänsten är inte tillgänglig", { exact: false }),
    ).toBeVisible();
    await expect(page.locator(".beslut-information")).toHaveCount(0);
  });
});
