import { expect, test } from "@playwright/test";
import { studioPage } from "./helpers/auth";

// Workspace smoke test (Phase 1 and 2): two Studio tabs, live delivery over the event stream, rich text, mentions,
// reactions, threads, edit history, pins, saved, search, the quick switcher, Activity, and the Drive and
// notification settings when their keys are absent.

test("chat works end to end across two tabs", async ({ browser }) => {
  const a = await studioPage(browser);
  const b = await studioPage(browser);
  await a.goto("/admin/chat?c=production");
  await b.goto("/admin/chat?c=production");
  await expect(a.getByText("Live", { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(b.getByText("Live", { exact: true })).toBeVisible({ timeout: 20_000 });

  const tag = `e2e-${Date.now().toString(36)}`;
  const box = a.getByLabel("Message # Production");
  await box.fill(`**${tag}** with \`code\` and _style_ @channel please look`);
  await box.press("Enter");

  // Live in the other tab, rendered as rich text.
  const inB = b.locator(".st-chatScroll .st-msg", { hasText: tag }).first();
  await expect(inB).toBeVisible({ timeout: 5000 });
  await expect(inB.locator("strong", { hasText: tag })).toBeVisible();
  await expect(inB.locator("code", { hasText: "code" })).toBeVisible();
  await expect(inB.locator(".st-mention", { hasText: "@channel" })).toBeVisible();

  // React from B, seen in A.
  await inB.hover();
  await inB.getByRole("button", { name: "Add a reaction" }).click();
  await b.getByRole("menuitem", { name: "🎉" }).click();
  const inA = a.locator(".st-chatScroll .st-msg", { hasText: tag }).first();
  await expect(inA.locator(".st-reaction", { hasText: "🎉" })).toBeVisible({ timeout: 5000 });

  // Thread: reply from B, A sees the reply count.
  await inB.hover();
  await inB.getByRole("button", { name: "Reply in thread" }).click();
  const reply = b.getByRole("textbox", { name: "Reply in thread" });
  await reply.fill(`reply ${tag}`);
  await reply.press("Enter");
  await expect(b.locator(".st-thread .st-msg", { hasText: `reply ${tag}` })).toBeVisible();
  await expect(inA.getByRole("button", { name: /1 reply/ })).toBeVisible({ timeout: 5000 });

  // Edit in A (↑ in an empty box), B sees "(edited)".
  await box.click();
  await box.press("ArrowUp");
  const edit = inA.getByLabel("Edit message");
  await expect(edit).toBeVisible();
  await edit.fill(`**${tag}** edited`);
  await edit.press("Enter");
  await expect(inB.getByRole("button", { name: "(edited)" })).toBeVisible({ timeout: 5000 });

  // Pin and save from A.
  await inA.hover();
  await inA.getByRole("button", { name: "More actions" }).click();
  await a.getByRole("menuitem", { name: "Pin to conversation" }).click();
  await expect(inA.getByText("Pinned")).toBeVisible({ timeout: 5000 });
  await inA.hover();
  await inA.getByRole("button", { name: "Save for later" }).click();
  await expect(a.getByText("Saved. Find it under Saved.")).toBeVisible();

  // Search finds it.
  await a.goto(`/admin/search?q=${tag}`);
  await expect(a.locator(".st-searchHit", { hasText: tag }).first()).toBeVisible({ timeout: 10_000 });

  // Quick switcher.
  await a.keyboard.press("Control+k");
  await a.getByLabel("Jump to").last().fill("prod");
  await expect(a.getByRole("option", { name: /# Production/ })).toBeVisible();
  await a.keyboard.press("Escape");

  // Activity (the old Inbox redirects), account settings and the Drive panel without Google keys.
  await a.goto("/admin/inbox");
  await expect(a).toHaveURL(/\/admin\/activity/);
  await expect(a.getByRole("heading", { name: "Activity" })).toBeVisible();
  await a.goto("/admin/account");
  await expect(a.getByRole("heading", { name: "Notifications" })).toBeVisible();
  await expect(a.getByRole("heading", { name: "Google Drive" })).toBeVisible();

  await a.context().close();
  await b.context().close();
});
