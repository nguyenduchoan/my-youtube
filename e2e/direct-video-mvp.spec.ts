import { expect, test, type Page } from "@playwright/test";

const EXIT_PIN = "246810";
const WRONG_PIN = "000000";
const FAKE_VIDEO_ID = "FAKEvideo01";
const FAKE_VIDEO_TITLE = "Deterministic fake video";

async function fillPin(page: Page, pin: string): Promise<void> {
  await page.getByLabel("Exit code digit 1 of 6").fill(pin);
}

async function signInWithDevelopmentAccess(page: Page): Promise<void> {
  await page.goto("/auth/sign-in");
  await page
    .getByRole("button", { name: "Continue with local development access" })
    .click();
  await expect(page).toHaveURL(/\/parent\/settings\/security$/);
}

async function saveExitPin(page: Page): Promise<void> {
  await fillPin(page, EXIT_PIN);
  const responsePromise = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/admin/security/child-pin") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Save exit code" }).click();
  expect((await responsePromise).status()).toBe(200);
  await expect(page.getByText("Exit code saved.")).toBeVisible();
}

async function enterChildMode(page: Page): Promise<void> {
  const responsePromise = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/session/mode/child") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Enter child mode" }).click();
  expect((await responsePromise).status()).toBe(200);
  await expect(page).toHaveURL(/\/child$/);
}

async function openChildExit(page: Page): Promise<void> {
  await page.getByRole("link", { name: "Parent area" }).click();
  await expect(page).toHaveURL(/\/child\/exit$/);
}

async function exitChildMode(page: Page): Promise<void> {
  await openChildExit(page);
  await fillPin(page, EXIT_PIN);
  const responsePromise = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/session/mode/parent") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Return to parent mode" }).click();
  expect((await responsePromise).status()).toBe(200);
  await expect(page).toHaveURL(/\/parent\/settings\/security$/);
}

test("parent-approved direct video remains the only child-playable content", async ({
  page,
}) => {
  test.setTimeout(300_000);

  const networkUrls: string[] = [];
  page.on("request", (request) => {
    networkUrls.push(request.url());
  });
  await page.route("https://www.youtube.com/iframe_api", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: `
        window.YT = {
          Player: class {
            constructor(elementId, options) {
              const element = document.getElementById(elementId);
              element?.setAttribute("data-player-video-id", options.videoId);
            }
            destroy() {}
          }
        };
        window.onYouTubeIframeAPIReady?.();
      `,
    });
  });

  const signInResponse = await page.goto("/auth/sign-in");
  expect(signInResponse).not.toBeNull();
  const headers = signInResponse?.headers() ?? {};
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["content-security-policy"]).toContain("object-src 'none'");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");

  await page
    .getByRole("button", { name: "Continue with local development access" })
    .click();
  await expect(page).toHaveURL(/\/parent\/settings\/security$/);
  await saveExitPin(page);

  await page.goto("/parent/videos/new");
  const videoInput = page.getByLabel("YouTube video link or video ID");
  await videoInput.fill(FAKE_VIDEO_ID);
  await page.getByRole("button", { name: "Add for review" }).click();
  await expect(
    page.getByText(
      "Video added for review. It is pending and not visible in the child library.",
    ),
  ).toBeVisible();

  await videoInput.fill(FAKE_VIDEO_ID);
  await page.getByRole("button", { name: "Add for review" }).click();
  await expect(page.getByText("This video is already waiting for review.")).toBeVisible();

  await page.goto("/parent/settings/security");
  await enterChildMode(page);
  await expect(page.getByRole("heading", { name: "No videos are ready yet" })).toBeVisible();
  await expect(page.getByText(FAKE_VIDEO_TITLE)).toHaveCount(0);
  await exitChildMode(page);

  await page.goto("/parent/review");
  const reviewCard = page.locator("article").filter({ hasText: FAKE_VIDEO_TITLE });
  await expect(reviewCard).toBeVisible();
  const approveResponsePromise = page.waitForResponse(
    (response) =>
      /\/api\/parent\/reviews\/[^/]+$/.test(new URL(response.url()).pathname) &&
      response.request().method() === "POST",
  );
  await reviewCard.getByRole("button", { name: "Approve" }).click();
  expect((await approveResponsePromise).status()).toBe(200);
  await expect(reviewCard).toHaveCount(0);

  await page.goto("/parent/settings/security");
  await enterChildMode(page);
  const watchLink = page.getByRole("link", { name: `Watch ${FAKE_VIDEO_TITLE}` });
  await expect(watchLink).toBeVisible();
  const watchPath = await watchLink.getAttribute("href");
  expect(watchPath).toMatch(/^\/child\/watch\/[0-9a-f-]+$/);

  const iframeApiRequestPromise = page.waitForRequest(
    (request) => request.url() === "https://www.youtube.com/iframe_api",
  );
  await watchLink.click();
  await expect(page.getByRole("heading", { name: FAKE_VIDEO_TITLE })).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Authorized YouTube video player" }),
  ).toBeVisible();
  await iframeApiRequestPromise;
  await expect(page.getByTestId("youtube-player-container")).toHaveAttribute(
    "data-player-video-id",
    FAKE_VIDEO_ID,
  );

  await openChildExit(page);
  await fillPin(page, WRONG_PIN);
  const wrongPinResponsePromise = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/session/mode/parent") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Return to parent mode" }).click();
  expect((await wrongPinResponsePromise).status()).toBe(403);
  await expect(page.getByText("That exit code is not correct.")).toBeVisible();

  await fillPin(page, EXIT_PIN);
  const correctPinResponsePromise = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/session/mode/parent") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Return to parent mode" }).click();
  expect((await correctPinResponsePromise).status()).toBe(200);
  await expect(page).toHaveURL(/\/parent\/settings\/security$/);

  await page.goto("/parent/library");
  const libraryItem = page.getByRole("listitem").filter({ hasText: FAKE_VIDEO_TITLE });
  await expect(libraryItem.getByText("Approved", { exact: true })).toBeVisible();
  await libraryItem.getByLabel("Reason to revoke").fill("No longer suitable");
  const revokeResponsePromise = page.waitForResponse(
    (response) =>
      /\/api\/parent\/reviews\/[^/]+\/revoke$/.test(
        new URL(response.url()).pathname,
      ) && response.request().method() === "POST",
  );
  await libraryItem.getByRole("button", { name: "Revoke" }).click();
  expect((await revokeResponsePromise).status()).toBe(200);
  await expect(libraryItem.getByText("Revoked", { exact: true })).toBeVisible();

  await page.goto("/parent/settings/security");
  await enterChildMode(page);
  await expect(page.getByRole("heading", { name: "No videos are ready yet" })).toBeVisible();
  await expect(page.getByText(FAKE_VIDEO_TITLE)).toHaveCount(0);

  const iframeRequestsBeforeDeniedWatch = networkUrls.filter(
    (url) => url === "https://www.youtube.com/iframe_api",
  ).length;
  await page.goto(watchPath ?? "/child/watch/unknown");
  await expect(page.getByRole("heading", { name: "Playback unavailable" })).toBeVisible();
  await expect(page.getByText(FAKE_VIDEO_TITLE)).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Authorized YouTube video player" }),
  ).toHaveCount(0);
  await expect(page.getByTestId("youtube-player-container")).toHaveCount(0);
  await expect(page.locator('script[src="https://www.youtube.com/iframe_api"]')).toHaveCount(0);
  expect(
    networkUrls.filter((url) => url === "https://www.youtube.com/iframe_api").length,
  ).toBe(iframeRequestsBeforeDeniedWatch);

  await exitChildMode(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/auth\/sign-in$/);

  await signInWithDevelopmentAccess(page);
  await enterChildMode(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/auth\/sign-in$/);

  await signInWithDevelopmentAccess(page);
  await enterChildMode(page);
  await openChildExit(page);
  await fillPin(page, WRONG_PIN);

  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const responsePromise = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/session/mode/parent") &&
        response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Return to parent mode" }).click();
    const response = await responsePromise;
    expect(response.status()).toBe(attempt < 5 ? 403 : 429);
  }

  await expect(page.getByText("Please wait before trying again.")).toBeVisible();
  await fillPin(page, EXIT_PIN);
  const cooldownResponsePromise = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/session/mode/parent") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Return to parent mode" }).click();
  expect((await cooldownResponsePromise).status()).toBe(429);
  await expect(page.getByText("Please wait before trying again.")).toBeVisible();

  expect(
    networkUrls.some((url) => {
      const parsed = new URL(url);
      return parsed.hostname === "www.googleapis.com" && parsed.pathname.startsWith("/youtube/v3");
    }),
  ).toBe(false);
  expect(networkUrls.some((url) => new URL(url).searchParams.has("key"))).toBe(false);
});
