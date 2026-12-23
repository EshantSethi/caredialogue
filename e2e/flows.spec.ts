import { expect, test, type Page } from "@playwright/test";

async function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

async function say(page: Page, text: string) {
  await expect(page.locator('[data-speaker="margaret"]').first()).toBeVisible();
  const before = await page.locator('[data-speaker="margaret"]').count();
  await page.getByLabel("Type your reply to Margaret").fill(text);
  await page.getByRole("button", { name: "Send typed reply" }).click();
  await expect(page.locator('[data-speaker="margaret"]')).toHaveCount(before + 1);
}

async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

test("patient conversation: memory of a promise, consent, and evidence-based feedback", async ({ page }) => {
  const errors = await collectErrors(page);
  await page.goto("/");
  await expect(page.getByText("Demo mode", { exact: false }).first()).toBeVisible();
  await noHorizontalOverflow(page);
  await page.getByRole("button", { name: /start simulation/i }).click();
  await expect(page.getByText("Are you one of the new ones?")).toBeVisible();
  await noHorizontalOverflow(page);

  await say(page, "Good morning Margaret, my name is Priya, I'm one of the care assistants. How are you feeling today?");
  await say(page, "That sounds really uncomfortable, I understand. I'll make sure the bathroom is nice and warm before we go in.");
  await say(page, "That must have been frightening. We could use the shower seat and there's a rail to hold on to.");
  await say(page, "Would you be happy to have a shower if we do it that way?");
  await expect(page.locator('[role="log"]')).toContainText("you did say you'd make sure the bathroom is nice and warm");

  await page.getByRole("button", { name: "End session" }).click();
  await expect(page.getByRole("heading", { name: /your conversation with margaret/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Margaret agreed to a shower" })).toBeVisible();
  await expect(page.getByText("Concern acknowledged").first()).toBeVisible();
  await expect(page.getByText("Consent requested").first()).toBeVisible();
  await noHorizontalOverflow(page);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /download report/i }).click();
  expect((await download).suggestedFilename()).toMatch(/^caredialogue-report-.*\.html$/);
  expect(errors).toEqual([]);
});

test("forceful then repaired communication is reflected in the timeline", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /start simulation/i }).click();
  await say(page, "Come on, hurry up, you need to have your shower now.");
  await expect(page.locator('[role="log"]')).toContainText(/rush|parcel|nothing to me/i);
  await say(page, "Sorry Margaret, I was rushing you. That wasn't fair of me.");
  await page.getByRole("button", { name: "End session" }).click();
  await expect(page.getByText("Pressure applied").first()).toBeVisible();
  await expect(page.getByText("Communication repaired").first()).toBeVisible();
});

test("genuine distress steps out of character and does not auto-resume", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /start simulation/i }).click();
  await say(page, "Hello Margaret");
  await page.getByLabel("Type your reply to Margaret").fill("Sorry, I'm not okay. This reminds me of my nan and I'm shaking.");
  await page.getByRole("button", { name: "Send typed reply" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("stepping out of Margaret's role");
  await expect(dialog).toContainText("trainer or supervisor");
  await expect(page.getByLabel("Type your reply to Margaret")).toBeDisabled();
  await dialog.getByRole("button", { name: "End session" }).click();
  await expect(page.getByText(/paused for your wellbeing/i)).toBeVisible();
});

test("keyboard-only: start a session and send a typed reply", async ({ page, isMobile }) => {
  test.skip(isMobile, "keyboard navigation is a desktop concern");
  await page.goto("/");
  await expect(page.getByRole("button", { name: /start simulation/i })).toBeEnabled();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    if (await page.getByRole("button", { name: /start simulation/i }).evaluate((el) => el === document.activeElement)) break;
  }
  await page.keyboard.press("Enter");
  await page.getByLabel("Type your reply to Margaret").focus();
  await page.keyboard.type("Hello Margaret");
  await page.keyboard.press("Enter");
  await expect(page.locator('[data-speaker="margaret"]')).toHaveCount(2);
});

test("voice wiring in a real browser (stubbed recognition engine, real UI and speech synthesis)", async ({ page, isMobile }) => {
  test.skip(isMobile, "covered on desktop");
  // Real speech recognition can't hear synthetic audio in automation, so we stub only the
  // recognition engine and exercise the real push-to-talk UI, mic stream and request path.
  await page.addInitScript(() => {
    class StubRecognition {
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {}
      stop() {
        this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: "Hello Margaret, I'm Sam, one of the carers." } }] });
        this.onend?.();
      }
      abort() {
        this.onend?.();
      }
    }
    const w = window as unknown as Record<string, unknown>;
    w.SpeechRecognition = StubRecognition;
    w.webkitSpeechRecognition = StubRecognition;
  });
  await page.goto("/");
  await page.getByRole("button", { name: /start simulation/i }).click();
  const mic = page.getByTestId("mic-button");
  await mic.click();
  await expect(page.getByTestId("status")).toContainText(/listening/i);
  await mic.click();
  await expect(page.locator('[role="log"]')).toContainText("Hello Margaret, I'm Sam");
  await expect(page.locator('[data-speaker="margaret"]')).toHaveCount(2);
  await expect(page.getByLabel("spoken")).toBeVisible();
});
