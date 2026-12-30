/* eslint-disable complexity, no-unused-vars, sort-vars, one-var, require-await, require-unicode-regexp, prefer-named-capture-group */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const webOrigin = (() => {
    const rawUrl =
      process.env.PLAYWRIGHT_BASE_URL ??
      process.env.SOUNDKIT_E2E_WEB_URL ??
      "http://127.0.0.1:4311";
    try {
      return new URL(rawUrl).origin;
    } catch {
      return "http://127.0.0.1:4311";
    }
  })(),
  apiOrigin = (() => {
    const rawUrl =
      process.env.PLAYWRIGHT_API_URL ??
      process.env.SOUNDKIT_E2E_API_URL ??
      "http://127.0.0.1:3000";
    try {
      return new URL(rawUrl).origin;
    } catch {
      return "http://127.0.0.1:3000";
    }
  })(),
  appOrigins = new Set([apiOrigin, webOrigin]),
  cookieDomain = (() => {
    try {
      return new URL(webOrigin).hostname;
    } catch {
      return "127.0.0.1";
    }
  })();

const gotoWithViteRetry = async (page: Page, path: string) => {
  try {
    const response = await page.goto(path, { waitUntil: "domcontentloaded" });
    if (response && response.status() >= 500) {
      await page.waitForTimeout(250);
      await page.goto(path, { waitUntil: "domcontentloaded" });
    }
  } catch (error) {
    if (
      !(error instanceof Error) ||
      (!error.message.includes("ERR_ABORTED") &&
        !error.message.includes("fetch failed"))
    ) {
      throw error;
    }

    await page.waitForTimeout(250);
    await page.goto(path, { waitUntil: "domcontentloaded" });
  }
};

test.describe("main application surfaces", () => {
  for (const { authPath, callbackPath } of [
    { authPath: "/login", callbackPath: "/dashboard" },
    { authPath: "/signup", callbackPath: "/signup" },
    {
      authPath: "/signup/artist/credentials",
      callbackPath: "/signup/artist/onboarding?intent=artist",
    },
    {
      authPath: "/signup/fan/credentials",
      callbackPath: "/signup/fan/onboarding?intent=fan",
    },
  ] as const) {
    test(`Google sign-in shows its logo and submits from ${authPath}`, async ({
      page,
    }) => {
      test.setTimeout(75_000);
      const corsHeaders = {
        "access-control-allow-credentials": "true",
        "access-control-allow-origin": webOrigin,
      };
      await page.route(`${apiOrigin}/v1/auth/capabilities`, async (route) => {
        await route.fulfill({ headers: corsHeaders, json: { google: true } });
      });
      await page.route(`${apiOrigin}/auth/sign-in/social`, async (route) => {
        if (route.request().method() !== "POST") {
          await route.continue();
          return;
        }
        await route.fulfill({
          headers: corsHeaders,
          json: { redirect: false, url: `${webOrigin}/oauth-test` },
        });
      });
      await gotoWithViteRetry(page, authPath);
      const googleButton = page.getByRole("button", {
        name: "Continue with Google",
      });
      await expect(googleButton).toBeVisible({ timeout: 60_000 });
      await expect(googleButton.locator("svg")).toBeVisible();
      const socialRequest = page.waitForRequest(
        (request) =>
          request.url() === `${apiOrigin}/auth/sign-in/social` &&
          request.method() === "POST"
      );
      await googleButton.click();
      const request = await socialRequest;
      const payload = request.postDataJSON();
      expect(payload.provider).toBe("google");
      expect(payload.callbackURL).toBe(`${webOrigin}${callbackPath}`);
      expect(payload.newUserCallbackURL).toBe(`${webOrigin}${callbackPath}`);
      expect(new URL(page.url()).pathname).toBe(authPath);
    });
  }

  for (const accountType of ["artist", "fan"] as const) {
    test(`signed-in ${accountType} can choose their signup path`, async ({
      context,
      page,
    }) => {
      test.setTimeout(75_000);

      await context.addCookies([
        {
          domain: cookieDomain,
          name: "soundkit_test_session",
          path: "/",
          value: accountType === "artist" ? "incomplete" : "fan_incomplete",
        },
      ]);
      await gotoWithViteRetry(page, "/signup");
      await expect(
        page.getByRole("heading", { name: "Choose Your Path" })
      ).toBeVisible({ timeout: 60_000 });
      await page
        .getByRole("button", {
          name:
            accountType === "artist" ? "Continue as Artist" : "Continue as Fan",
        })
        .click();
      await expect(page).toHaveURL(
        new RegExp(`/signup/${accountType}/onboarding$`)
      );
    });
  }

  test.beforeEach(async ({ context }, testInfo) => {
    const testId = `${testInfo.testId}-${testInfo.project.name}-${testInfo.retry}`;

    await context.route("**/*", async (route) => {
      const request = route.request(),
        requestUrl = new URL(request.url());

      if (requestUrl.origin !== apiOrigin) {
        await route.continue();
        return;
      }

      await route.continue({
        headers: {
          ...request.headers(),
          "x-soundkit-test-id": testId,
        },
      });
    });
  });

  test("artist messages stay synchronized across full and floating chat", async ({
    context,
    page,
  }) => {
    test.setTimeout(90_000);

    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "complete",
      },
    ]);

    await gotoWithViteRetry(
      page,
      "/dashboard/messages?conversationId=mock-conversation-rhythm"
    );
    await expect(
      page.getByText("Your latest verse is sounding great.")
    ).toBeVisible({ timeout: 60_000 });

    await gotoWithViteRetry(page, "/");
    await expect(
      page.getByRole("button", { name: "Open artist chat" })
    ).toBeVisible({ timeout: 60_000 });
    await page.getByRole("button", { name: "Open navigation menu" }).click();
    await expect(
      page.getByRole("menuitem", { name: "Dashboard" })
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Open artist chat" }).click();
    await expect(page.getByText("Messages").last()).toBeVisible();
    await page
      .getByRole("button", { name: /MC Rhythm/ })
      .last()
      .click();
    await expect(
      page.getByText("Let’s sync on the hook when you have a minute.")
    ).toBeVisible();

    await page.getByTitle("Enlarge to full messages page").click();
    await expect(page).toHaveURL(/\/dashboard\/messages/);
    await expect(
      page.getByText("I left a third note in the thread.")
    ).toBeVisible();
  });

  test("battle chat shares global presence status", async ({
    context,
    page,
  }) => {
    test.setTimeout(90_000);

    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "nonparticipant",
      },
    ]);

    await gotoWithViteRetry(page, "/live/battles/battle-waiting-artist");
    await expect(page.getByText("Waiting Room Chat")).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.getByLabel("MC Rhythm is online")).toBeVisible({
      timeout: 60_000,
    });
  });

  test("playback uses the responsive player presentation", async ({ page }) => {
    test.setTimeout(90_000);

    await gotoWithViteRetry(page, "/tracks/track_summer_nights");
    await page.getByRole("button", { exact: true, name: "Play" }).click();

    const playerButtonName =
      (page.viewportSize()?.width ?? 0) < 768
        ? "Expand player"
        : "Minimize player";
    await expect(
      page.getByRole("button", { name: playerButtonName })
    ).toBeVisible({ timeout: 60_000 });
  });

  test("fan can browse discovery, playback, pricing, and signup surfaces", async ({
    page,
  }) => {
    test.setTimeout(75_000);

    await gotoWithViteRetry(page, "/");
    await expect(
      page.getByRole("heading", {
        name: "Direct-to-fan music streaming, live beat battles, and listening parties",
      })
    ).toBeVisible();
    await expect(
      page.getByText(/showing app-wide totals/i).first()
    ).toBeVisible();
    await expect(page.getByTestId("explore-header")).toHaveCSS("z-index", "40");

    await gotoWithViteRetry(page, "/tracks");
    await expect(
      page.getByRole("heading", { name: "Top Songs" })
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /summer nights/i }).first()
    ).toBeVisible();

    await gotoWithViteRetry(page, "/pricing");
    await expect(page.getByText(/Premium|artist|fan/i).first()).toBeVisible();

    // Signup is credentials-first: the role chooser only appears after a
    // visitor creates credentials, so an anonymous /signup shows the form.
    await gotoWithViteRetry(page, "/signup");
    await expect(
      page.getByRole("heading", { name: /join soundkit/i })
    ).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Email" })).toBeVisible();
    await expect(page.getByText("I'm a Fan")).toBeHidden();

    await gotoWithViteRetry(page, "/signup/artist/credentials");
    await expect(
      page.getByRole("heading", { name: /create artist account/i })
    ).toBeVisible();

    await gotoWithViteRetry(page, "/signup/fan/credentials");
    await expect(
      page.getByRole("heading", { name: /create fan account/i })
    ).toBeVisible();
  });

  test("Explore keeps rails contained and applies real map scopes", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await gotoWithViteRetry(
      page,
      "/?regionType=global&region=all&mapScope=global"
    );

    await expect(
      page.getByRole("heading", { exact: true, name: "Top Songs On SoundKit" })
    ).toBeVisible();
    await expect(page.getByTestId("explore-map")).toBeVisible();
    await expect(page.getByTestId("explore-page")).toHaveAttribute(
      "data-hydrated",
      "true",
      { timeout: 60_000 }
    );

    const hasPageOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(hasPageOverflow).toBe(false);

    const firstRail = page.getByTestId("home-rail").first(),
      railSizes = await firstRail.evaluate((rail) => ({
        clientWidth: rail.clientWidth,
        scrollWidth: rail.scrollWidth,
      }));
    expect(railSizes.scrollWidth).toBeGreaterThanOrEqual(railSizes.clientWidth);

    if ((page.viewportSize()?.width ?? 0) < 1024) {
      await page.getByRole("combobox").first().click();
      await page.getByRole("option", { name: "Africa" }).click();
    } else {
      await page.getByRole("button", { exact: true, name: "Africa" }).click();
    }

    await expect(page).toHaveURL(/mapScope=africa/);
    await expect(
      page.getByRole("heading", { exact: true, name: "Top Songs in Africa" })
    ).toBeVisible();
  });

  test("artist profiles show owned media, features, and credits", async ({
    page,
  }) => {
    // On a cold dev server this is often the first load of the artist route;
    // vite's dependency-optimization reload loop can consume the default
    // 30s budget before the route finishes hydrating.
    test.setTimeout(90_000);

    await gotoWithViteRetry(page, "/artist/luna-eclipse");

    // Cold dev servers spend ~25-45s hydrating the first load of this route
    // (vite dependency discovery + on-demand module transforms), so the first
    // assertion gets a generous window inside the 90s test budget.
    await expect(
      page.getByRole("heading", { exact: true, name: "Luna Eclipse" })
    ).toBeVisible({ timeout: 60_000 });
    await expect(
      page.getByRole("heading", { exact: true, name: "Videos" })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { exact: true, name: "Also Featured On" })
    ).toBeVisible();
    await expect(page.getByText("City Lights").first()).toBeVisible();

    const trackGrid = page.getByTestId("artist-track-grid").first();
    await expect(trackGrid).toBeVisible();
    const isMobileViewport = (page.viewportSize()?.width ?? 0) < 768;
    await expect(trackGrid).toHaveClass(
      isMobileViewport ? /flex-wrap/ : /justify-start/
    );
    await expect(trackGrid.locator("article:visible")).toHaveCount(
      isMobileViewport ? 5 : 4
    );
    if (isMobileViewport) {
      const firstRowCardCount = await trackGrid
        .locator("article")
        .evaluateAll((cards) => {
          const [firstCard] = cards;
          if (!firstCard) {
            return 0;
          }

          const firstRowTop = firstCard.getBoundingClientRect().top;
          return cards.filter(
            (card) =>
              Math.abs(card.getBoundingClientRect().top - firstRowTop) < 1
          ).length;
        });
      expect(firstRowCardCount).toBe(3);
    }
    await page.getByRole("button", { name: "View all Tracks" }).click();
    await expect(page).toHaveURL(/#tracks$/);

    await page.getByRole("tab", { name: "Credits" }).click();
    await expect(page).toHaveURL(/#credits$/);
    await expect(
      page.getByRole("heading", { exact: true, name: "Credits" })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { exact: true, name: "Performance" })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { exact: true, name: "Songwriting" })
    ).toBeVisible();
    await expect(page.getByText("Songwriter")).toBeVisible();

    await page.getByRole("tab", { name: "Tracks" }).click();
    await expect(page).toHaveURL(/#tracks$/);
    await expect(
      page.getByRole("heading", { exact: true, name: "Also Featured On" })
    ).toBeVisible();
  });

  test("live surfaces render current battle discovery rails", async ({
    context,
    page,
  }) => {
    test.setTimeout(60_000);

    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "complete",
      },
    ]);

    await gotoWithViteRetry(page, "/live");
    await expect(page.getByRole("main")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Live on SoundKit" })
    ).toBeVisible();

    await gotoWithViteRetry(
      page,
      "/live/battles?regionType=north-america&region=us-arkansas"
    );
    await expect(page.getByRole("main")).toBeVisible();
    await expect(page.getByText(/battle/i).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Featured" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Live Now" })).toBeVisible();
    await expect(
      page.getByText("Artist Battle - Hip-Hop - BO5").first()
    ).toBeVisible();
    await expect(page.getByText("Hip-Hop • BO5", { exact: true })).toHaveCount(
      0
    );
    await expect(page.getByText("BO5").first()).toBeVisible();
    await expect(page.getByText(/Round 1\/5/).first()).toBeVisible();
    await expect(
      page.getByRole("heading", { exact: true, name: "Electronic" })
    ).toHaveCount(0);
    await expect(
      page.getByRole("heading", { exact: true, name: "Recent Replays" })
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Watch Replay" }).first()
    ).toHaveAttribute("href", "/videos/video_battle_replay");
    const battleEntryLink = page
      .locator('a[href="/live/battles/battle_west_coast_showdown"]')
      .filter({ hasText: /watch live|join waiting room/i })
      .first();
    await expect(battleEntryLink).toBeVisible();
    await expect(battleEntryLink).toHaveAttribute(
      "href",
      "/live/battles/battle_west_coast_showdown"
    );
    await gotoWithViteRetry(page, "/live/battles/battle_west_coast_showdown");
    await expect(
      page.getByRole("heading", { name: "Artist Battle - Hip-Hop" }).first()
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /vote dj nova/i })
    ).toBeVisible();
    await gotoWithViteRetry(page, "/live/battles/battle-completed-result");
    await expect(
      page.getByText("Battle ended before the first turn", { exact: true })
    ).toBeVisible();
    await expect(
      page.getByText(
        "No result was recorded because the first turn never opened."
      )
    ).toBeVisible();
    await gotoWithViteRetry(
      page,
      "/live/battles?regionType=north-america&region=us-arkansas"
    );
    await expect(
      page.getByRole("heading", { exact: true, name: "Upcoming" })
    ).toBeVisible();
    await expect(
      page.getByText("Artist Battle - Hip-Hop - BO3").first()
    ).toBeVisible();
    await expect(page.getByText("Luna Eclipse").first()).toBeVisible();
    await expect(page.getByText("Neon Pulse").first()).toBeVisible();
    await expect(page).toHaveURL(/region=us-arkansas/);
    if ((page.viewportSize()?.width ?? 0) >= 1024) {
      await expect(page.getByRole("combobox")).toHaveCount(4);
    }
    await gotoWithViteRetry(
      page,
      "/live/battles/upcoming?regionType=north-america&region=us-arkansas"
    );
    await expect(
      page.getByRole("heading", { name: "Upcoming Battles" })
    ).toBeVisible();
    await expect(
      page.getByText("Artist Battle - Hip-Hop - BO3").first()
    ).toBeVisible();

    await gotoWithViteRetry(
      page,
      "/live/battles?regionType=north-america&region=us-arkansas"
    );
    const battlesHeading = page
      .getByRole("heading", { exact: true, name: "Live Battles" })
      .nth(1);
    await expect(battlesHeading).toBeVisible();
    const battlesContentX = await battlesHeading.evaluate(
      (element) => element.getBoundingClientRect().x
    );

    await gotoWithViteRetry(
      page,
      "/live/parties?regionType=north-america&region=us-arkansas"
    );
    await expect(page.getByRole("main")).toBeVisible();
    await expect(page.getByText(/part/i).first()).toBeVisible();
    await expect(
      page.getByText("No listening parties are live right now.")
    ).toHaveCount(1);
    await expect(page).toHaveURL(/region=us-arkansas/);
    await expect(
      page.getByRole("combobox", { name: "Filter live events by status" })
    ).toHaveCount(0);
    if ((page.viewportSize()?.width ?? 0) >= 1024) {
      await expect(page.getByRole("combobox")).toHaveCount(4);
    }
    await expect(
      page.getByRole("heading", {
        exact: true,
        name: "Listening Parties",
      })
    ).toBeVisible();
    const partiesHeading = page.getByRole("heading", {
      exact: true,
      name: "Listening Parties",
    });
    const partiesContentX = await partiesHeading.evaluate(
      (element) => element.getBoundingClientRect().x
    );
    expect(Math.abs(battlesContentX - partiesContentX)).toBeLessThan(2);

    await gotoWithViteRetry(page, "/live/parties");
    await expect(
      page.getByRole("heading", { exact: true, name: "Listening Parties" })
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Featured" })).toBeVisible();

    await gotoWithViteRetry(page, "/live/streams");
    await expect(
      page.getByRole("heading", { exact: true, name: "Creator Streams" }).nth(1)
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Featured" })).toBeVisible();
    await expect(
      page.getByRole("combobox", { name: "Filter live events by status" })
    ).toHaveCount(0);
    if ((page.viewportSize()?.width ?? 0) >= 1024) {
      await expect(page.getByRole("combobox")).toHaveCount(4);
    }
  });

  test("notification actions reconcile the bell, list, and unread count", async ({
    context,
    page,
  }) => {
    test.setTimeout(60_000);

    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "complete",
      },
    ]);

    await gotoWithViteRetry(page, "/dashboard/live/battles");
    const notificationsButton = page.getByRole("button", {
      name: "Notifications",
    });
    await expect(notificationsButton).toBeVisible({ timeout: 60_000 });
    await notificationsButton.click();
    await expect(page.getByText("New battle invitation")).toBeVisible({
      timeout: 60_000,
    });
    await expect(
      page.getByRole("button", { name: "Mark all read" })
    ).toBeVisible();

    await page.getByRole("button", { name: "Mark all read" }).click();
    await expect(
      page.getByRole("button", { name: "Mark all read" })
    ).toHaveCount(0);
    await expect(page.getByText("New battle invitation")).toBeVisible();

    await page.getByRole("button", { name: "Clear all" }).click();
    await expect(page.getByText("No notifications yet.")).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.getByRole("button", { name: "Clear all" })).toHaveCount(
      0
    );

    await page.reload({ waitUntil: "domcontentloaded" });
    await notificationsButton.click();
    await expect(page.getByText("No notifications yet.")).toBeVisible({
      timeout: 60_000,
    });
  });

  test("failed notification actions restore authoritative state", async ({
    context,
    page,
  }) => {
    test.setTimeout(60_000);

    await context.setExtraHTTPHeaders({
      "x-soundkit-fail-notification-action": "read-all",
    });
    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "complete",
      },
    ]);

    await gotoWithViteRetry(page, "/dashboard/live/battles");
    await page.getByRole("button", { name: "Notifications" }).click();
    await expect(page.getByText("New battle invitation")).toBeVisible({
      timeout: 60_000,
    });
    await page.getByRole("button", { name: "Mark all read" }).click();

    // The fixture rejects the write. The collection must re-read the server
    // state instead of leaving the optimistic all-read state on screen.
    await expect(
      page.getByRole("button", { name: "Mark all read" })
    ).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText("New battle invitation")).toBeVisible();
  });

  test("battle chat uses the shared presence source", async ({
    context,
    page,
  }) => {
    test.setTimeout(60_000);

    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "nonparticipant",
      },
    ]);

    await gotoWithViteRetry(page, "/live/battles/battle-waiting-artist");
    await expect(page.getByText("Waiting Room Chat")).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.getByLabel("MC Rhythm is online")).toBeVisible({
      timeout: 60_000,
    });
  });

  test("communities ask before joining and support member chat", async ({
    context,
    page,
  }) => {
    test.setTimeout(90_000);

    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "complete",
      },
    ]);

    await gotoWithViteRetry(page, "/communities/community_luna");
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText("Join Luna Eclipse Circle?")).toBeVisible({
      timeout: 60_000,
    });
    await page.getByRole("button", { name: "Join for free" }).click();
    await expect(page.getByRole("dialog")).toBeHidden({ timeout: 60_000 });
    await expect(
      page.getByRole("heading", { exact: true, name: "Luna Eclipse Circle" })
    ).toBeVisible({ timeout: 60_000 });

    // Notification settings live behind a toggle in the channel strip on
    // narrow viewports; desktop shows them inline.
    const settingsToggle = page.getByRole("button", {
      name: "Community notification settings",
    });
    if (await settingsToggle.isVisible()) {
      await settingsToggle.click();
    }
    await expect(
      page.getByRole("switch", { name: "Receive creator post notifications" })
    ).toBeVisible();

    const message = page.getByLabel("Message Luna Eclipse Circle");
    await message.fill("Hello from the community.");
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.getByText("Hello from the community.")).toBeVisible();

    await page.getByRole("button", { name: "updates" }).click();
    await page.getByLabel("Write a community update").fill("New release notes");
    await page.getByRole("button", { name: "Post update" }).click();
    await expect(page.getByText("New release notes")).toBeVisible();
  });

  test("track management stays in the three-dot actions", async ({
    context,
    page,
  }) => {
    test.setTimeout(90_000);

    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "complete",
      },
    ]);

    await gotoWithViteRetry(page, "/dashboard/tracks");
    await expect(
      page.getByRole("heading", { exact: true, name: "Tracks" })
    ).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText("Edit Track", { exact: true })).toHaveCount(0);
    await expect(
      page.locator('a[href*="/dashboard/tracks/"][href$="/edit"]')
    ).toHaveCount(0);

    await page
      .getByRole("button", { name: "Actions for Summer Nights" })
      .click();
    await expect(
      page.getByRole("menuitem", { name: "Edit track details" })
    ).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: "Manage audio files" })
    ).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: "Retry media processing" })
    ).toBeVisible();
    await page.getByRole("menuitem", { name: "Edit track details" }).click();
    await expect(
      page.getByRole("heading", { name: "Edit track details" })
    ).toBeVisible();
    await page.getByLabel("Track name").focus();
    await page
      .getByRole("button", {
        includeHidden: true,
        name: "Actions for Summer Nights",
      })
      .focus();
    await expect(page.getByLabel("Track name")).toBeFocused();
    await expect(page.getByLabel("Track name")).toHaveValue("Summer Nights");
    await expect(page.getByLabel("Visibility")).toBeVisible();
    await expect(page.getByLabel("Allow downloads")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("dialog", { name: "Edit track details" })
    ).toHaveCount(0);
    await expect(page.locator("body")).toHaveCSS("pointer-events", "auto");

    await page
      .getByRole("button", { name: "Actions for Summer Nights" })
      .click();
    await page.getByRole("menuitem", { name: "Manage audio files" }).click();
    await expect(
      page.getByRole("heading", { name: "Manage audio files" })
    ).toBeVisible();

    await page.keyboard.press("Escape");
    await gotoWithViteRetry(page, "/dashboard/tracks/track_summer_nights/edit");
    await expect(page).toHaveURL(/\/dashboard\/tracks\/track_summer_nights$/);
  });

  test("videos route renders URL-backed filters without crashing", async ({
    page,
  }) => {
    await gotoWithViteRetry(
      page,
      "/videos?regionType=global&region=all&genre=hip-hop&sort=views-desc"
    );

    await expect(
      page.getByRole("heading", { name: "Music Videos" })
    ).toBeVisible();
    await expect(page.getByText("Featured Videos")).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Genre" })).toBeVisible();
    await expect(
      page.getByRole("heading", { exact: true, name: "Country" })
    ).toHaveCount(0);
  });

  test("creator video titles open first-party analytics", async ({
    context,
    page,
  }) => {
    test.setTimeout(90_000);

    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "complete",
      },
    ]);

    await gotoWithViteRetry(page, "/dashboard/videos");
    await page
      .getByRole("link", { exact: true, name: "Midnight Vibes" })
      .click();

    await expect(page).toHaveURL(
      /\/dashboard\/videos\/video_midnight_vibes_mv$/
    );
    await expect(
      page.getByRole("heading", { exact: true, name: "Midnight Vibes" })
    ).toBeVisible();
    await expect(page.getByText("Views over time")).toBeVisible();
    await expect(page.getByText("Arkansas, USA")).toBeVisible();
  });

  test("external video analytics explains unavailable playback milestones", async ({
    context,
    page,
  }) => {
    const analyticsRequests = [];
    page.on("request", (request) => {
      if (
        request.url().includes("/v1/videos/video_all_votes_matter/analytics")
      ) {
        analyticsRequests.push(request.url());
      }
    });

    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "complete",
      },
    ]);

    await gotoWithViteRetry(page, "/dashboard/videos");
    await page
      .getByRole("link", { exact: true, name: "All Votes Matter" })
      .click();

    await expect(page).toHaveURL(
      /\/dashboard\/videos\/video_all_votes_matter$/
    );
    await expect(
      page.getByRole("heading", { exact: true, name: "All Votes Matter" })
    ).toBeVisible();
    await expect(page.getByText("External source analytics")).toBeVisible();
    await expect(
      page.getByText(
        /external players do not send reliable playback milestones/i
      )
    ).toBeVisible();
    await expect
      .poll(() => analyticsRequests.length, {
        message: "external videos should not request first-party analytics",
      })
      .toBe(0);
  });

  test("hosted video analytics exposes a retryable failure", async ({
    context,
    page,
  }) => {
    test.setTimeout(90_000);

    let shouldFail = true;
    await page.route(
      "**/v1/videos/video_midnight_vibes_mv/analytics*",
      async (route) => {
        if (!shouldFail) {
          await route.continue();
          return;
        }

        await route.fulfill({
          body: JSON.stringify({
            code: "service_unavailable",
            message: "Analytics backend is warming up.",
          }),
          contentType: "application/json",
          status: 503,
        });
      }
    );

    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "complete",
      },
    ]);

    await gotoWithViteRetry(page, "/dashboard/videos");
    await page
      .getByRole("link", { exact: true, name: "Midnight Vibes" })
      .click();

    await expect(
      page.getByText("Analytics are temporarily unavailable.")
    ).toBeVisible();
    await expect(
      page.getByText("Analytics backend is warming up.")
    ).toBeVisible();

    shouldFail = false;
    await page.getByRole("button", { name: "Retry analytics" }).click();
    await expect(page.getByText("Arkansas, USA")).toBeVisible();
  });

  test("explore collection routes support shared all-results views", async ({
    page,
  }) => {
    await gotoWithViteRetry(page, "/tracks?view=all");
    await expect(
      page.getByRole("heading", { name: "All Songs" })
    ).toBeVisible();

    await gotoWithViteRetry(page, "/videos?view=all");
    await expect(
      page.getByRole("heading", { name: "All Videos" })
    ).toBeVisible();

    await gotoWithViteRetry(page, "/projects?view=all");
    await expect(
      page.getByRole("heading", { name: "All Projects" })
    ).toBeVisible();
  });

  test("public projects load cards and project details", async ({ page }) => {
    test.setTimeout(90_000);

    await gotoWithViteRetry(
      page,
      "/projects?region=all&regionType=north-america&view=all"
    );
    await expect(
      page.getByRole("heading", { name: "All Projects" })
    ).toBeVisible();
    await expect(
      page.getByRole("link", { exact: true, name: "After Dark" })
    ).toBeVisible({ timeout: 60_000 });

    await page.getByRole("link", { exact: true, name: "After Dark" }).click();
    await expect(
      page.getByRole("heading", { exact: true, name: "After Dark" })
    ).toBeVisible();
    await expect(page.getByText("Tracklist (2 Songs)")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Stream Summer Nights" })
    ).toBeVisible();
  });

  test("project workspaces can add existing uploads by collection", async ({
    context,
    page,
  }) => {
    test.setTimeout(90_000);

    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "complete",
      },
    ]);

    await gotoWithViteRetry(page, "/dashboard/projects/project_after_dark");
    await expect(page.getByText("Project Files", { exact: true })).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.getByText("From your uploads")).toBeVisible({
      timeout: 60_000,
    });
    await expect(
      page.getByRole("button", { name: /Battle Ready/ })
    ).toBeVisible();

    await page.getByRole("tab", { name: "Add Concept" }).click();
    await page.getByRole("button", { name: /Battle Ready/ }).click();
    await page.getByRole("button", { name: "Add selected concept" }).click();
    await expect(page.getByText("Project updated").last()).toBeVisible();

    await page.getByRole("tab", { name: "Add Beat" }).click();
    await expect(
      page.getByRole("button", { name: /After Hours/ })
    ).toBeVisible();
    await page.getByRole("button", { name: /After Hours/ }).click();
    await page.getByRole("button", { name: "Add selected beat" }).click();
    await expect(page.getByText("Project updated").last()).toBeVisible();

    await page.getByRole("tab", { name: "Add Master" }).click();
    await expect(
      page.getByRole("button", { name: /City Lights/ })
    ).toBeVisible();
    await page.getByRole("button", { name: /City Lights/ }).click();
    await page.getByRole("button", { name: /Battle Ready/ }).click();
    await page.getByRole("button", { name: "Add selected master" }).click();
    await expect(page.getByText("Project updated").last()).toBeVisible();
    await expect(
      page.getByText("City Lights", { exact: true }).first()
    ).toBeVisible();
    await expect(
      page.getByText("Battle Ready", { exact: true }).first()
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Choose File" })
    ).toBeVisible();
  });

  test("incoming battle invitations create upcoming battles", async ({
    context,
    page,
  }) => {
    test.setTimeout(120_000);

    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "complete",
      },
    ]);

    await gotoWithViteRetry(page, "/dashboard/live/battles");
    await expect(page.getByRole("button", { name: "Confirm" })).toBeVisible({
      timeout: 60_000,
    });
    await page.getByRole("button", { name: "Confirm" }).click();
    await expect(
      page.getByText("Challenge Accepted", { exact: true })
    ).toBeVisible();
    await expect(page.getByText("Request update failed")).toHaveCount(0);
    await expect(page.getByText("scheduled", { exact: true })).toHaveCount(2);
  });

  test("creator live dashboards expose separate battle party and stream setup", async ({
    context,
    page,
  }) => {
    // The dashboard shell and live route are code-split; on a cold Vite server,
    // dependency discovery can take longer than the suite's default timeout.
    test.setTimeout(90_000);

    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "complete",
      },
    ]);

    await gotoWithViteRetry(page, "/dashboard/live/battles");

    await expect(
      page.getByText(/Battle Requests & Challenges/i).first()
    ).toBeVisible({ timeout: 60_000 });
    await expect(
      page.getByText(/Review incoming challenge requests/i)
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Enter Artist Room" }).first()
    ).toBeVisible();
    await page.getByRole("link", { name: "Enter Artist Room" }).first().click();
    await expect(page).toHaveURL(
      /\/dashboard\/live\/battles\/join\/battle-waiting-artist\/artistview$/
    );
    await expect(
      page.getByText("Artist Battle Waiting Room", { exact: true })
    ).toBeVisible();
    await expect(page.getByText("Battle Chat", { exact: true })).toBeVisible();

    await gotoWithViteRetry(page, "/dashboard/live/battles");
    await page.getByRole("tab", { name: /outgoing/i }).click();
    await expect(page.getByText("To: @accepted-artist")).toHaveCount(0);
    await expect(page.getByText("To: @stale-artist")).toBeVisible();
    await page.getByRole("button", { name: "Clear" }).click();
    await expect(page.getByText("To: @stale-artist")).toHaveCount(0);

    await page.getByLabel("Opponent").fill("@new-opponent");
    await expect(
      page.getByText("@new-opponent", { exact: false })
    ).toBeVisible();
    await page.getByLabel("Date").fill("2026-09-30");
    await page.getByLabel("Time").fill("20:00");
    await page.getByRole("button", { name: "Send Battle Request" }).click();
    await expect(page.getByText("To: @new-opponent")).toBeVisible();
    await page
      .getByRole("button", {
        name: "More actions for Artist Battle - Hip-Hop",
      })
      .first()
      .click();
    await expect(
      page.getByRole("menuitem", { name: "Share upcoming battle" })
    ).toBeVisible();
    await page.keyboard.press("Escape");

    await gotoWithViteRetry(page, "/dashboard/live/my-kit");
    await expect(
      page.getByRole("heading", { name: "My Battle Kits" })
    ).toBeVisible();
    await page.getByRole("button", { name: "Create Kit" }).click();
    await page.getByLabel("Battle Kit name").fill("Regression Kit");
    await page.getByRole("button", { name: "Add main" }).nth(0).click();
    await page.getByRole("button", { name: "Add main" }).nth(0).click();
    await page.getByRole("button", { name: "Add main" }).nth(0).click();
    await page.getByRole("button", { name: "TB" }).last().click();
    await page.getByRole("button", { name: "Save Kit" }).click();
    await expect(page.getByText("Regression Kit")).toBeVisible();
    await page.getByRole("link", { name: "Use Kit" }).click();
    await expect(page).toHaveURL(/\/dashboard\/live\/battles/);
    await expect(
      page.getByText(/Regression Kit will be ready when you enter/i)
    ).toBeVisible();

    await gotoWithViteRetry(page, "/dashboard/live/parties");
    await expect(
      page.getByRole("heading", { name: /Live.*Parties/i })
    ).toBeVisible();
    await expect(
      page.getByText(/party chat can reference timestamps/i)
    ).toBeVisible();
    await expect(page.getByText("RealtimeKit Defaults")).toBeVisible();

    await gotoWithViteRetry(page, "/dashboard/live/streams");
    await expect(
      page.getByRole("heading", { name: "Live Streams" })
    ).toBeVisible();
    await expect(page.getByText("Create Stream")).toBeVisible();
    await expect(
      page.getByText("SoundKit keeps your room, chat, and viewers in sync.")
    ).toBeVisible();
  });

  test("artist setup guide stays inside the floating navigation", async ({
    context,
    page,
  }) => {
    test.setTimeout(90_000);

    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "setup-incomplete",
      },
    ]);

    await gotoWithViteRetry(page, "/dashboard");
    await expect(page.getByText("Artist setup")).toBeVisible({
      timeout: 60_000,
    });
    await expect(
      page.getByRole("button", { name: /Open setup guide/ })
    ).toBeVisible();
    await expect(
      page
        .getByRole("button", { name: "Open artist chat" })
        .getByLabel("3 unread messages")
    ).toBeVisible();
    await expect(page.getByText("Publish an Open Verse")).toHaveCount(0);

    await page
      .getByRole("button", {
        name: /Explore what.s next.*Keep building beyond the essentials/i,
      })
      .click();
    await expect(page.getByText("Publish an Open Verse")).toBeVisible();

    await page.getByRole("button", { name: "Minimize setup guide" }).click();
    await expect(page.getByText("Artist setup")).toHaveCount(0);
    await expect(page.getByText("Publish an Open Verse")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /Open setup guide/ })
    ).toBeVisible();

    await page.getByRole("button", { name: /Open setup guide/ }).click();
    await expect(page.getByText("Artist setup")).toBeVisible();

    await page.getByRole("button", { name: "Hide setup guide" }).click();
    await expect(page.getByText("Artist setup")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /Open setup guide/ })
    ).toBeVisible();

    await page.getByRole("button", { name: /Open setup guide/ }).click();
    await expect(page.getByText("Artist setup")).toBeVisible();

    await gotoWithViteRetry(page, "/dashboard/career/payments");
    await expect(
      page.getByRole("button", { name: /Open setup guide/ })
    ).toBeVisible();
    // The payments grid keeps settling its layout for several seconds after
    // hydration on slower runners, leaving this button mid-animation and
    // intermittently covered by the grid for Playwright's hit-testing. The
    // open/close behavior itself is already verified with full actionability
    // in the dashboard phases above and by the chromium project — this step
    // only needs to prove the guide also opens from the payments page.
    await page
      .getByRole("button", { name: "Open setup guide" })
      .click({ force: true });
    await expect(page.getByText("Artist setup")).toBeVisible();
  });

  test("completed artist setup does not render a floating guide", async ({
    context,
    page,
  }) => {
    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "complete",
      },
    ]);

    await gotoWithViteRetry(page, "/dashboard");
    await expect(page.getByText("Artist setup")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /Open setup guide/ })
    ).toHaveCount(0);
  });

  test("artist setup guide reflects completed payout onboarding", async ({
    context,
    page,
  }) => {
    test.setTimeout(90_000);

    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "setup-monetization-complete",
      },
    ]);

    await gotoWithViteRetry(page, "/dashboard");
    await expect(page.getByText("Monetization is ready")).toBeVisible({
      timeout: 60_000,
    });
    await gotoWithViteRetry(page, "/dashboard/career/payments");
    await expect(page.getByText(/Bank Account Connected/)).toBeVisible({
      timeout: 60_000,
    });
  });

  test("live room detail pages expose chat, lyrics, and battle voting", async ({
    page,
  }) => {
    test.setTimeout(60_000);

    await gotoWithViteRetry(page, "/live/parties/single-album-party");
    await expect(
      page.getByRole("heading", { name: /single album spotlight/i }).first()
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/lyrics/i).first()).toBeVisible();
    await expect(page.getByText(/this room is synced/i).first()).toBeVisible();

    await gotoWithViteRetry(page, "/live/battles/battle-1");
    await expect(
      page.getByRole("heading", { name: /artist battle - hip-hop/i })
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /vote dj nova/i })
    ).toBeVisible();
    await expect(page.getByText(/muted until turn/i)).toBeVisible();
    await expect(page.getByText("BattleBot Control")).toBeVisible();

    await gotoWithViteRetry(page, "/live/streams/stream-1");
    await expect(
      page.getByRole("heading", {
        name: /beat making from the first drum hit/i,
      })
    ).toBeVisible();
    await expect(page.getByRole("tab", { name: "About" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Music" })).toBeVisible();
    await expect(page.getByText(/soundkit premium required/i)).toBeVisible();

    // Verify video detail route chat collapse & expand
    await gotoWithViteRetry(page, "/videos/video-1");
    await expect(page.getByText("Comments & Chat").first()).toBeVisible();
    await page.getByTitle("Collapse Chat").click();
    await expect(page.getByText("Comments & Chat")).toBeHidden();
    const expandVideoChat = page.getByRole("button", {
      name: /(expand chat|open live chat)/i,
    });
    await expect(expandVideoChat).toBeVisible();
    await expandVideoChat.click();
    await expect(page.getByText("Comments & Chat").first()).toBeVisible();

    // Verify Live Index retains standard layout & hero
    await gotoWithViteRetry(page, "/live");
    await expect(
      page.getByRole("heading", { name: /the pulse of soundkit/i })
    ).toBeVisible();
  });

  test("video comments support mentions and nested replies", async ({
    context,
    page,
  }) => {
    test.setTimeout(60_000);

    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "complete",
      },
    ]);

    await gotoWithViteRetry(page, "/videos/video-1");
    await expect(page.getByText("Comments & Chat").first()).toBeVisible({
      timeout: 60_000,
    });
    const commentInput = page.getByRole("textbox", {
      name: "Write a comment",
    });
    await commentInput.fill("Great work @mu");
    await expect(
      page.getByRole("button", { name: /Music Fan\s*@musicfan99/i })
    ).toBeVisible();
    await page
      .getByRole("button", { name: /Music Fan\s*@musicfan99/i })
      .click();
    await expect(commentInput).toHaveValue("Great work @musicfan99 ");
    await commentInput.fill("Great work @musicfan99");
    await commentInput.press("Enter");
    await expect(page.getByText("Great work @musicfan99")).toBeVisible();

    await page.getByRole("button", { name: "Reply" }).first().click();
    const replyInput = page.getByRole("textbox", { name: "Write a reply" });
    await expect(page.getByText(/Replying to/)).toBeVisible();
    await replyInput.fill("Thanks for listening!");
    await replyInput.press("Enter");
    await expect(page.getByText("Thanks for listening!")).toBeVisible();
  });

  test("completed battles stay visible but cannot be re-entered", async ({
    context,
    page,
  }) => {
    test.setTimeout(60_000);

    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "complete",
      },
    ]);

    await gotoWithViteRetry(page, "/live/battles/battle-completed-result");
    await expect(
      page.getByText("Battle ended before the first turn", { exact: true })
    ).toBeVisible({ timeout: 60_000 });
    await expect(
      page.getByText(
        "No result was recorded because the first turn never opened."
      )
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /choose next/i })
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Join Queue" })).toHaveCount(
      0
    );
    await expect(page.getByText("LIVE", { exact: true })).toHaveCount(0);

    await gotoWithViteRetry(page, "/dashboard/live/battles");
    await expect(page.getByText("Battle Feed & History")).toBeVisible({
      timeout: 60_000,
    });
    const completedBattleRow = page
      .getByText("Completed Artist Battle", { exact: true })
      .locator("xpath=../../..");
    await expect(
      completedBattleRow.getByRole("link", { name: "View Result" })
    ).toBeVisible({ timeout: 60_000 });
    await expect(
      completedBattleRow.getByRole("link", { name: "Enter Artist Room" })
    ).toHaveCount(0);
    await expect(
      completedBattleRow.getByRole("button", { name: /forfeit|cancel/i })
    ).toHaveCount(0);

    await gotoWithViteRetry(page, "/live/battles");
    await expect(page.getByText("Recent Replays")).toBeVisible();
    await expect(
      page.getByText("Completed Artist Battle", { exact: true })
    ).toHaveCount(0);
    await expect(page.getByText("DJ Nova vs MC Rhythm")).toBeVisible();

    await gotoWithViteRetry(
      page,
      "/dashboard/live/battles/join/battle-completed-result/artistview"
    );
    await expect(page).toHaveURL(/\/live\/battles\/battle-completed-result$/);
  });

  test("assigned artists are notified and routed to their live battle room", async ({
    context,
    page,
  }) => {
    test.setTimeout(60_000);

    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "participant",
      },
    ]);

    await gotoWithViteRetry(page, "/tracks");
    await expect(
      page.getByRole("heading", { name: "Your live battle is ready" })
    ).toBeVisible({ timeout: 60_000 });
    await page.getByRole("button", { name: /West Coast Showdown/ }).click();
    await expect(page).toHaveURL(
      /\/dashboard\/live\/battles\/join\/battle-west-coast-showdown\/artistview$/
    );
    await expect(
      page.getByText("Artist room", { exact: true }).first()
    ).toBeVisible();
  });

  test("non-participants fall back from direct artist-room URLs", async ({
    context,
    page,
  }) => {
    test.setTimeout(60_000);

    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "nonparticipant",
      },
    ]);

    await gotoWithViteRetry(
      page,
      "/dashboard/live/battles/join/battle-waiting-artist/artistview"
    );
    await expect(page).toHaveURL(/\/live\/battles\/battle-waiting-artist$/, {
      timeout: 60_000,
    });
  });

  test("artist listening parties use a private artist room", async ({
    context,
    page,
  }) => {
    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "complete",
      },
    ]);

    await gotoWithViteRetry(page, "/live/parties/single-album-party");
    if ((await page.getByText("Artist room", { exact: true }).count()) === 0) {
      await page.reload({ waitUntil: "domcontentloaded" });
    }
    await expect(page).toHaveURL(
      /\/dashboard\/live\/parties\/join\/single-album-party\/artistview$/
    );
    await expect(page.getByText("Artist room", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Repeat current track" })
    ).toBeVisible();
    await expect(page.getByText("Party Chat", { exact: true })).toBeVisible();
  });

  test("fans can join a battle queue without navigating away", async ({
    context,
    page,
  }) => {
    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "complete",
      },
    ]);

    await gotoWithViteRetry(page, "/live/battles/battle-west-coast-showdown");
    await expect(page.getByRole("button", { name: "Join Queue" })).toBeVisible({
      timeout: 60_000,
    });
    await page.getByRole("button", { name: "Join Queue" }).click();
    await expect(page.getByText("In Queue", { exact: true })).toBeVisible();
  });

  test("artist battle waiting rooms expose lineup controls", async ({
    context,
    page,
  }) => {
    test.setTimeout(60_000);

    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "complete",
      },
    ]);

    await page.addInitScript(() => {
      const { mediaDevices } = navigator;
      if (!mediaDevices) {
        return;
      }

      Object.defineProperty(mediaDevices, "getUserMedia", {
        configurable: true,
        value: async () => new MediaStream(),
      });
      Object.defineProperty(mediaDevices, "enumerateDevices", {
        configurable: true,
        value: async () => [
          {
            deviceId: "camera-1",
            groupId: "group-1",
            kind: "videoinput",
            label: "Built-in camera",
          },
          {
            deviceId: "microphone-1",
            groupId: "group-1",
            kind: "audioinput",
            label: "Built-in microphone",
          },
        ],
      });
    });

    await gotoWithViteRetry(page, "/live/battles/battle-waiting-artist");
    await expect(page).toHaveURL(
      /\/dashboard\/live\/battles\/join\/battle-waiting-artist\/artistview$/,
      { timeout: 60_000 }
    );
    await expect(page.getByText("Artist Battle Waiting Room")).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.getByText("Prepare your battle lineup")).toBeVisible();
    await expect(page.getByText("0/2 ready")).toBeVisible();
    await expect(
      page.getByText("#1 Complete Artist vs #7 MC Rhythm", { exact: true })
    ).toBeVisible();
    await expect(page.getByText("BattleBot", { exact: true })).toBeVisible();
    await expect(page.getByText("BOT", { exact: true })).toBeVisible();
    await expect(
      page.getByText("BOT", { exact: true }).locator("svg")
    ).toHaveCount(0);
    const botMessage = page.getByText(
      "The lobby is open. Waiting for both artists to check in and lock their Battle Kits.",
      { exact: true }
    );
    await expect(botMessage).toHaveClass(/text-white/);
    await expect(botMessage.locator("xpath=../..")).toHaveClass(
      /bg-purple-600/
    );
    await expect(botMessage.locator("xpath=../..")).not.toHaveClass(
      /border-l-2/
    );
    await expect(
      page.locator('img[alt="SoundKit branded battle backdrop"]')
    ).toHaveAttribute("src", /soundkit-default-banner/);
    await expect(
      page.locator('[data-slot="message-scroller-viewport"]')
    ).toHaveCSS("overflow-y", "auto");
    await expect(page.getByRole("button", { name: "Help" })).toBeVisible();
    await expect(
      page.getByText("Best of 3 · 3 rounds + tiebreaker")
    ).toBeVisible();
    await page.waitForTimeout(500);

    const battleKitSelect = page.getByRole("combobox", { name: "Battle Kit" });
    await expect(battleKitSelect).toBeVisible();
    await battleKitSelect.click();
    await expect(
      page.getByRole("option", { name: /BEST OF 3 Warmup Kit/i })
    ).toBeVisible();
    await page.getByRole("option", { name: /BEST OF 3 Warmup Kit/i }).click();
    await page.getByRole("button", { name: "Lock Kit" }).click();
    await expect(page.getByText("Kit locked", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Locked for battle" })
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Enable camera & mic" })
    ).toBeVisible();
    await page.getByRole("button", { name: "Enable camera & mic" }).click();
    await expect(
      page.getByRole("combobox", { name: "Battle camera" })
    ).toBeVisible();
    await expect(
      page.getByRole("combobox", { name: "Battle microphone" })
    ).toBeVisible();
    await page.getByRole("button", { name: "Save device setup" }).click();
    await expect(
      page.getByRole("button", { name: "Device setup saved" })
    ).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() =>
          window.localStorage.getItem("soundkit.battleMediaDevices.v1")
        )
      )
      .toContain('"videoDeviceId":"camera-1"');
    await expect(page.getByRole("button", { name: "I’m ready" })).toBeVisible();
    await page.getByRole("button", { name: "I’m ready" }).click();
    await expect(page.getByRole("button", { name: "Not ready" })).toBeVisible();
  });

  test("signup surfaces load without console errors", async ({ page }) => {
    test.setTimeout(75_000);

    const consoleErrors: string[] = [],
      httpErrors: string[] = [];

    page.on("console", (message) => {
      if (
        message.type() === "error" &&
        !message.text().startsWith("Failed to load resource:")
      ) {
        consoleErrors.push(message.text());
      }
    });
    page.on("pageerror", (error) => {
      consoleErrors.push(error.message);
    });
    page.on("response", (response) => {
      const responseUrl = new URL(response.url()),
        status = response.status(),
        isExpectedAnonymousApiResponse =
          responseUrl.origin === apiOrigin && status === 401;

      if (
        status >= 400 &&
        appOrigins.has(responseUrl.origin) &&
        !isExpectedAnonymousApiResponse
      ) {
        httpErrors.push(`${status} ${responseUrl.pathname}`);
      }
    });
    await gotoWithViteRetry(page, "/signup");
    await expect(
      page.getByRole("heading", { name: /join soundkit/i })
    ).toBeVisible();

    await expect(page.getByRole("textbox", { name: "Email" })).toBeVisible();

    await gotoWithViteRetry(page, "/signup/artist/credentials");
    await expect(
      page.getByRole("heading", { name: /create artist account/i })
    ).toBeVisible();

    await expect.poll(() => [...consoleErrors, ...httpErrors]).toEqual([]);
  });

  test("desktop sidebar uses text branding when expanded", async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== "chromium",
      "Expanded sidebar branding is only visible on desktop."
    );

    await page.goto("/tracks");
    await expect(page.locator("[data-soundkit-sidebar-wordmark]")).toHaveText(
      "SoundKit"
    );
    await expect(page.locator('img[src*="soundkit-wordmark.svg"]')).toHaveCount(
      0
    );
    await expect(page.locator('img[src*="soundkit-mark.svg"]')).toHaveCount(0);
  });
});

test.describe("signup onboarding guards", () => {
  test("authenticated incomplete artists resume onboarding from credentials", async ({
    context,
    page,
  }) => {
    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "incomplete",
      },
    ]);

    await gotoWithViteRetry(page, "/signup/artist/credentials");

    await expect(page).toHaveURL(/\/signup\/artist\/onboarding$/);
    await expect(
      page.getByRole("heading", { name: /set up your artist profile/i })
    ).toBeVisible();
  });

  test("completed users skip signup and go to the dashboard guard target", async ({
    context,
    page,
  }) => {
    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "complete",
      },
    ]);

    await gotoWithViteRetry(page, "/signup/artist/credentials");

    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("artist onboarding keeps choice cards easy to select", async ({
    context,
    page,
  }) => {
    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "incomplete",
      },
    ]);
    await page.addInitScript(() => {
      window.localStorage.setItem(
        "soundkit.artistOnboardingDraft.v1",
        JSON.stringify({
          city: "",
          country: "",
          locationQuery: "",
          primaryGenre: "",
          roles: ["musician"],
          selectedPlanCode: "soundkit_premium",
          stateValue: "",
          step: 2,
          username: "",
        })
      );
    });

    await gotoWithViteRetry(page, "/signup/artist/onboarding");
    await expect(page.locator("main")).toHaveAttribute(
      "data-onboarding-ready",
      "true",
      { timeout: 60_000 }
    );
    const independent = page.getByRole("radio", {
      name: /Independent \/ Indie-Controlled/u,
    });
    await expect(independent).toBeVisible();
    await expect(
      page.getByRole("radio", { name: /Major-Label Controlled/u })
    ).toBeVisible();
    await independent.click();
    await expect(independent).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
  });

  test("artist onboarding final step clearly compares plans", async ({
    context,
    page,
  }) => {
    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "incomplete",
      },
    ]);
    await page.addInitScript(() => {
      window.localStorage.setItem(
        "soundkit.artistOnboardingDraft.v1",
        JSON.stringify({
          city: "Little Rock",
          country: "United States",
          locationQuery: "Little Rock, AR, United States",
          primaryGenre: "hip-hop",
          roles: ["musician"],
          selectedPlanCode: "soundkit_premium",
          stateValue: "AR",
          step: 8,
          username: "artist_test",
        })
      );
    });

    await gotoWithViteRetry(page, "/signup/artist/onboarding");
    await expect(page.locator("main")).toHaveAttribute(
      "data-onboarding-ready",
      "true",
      { timeout: 60_000 }
    );
    await expect(
      page.getByRole("heading", { name: "Finish Your Artist Profile" })
    ).toBeVisible();
    await expect(page.getByText("1 artist account included")).toBeVisible();
    await expect(
      page.getByText("Everything in Free", { exact: true })
    ).toBeVisible();
    await expect(page.getByText("Creator Rewards eligibility")).toBeVisible();
    await expect(page.getByText("$14.99")).toBeVisible();
    await expect(page.getByText("Recommended", { exact: true })).toHaveCount(0);
    await expect(page.getByText(/Rights confirmation/u)).toBeVisible();

    await page.getByRole("button", { name: "Back" }).click();
    await expect(page.getByLabel("Spotify Artist URL")).toBeVisible();
    await page
      .getByRole("button", { name: /Optional profile details/u })
      .click();
    await expect(page.getByLabel("Instagram")).toBeVisible();
  });

  test("artist onboarding can finish later without losing progress", async ({
    context,
    page,
  }) => {
    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "incomplete",
      },
    ]);
    await gotoWithViteRetry(page, "/signup/artist/onboarding");
    await expect(page.locator("main")).toHaveAttribute(
      "data-onboarding-ready",
      "true",
      { timeout: 60_000 }
    );
    await page.getByRole("button", { name: "Exit setup" }).click();
    await expect(
      page.getByRole("heading", { name: "Leave setup?" })
    ).toBeVisible();
    await page.getByRole("button", { name: /Finish later/u }).click();
    await expect(page).toHaveURL(/\/(?:\?.*)?$/u);
    await expect
      .poll(() =>
        page.evaluate(() =>
          window.localStorage.getItem("soundkit.artistOnboardingDraft.v1")
        )
      )
      .not.toBeNull();
  });

  test("artist onboarding can discard progress and log out", async ({
    context,
    page,
  }) => {
    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "incomplete",
      },
    ]);
    await gotoWithViteRetry(page, "/signup/artist/onboarding");
    await expect(page.locator("main")).toHaveAttribute(
      "data-onboarding-ready",
      "true",
      { timeout: 60_000 }
    );
    await page.evaluate(() => {
      window.localStorage.setItem(
        "soundkit.artistOnboardingDraft.v1",
        JSON.stringify({
          city: "",
          country: "",
          locationQuery: "",
          primaryGenre: "",
          roles: ["musician"],
          selectedPlanCode: "soundkit_premium",
          stateValue: "",
          step: 2,
          username: "",
        })
      );
    });
    await page.getByRole("button", { name: "Exit setup" }).click();
    await page.getByRole("button", { name: /^Log out/u }).click();
    await expect(page).toHaveURL(/\/(?:\?.*)?$/u);
    await expect
      .poll(() =>
        page.evaluate(() =>
          window.localStorage.getItem("soundkit.artistOnboardingDraft.v1")
        )
      )
      .toBeNull();
  });

  test("artist onboarding restores the local draft after refresh", async ({
    context,
    page,
  }) => {
    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "incomplete",
      },
    ]);
    await page.addInitScript(() => {
      window.localStorage.setItem(
        "soundkit.artistOnboardingDraft.v1",
        JSON.stringify({
          city: "",
          locationQuery: "",
          primaryGenre: "",
          roles: ["musician"],
          selectedPlanCode: "soundkit_premium",
          stateValue: "",
          step: 3,
          username: "codex_resume",
        })
      );
    });

    await page.goto("/signup/artist/onboarding");
    await expect(page.getByLabel("Username")).toHaveValue("codex_resume");
    await expect(page.getByText("Username is available.")).toBeVisible();
  });

  test("artist onboarding accepts a manual location when Google is unavailable", async ({
    context,
    page,
  }) => {
    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "incomplete",
      },
    ]);
    await page.goto("/signup/artist/onboarding");
    await page.evaluate(() => {
      window.localStorage.setItem(
        "soundkit.artistOnboardingDraft.v1",
        JSON.stringify({
          city: "",
          country: "",
          locationQuery: "",
          primaryGenre: "",
          roles: ["musician"],
          selectedPlanCode: "soundkit_premium",
          stateValue: "",
          step: 5,
          username: "codex_location",
        })
      );
    });
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Where Do You Make Music?" })
    ).toBeVisible();

    await page.getByLabel("Location").fill("Little Rock, AR");
    await expect(
      page.getByText("Using the entered city and region.")
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
  });
});

test.describe("administration", () => {
  test("admin can inspect platform metrics and users", async ({
    context,
    page,
  }) => {
    test.setTimeout(90_000);
    await context.addCookies([
      {
        domain: cookieDomain,
        name: "soundkit_test_session",
        path: "/",
        value: "admin",
      },
    ]);

    await gotoWithViteRetry(page, "/dashboard/admin");

    await expect(page.getByRole("heading", { name: "Admin" })).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.getByText("Gross revenue")).toBeVisible();
    await expect(page.getByText("$125.00")).toBeVisible();

    await page.getByRole("tab", { name: "Users" }).click();
    const usersTable = page.getByRole("table");
    await expect(usersTable.getByText("cg@rocktownlabs.com")).toBeVisible();
    await expect(usersTable.getByText("artist@example.com")).toBeVisible();

    const genresTab = page.getByRole("tab", { name: "Genres" });
    await genresTab.focus();
    await page.keyboard.press("Enter");
    await expect(
      page.getByText("Genre Catalog", { exact: true })
    ).toBeVisible();
    await expect(page.getByLabel("Name")).toBeVisible();
    await expect(
      page.getByRole("columnheader", { name: "Projects" })
    ).toBeVisible();
    await expect(
      page.getByRole("columnheader", { name: "Battles" })
    ).toBeVisible();
    await expect(
      page.getByRole("columnheader", { name: "Open Verses" })
    ).toBeVisible();

    const regionsTab = page.getByRole("tab", { name: "Regions" });
    await regionsTab.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("Regional catalog coverage")).toBeVisible();
    await expect(page.getByText("United States")).toBeVisible();
    await expect(page.getByText("Arkansas")).toBeVisible();

    const openVersesTab = page.getByRole("tab", { name: "Open Verses" });
    await openVersesTab.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("Open Verse Catalog")).toBeVisible();
    if ((page.viewportSize()?.width ?? 0) >= 768) {
      const listingRow = page.getByRole("row", {
        name: /IYKYK open verse listing title/u,
      });
      await expect(listingRow).toBeVisible();
      await expect(listingRow.getByText("Legacy / incomplete")).toBeVisible();
    } else {
      await expect(
        page.getByText("IYKYK open verse listing title").first()
      ).toBeVisible();
      await expect(page.getByText("Legacy / incomplete").first()).toBeVisible();
    }
    await page
      .getByRole("button", {
        name: "Delete IYKYK open verse listing title",
      })
      .click();
    await expect(
      page.getByRole("heading", { name: "Delete this Open Verse?" })
    ).toBeVisible();
    await page.getByRole("button", { name: "Delete listing" }).click();
    await expect(page.getByText("Open Verse deleted")).toBeVisible();
  });
});
