import {
  expect,
  gotoPortal,
  mockBffApis,
  mockGetNextUppgift,
  mockHandlaggare,
  mockHangingBff,
  mockReassignUppgift,
  mockSearchUppgifter,
  mockTeamUppgifter,
  mockUnassignUppgift,
  mockUppgift,
  setBffTimeout,
  test,
  uppgiftINavigering,
} from "./fixtures";

test.describe("Hämta ny uppgift (POST /tasks/getNext)", () => {
  test("lägger till och navigerar till den nya uppgiften", async ({ page }) => {
    await mockBffApis(page, []);
    await mockGetNextUppgift(page, mockUppgift);
    await gotoPortal(page);

    await page.getByRole("button", { name: "Hämta ny uppgift" }).click();
    await expect(page).toHaveURL(/\/items\/uppg-001/);
    await expect(uppgiftINavigering(page, "RTF Manuell")).toBeVisible();
  });

  // PORT-FR-02.7: the message sits above the menu buttons, where it is seen.
  test("visar felmeddelandet ovanför knapparna när det inte finns någon uppgift", async ({
    page,
  }) => {
    await mockBffApis(page, []);
    await page.route("**/tasks/getNext", async (route) => {
      await route.fulfill({ json: { uppgift: null } });
    });
    await gotoPortal(page);

    await page.getByRole("button", { name: "Hämta ny uppgift" }).click();
    const meddelande = page.getByText("Kunde inte hämta ny uppgift", {
      exact: false,
    });
    await expect(meddelande).toBeVisible();

    for (const namn of ["Hämta ny uppgift", "Sök uppgift", "Teamvy"]) {
      const knapp = page.getByRole("button", { name: namn, exact: true });
      const fore = await meddelande.evaluate(
        (el, other) =>
          Boolean(
            other &&
            el.compareDocumentPosition(other) &
              Node.DOCUMENT_POSITION_FOLLOWING,
          ),
        await knapp.elementHandle(),
      );
      expect(fore, `meddelandet ska ligga före "${namn}"`).toBe(true);
    }

    // Visually above as well, not just earlier in the DOM.
    const meddelandeBox = await meddelande.boundingBox();
    const knappBox = await page
      .getByRole("button", { name: "Hämta ny uppgift" })
      .boundingBox();
    expect(meddelandeBox!.y + meddelandeBox!.height).toBeLessThanOrEqual(
      knappBox!.y,
    );
  });

  test("visar felmeddelande när backend svarar med fel", async ({ page }) => {
    await mockBffApis(page, []);
    await page.route("**/tasks/getNext", async (route) => {
      await route.fulfill({ status: 500 });
    });
    await gotoPortal(page);

    await page.getByRole("button", { name: "Hämta ny uppgift" }).click();
    await expect(
      page.getByText("Kunde inte hämta ny uppgift", { exact: false }),
    ).toBeVisible();
  });

  // PORT-NFR-01.2: a hanging BFF must not leave the button waiting forever.
  test("ger upp och visar meddelande när backend inte svarar", async ({
    page,
  }) => {
    await setBffTimeout(page, 1000);
    await mockBffApis(page, []);
    await mockHangingBff(page, "**/tasks/getNext");
    await gotoPortal(page);

    let getNextAnrop = 0;
    page.on("request", (request) => {
      if (
        request.method() === "POST" &&
        request.url().endsWith("/tasks/getNext")
      ) {
        getNextAnrop++;
      }
    });

    const knapp = page.getByRole("button", { name: "Hämta ny uppgift" });
    await knapp.click();
    // While pending, FKUI's FButton disables the button and shows a spinner,
    // so the handläggare sees that the click was taken.
    await expect(knapp).toBeDisabled();
    // getNext assigns a task, so a second click while one is pending must not
    // send another request. dispatchEvent skips Playwright's wait for the
    // button to be ready, so the click really lands while the first is pending.
    await knapp.dispatchEvent("click");
    await expect(
      page.getByText("Det tog för lång tid att få svar. Försök igen."),
    ).toBeVisible({ timeout: 5000 });
    expect(getNextAnrop).toBe(1);
    await expect(knapp).toBeEnabled();

    // The button works again: a new click reaches the BFF.
    await mockGetNextUppgift(page, mockUppgift);
    await knapp.click();
    await expect(page).toHaveURL(/\/items\/uppg-001/);
  });
});

test.describe("Lämna tillbaka uppgift (POST /tasks/{id}/unassign)", () => {
  test("tar bort uppgiften och navigerar hem efter bekräftelse", async ({
    page,
  }) => {
    await mockBffApis(page, [mockUppgift]);
    await mockUnassignUppgift(page);
    await gotoPortal(page);

    await uppgiftINavigering(page, "RTF Manuell").click();
    await expect(page).toHaveURL(/\/items\/uppg-001/);

    const unassignRequest = page.waitForRequest(
      (req) =>
        req.url().includes("/tasks/uppg-001/unassign") &&
        req.method() === "POST",
    );
    await page.getByRole("button", { name: "Lämna tillbaka uppgift" }).click();
    await page
      .getByRole("button", { name: "Lämna tillbaka", exact: true })
      .click();
    await unassignRequest;

    await expect(page).toHaveURL("/");
    await expect(
      page.getByText("Uppgiften har lämnats tillbaka."),
    ).toBeVisible();
    await expect(
      page.getByText("Inga tilldelade uppgifter hittades"),
    ).toBeVisible();
  });

  test("visar felmeddelande men behåller uppgiften vid serverfel", async ({
    page,
  }) => {
    await mockBffApis(page, [mockUppgift]);
    await page.route("**/tasks/*/unassign", async (route) => {
      await route.fulfill({ status: 500 });
    });
    await gotoPortal(page);

    await uppgiftINavigering(page, "RTF Manuell").click();
    await page.getByRole("button", { name: "Lämna tillbaka uppgift" }).click();
    await page
      .getByRole("button", { name: "Lämna tillbaka", exact: true })
      .click();

    await expect(
      page.getByText("Kunde inte lämna tillbaka uppgiften", { exact: false }),
    ).toBeVisible();
    // The task stays in the list — unassign only removes it on success.
    await expect(uppgiftINavigering(page, "RTF Manuell")).toBeVisible();
  });
});

test.describe("Teamvy (GET /tasks/team)", () => {
  // Assigned to the second mock handläggare — gotoPortal logs in as the first,
  // and Ta över is hidden on your own tasks.
  const annansUppgift = {
    ...mockUppgift,
    uppgiftId: "team-uppg-001",
    handlaggarId: mockHandlaggare[1].handlaggarId,
  };

  test("visar teamets uppgifter", async ({ page }) => {
    const teamUppgift = {
      ...mockUppgift,
      uppgiftId: "team-uppg-001",
      handlaggningId: "team-handl-0001234",
    };
    await mockBffApis(page, []);
    await mockTeamUppgifter(page, [teamUppgift]);
    await gotoPortal(page);

    await page.getByRole("button", { name: "Teamvy" }).click();
    await expect(
      page.getByRole("heading", { name: "Teamets uppgifter" }),
    ).toBeVisible();
    await expect(page.getByText("RTF Manuell")).toBeVisible();
  });

  test("visar tomt-meddelande när teamet inte har några uppgifter", async ({
    page,
  }) => {
    await mockBffApis(page, []);
    await mockTeamUppgifter(page, []);
    await gotoPortal(page);

    await page.getByRole("button", { name: "Teamvy" }).click();
    await expect(
      page.getByText("Inga uppgifter hos teamet hittades"),
    ).toBeVisible();
  });

  // Mirrors the SID-behörighet toast (PORT-FR-02.6) — OUL can silently unassign
  // tasks a handläggare lacks behörighet for while listing them.
  test("visar behörighetstoast när uppgifter tagits bort pga behörighet", async ({
    page,
  }) => {
    await mockBffApis(page, []);
    await mockTeamUppgifter(page, [], 1);
    await gotoPortal(page);

    await page.getByRole("button", { name: "Teamvy" }).click();
    await expect(
      page.getByText(
        "En eller flera uppgifter har tagits bort av behörighetsskäl",
      ),
    ).toBeVisible();
  });

  test("tar över uppgiften, visar toast och navigerar till den", async ({
    page,
  }) => {
    await mockBffApis(page, []);
    await mockTeamUppgifter(page, [annansUppgift]);
    await mockReassignUppgift(page, annansUppgift);
    await gotoPortal(page);

    await page.getByRole("button", { name: "Teamvy" }).click();

    const reassignRequest = page.waitForRequest(
      (req) =>
        req.url().includes("/tasks/team-uppg-001/reassign") &&
        req.method() === "POST",
    );
    await page.getByRole("button", { name: "Ta över" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Ta över" })
      .click();
    await reassignRequest;

    await expect(page.getByText("Uppgiften har tagits över.")).toBeVisible();
    await expect(page).toHaveURL(/\/items\/team-uppg-001/);
  });

  test("visar ingen Ta över-knapp för uppgift som redan är tilldelad mig", async ({
    page,
  }) => {
    await mockBffApis(page, []);
    await mockTeamUppgifter(page, [{ ...mockUppgift, uppgiftId: "egen-001" }]);
    await gotoPortal(page);

    await page.getByRole("button", { name: "Teamvy" }).click();
    await expect(page.getByText("RTF Manuell")).toBeVisible();
    await expect(page.getByRole("button", { name: "Ta över" })).toHaveCount(0);
  });

  test("avbryter utan att anropa backend och låser inte knappen", async ({
    page,
  }) => {
    await mockBffApis(page, []);
    await mockTeamUppgifter(page, [annansUppgift]);
    let reassignCalls = 0;
    await page.route("**/tasks/*/reassign", async (route) => {
      reassignCalls++;
      await route.fulfill({ json: { uppgift: annansUppgift } });
    });
    await gotoPortal(page);

    await page.getByRole("button", { name: "Teamvy" }).click();
    await page.getByRole("button", { name: "Ta över" }).click();
    await page.getByRole("button", { name: "Avbryt", exact: true }).click();

    expect(reassignCalls).toBe(0);
    // Reopening proves the guard reset on dismiss — otherwise Ta över stays dead.
    await page.getByRole("button", { name: "Ta över" }).click();
    await expect(
      page.getByRole("dialog").getByRole("button", { name: "Ta över" }),
    ).toBeVisible();
  });

  test("visar behörighetsmeddelande när backend svarar 403", async ({
    page,
  }) => {
    await mockBffApis(page, []);
    await mockTeamUppgifter(page, [annansUppgift]);
    await page.route("**/tasks/*/reassign", async (route) => {
      await route.fulfill({ status: 403 });
    });
    await gotoPortal(page);

    await page.getByRole("button", { name: "Teamvy" }).click();
    await page.getByRole("button", { name: "Ta över" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Ta över" })
      .click();

    await expect(
      page.getByText("Du har inte behörighet att ta över uppgiften."),
    ).toBeVisible();
  });

  // Without the button, a colleague's uppgiftId is still visible in the team
  // table's ID column — this proves it can't be opened by pasting/typing it
  // into the URL either (PORT-FR review comment on PR #76).
  test("kan inte öppna en kollegas uppgift genom att navigera direkt till dess URL", async ({
    page,
  }) => {
    await mockBffApis(page, []);
    await mockTeamUppgifter(page, [annansUppgift]);
    await gotoPortal(page, "/items/team-uppg-001");

    // If the id had resolved via teamUppgiftLista, the error would name
    // annansUppgift's own url-derived key instead of the raw uppgiftId —
    // this confirms it was never matched to the colleague's task at all.
    await expect(
      page.getByText('Kunde inte ladda komponent för "team-uppg-001"', {
        exact: false,
      }),
    ).toBeVisible();
  });
});

test.describe("Sök uppgift (POST /tasks/search)", () => {
  const sokUppgift = {
    ...mockUppgift,
    uppgiftId: "sok-uppg-001",
    status: "Ny",
    regel: "Kommunicering",
    beskrivning: "Kommunicering av beslut",
  };

  test("söker automatiskt på personnummer och visar träffarna", async ({
    page,
  }) => {
    await mockBffApis(page, []);
    await mockSearchUppgifter(page, [sokUppgift]);
    await gotoPortal(page);

    await page.getByRole("button", { name: "Sök uppgift" }).click();
    await expect(
      page.getByRole("heading", { name: "Sök uppgift" }),
    ).toBeVisible();

    const request = page.waitForRequest("**/tasks/search");
    await page.getByLabel("Personnummer").fill("199001019999");
    expect((await request).postDataJSON()).toEqual({
      personnummer: "19900101-9999",
    });

    await expect(
      page.getByRole("heading", { name: "Uppgifter för 19900101-9999" }),
    ).toBeVisible();
    await expect(page.getByText("Kommunicering av beslut")).toBeVisible();
  });

  test("visar tomt-meddelande när inga uppgifter hittas", async ({ page }) => {
    await mockBffApis(page, []);
    await mockSearchUppgifter(page, []);
    await gotoPortal(page);

    await page.getByRole("button", { name: "Sök uppgift" }).click();
    await page.getByLabel("Personnummer").fill("19900101-9999");

    await expect(page.getByText("Inga uppgifter hittades")).toBeVisible();
  });

  test("visar felmeddelande när sökningen misslyckas", async ({ page }) => {
    await mockBffApis(page, []);
    await mockSearchUppgifter(page, [], 502);
    await gotoPortal(page);

    await page.getByRole("button", { name: "Sök uppgift" }).click();
    await page.getByLabel("Personnummer").fill("19900101-9999");

    await expect(
      page.getByText("Kunde inte söka efter uppgifter. Försök igen senare."),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Hämta ny uppgift" }),
    ).toBeVisible();
  });

  // PORT-NFR-01.2: a hanging BFF must not leave the search loading forever.
  test("ger upp och visar meddelande när sökningen inte får svar", async ({
    page,
  }) => {
    await setBffTimeout(page, 1000);
    await mockBffApis(page, []);
    await mockHangingBff(page, "**/tasks/search");
    await gotoPortal(page);

    await page.getByRole("button", { name: "Sök uppgift" }).click();
    await page.getByLabel("Personnummer").fill("19900101-9999");

    await expect(
      page.getByText("Det tog för lång tid att få svar. Försök igen."),
    ).toBeVisible({ timeout: 5000 });
    await expect(page.getByText("Söker efter uppgifter...")).toBeHidden();

    // Sök works again: a new click reaches the BFF and shows the result.
    await page.unroute("**/tasks/search");
    await mockSearchUppgifter(page, [sokUppgift]);
    await page.getByRole("button", { name: "Sök", exact: true }).click();
    await expect(page.getByText("Kommunicering av beslut")).toBeVisible();
  });

  test("visar valideringstext vid ogiltigt personnummer", async ({ page }) => {
    await mockBffApis(page, []);
    let searched = false;
    await page.route("**/tasks/search", async (route) => {
      searched = true;
      await route.abort();
    });
    await gotoPortal(page);

    await page.getByRole("button", { name: "Sök uppgift" }).click();
    await page.getByLabel("Personnummer").fill("900101-9999");
    await page.getByRole("button", { name: "Sök", exact: true }).click();

    await expect(page.getByText("12 siffror", { exact: false })).toBeVisible();
    expect(searched).toBe(false);
  });

  test("växlar mellan sökvyn och teamvyn", async ({ page }) => {
    await mockBffApis(page, []);
    await mockTeamUppgifter(page, []);
    await gotoPortal(page);

    await page.getByRole("button", { name: "Sök uppgift" }).click();
    await expect(
      page.getByRole("heading", { name: "Sök uppgift" }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Teamvy" }).click();
    await expect(
      page.getByRole("heading", { name: "Teamets uppgifter" }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Sök uppgift" }).click();
    await expect(
      page.getByRole("heading", { name: "Sök uppgift" }),
    ).toBeVisible();
  });

  test("tilldelar uppgiften och öppnar den", async ({ page }) => {
    await mockBffApis(page, []);
    await mockSearchUppgifter(page, [sokUppgift]);
    await mockReassignUppgift(page, sokUppgift);
    await gotoPortal(page);

    await page.getByRole("button", { name: "Sök uppgift" }).click();
    await page.getByLabel("Personnummer").fill("199001019999");

    const reassign = page.waitForRequest(
      (req) =>
        req.url().includes("/tasks/sok-uppg-001/reassign") &&
        req.method() === "POST",
    );
    await page.getByRole("button", { name: "Tilldela uppgift" }).click();
    await reassign;

    await expect(page).toHaveURL(/\/items\/sok-uppg-001/);
    await expect(page.getByText("Uppgiften har tilldelats dig.")).toBeVisible();
  });

  test("visar meddelande och hämtar träfflistan igen när uppgiften inte längre finns", async ({
    page,
  }) => {
    await mockBffApis(page, []);
    let searches = 0;
    await page.route("**/tasks/search", async (route) => {
      searches++;
      await route.fulfill({
        json: {
          // eslint-disable-next-line camelcase -- the API expects snake_case
          operativa_uppgifter: searches === 1 ? [sokUppgift] : [],
          // eslint-disable-next-line camelcase -- the API expects snake_case
          borttagna_pga_behorighet: 0,
        },
      });
    });
    await page.route("**/tasks/*/reassign", async (route) => {
      await route.fulfill({ status: 404 });
    });
    await gotoPortal(page);

    await page.getByRole("button", { name: "Sök uppgift" }).click();
    await page.getByLabel("Personnummer").fill("199001019999");
    await page.getByRole("button", { name: "Tilldela uppgift" }).click();

    await expect(
      page.getByText(
        "Uppgiften kan inte längre tilldelas. Listan har uppdaterats.",
      ),
    ).toBeVisible();
    await expect(page.getByText("Inga uppgifter hittades")).toBeVisible();
    expect(searches).toBe(2);
  });

  test("visar behörighetsmeddelande när tilldelningen nekas", async ({
    page,
  }) => {
    await mockBffApis(page, []);
    await mockSearchUppgifter(page, [sokUppgift]);
    await page.route("**/tasks/*/reassign", async (route) => {
      await route.fulfill({ status: 403 });
    });
    await gotoPortal(page);

    await page.getByRole("button", { name: "Sök uppgift" }).click();
    await page.getByLabel("Personnummer").fill("199001019999");
    await page.getByRole("button", { name: "Tilldela uppgift" }).click();

    await expect(
      page.getByText("Uppgiften kunde inte tilldelas."),
    ).toBeVisible();
  });
});
