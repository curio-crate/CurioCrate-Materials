# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: phase1-pages.spec.ts >> every page passes the accessibility check and the brand comparison >> redeem-success
- Location: e2e/phase1-pages.spec.ts:78:9

# Error details

```
Error: axe violations on p1 redeem-success:
color-contrast (serious): Elements must meet minimum color contrast ratio thresholds
  ._7ehYbq_successText ::   Element has insufficient color contrast of 1.13 (foreground color: #e4f4f0, background color: #ffffff, font size: 11.3pt (15px), font weight: normal). Expected contrast ratio of 4.5:1
  ._7ehYbq_share ::   Element has insufficient color contrast of 1.13 (foreground color: #e4f4f0, background color: #ffffff, font size: 9.8pt (13px), font weight: normal). Expected contrast ratio of 4.5:1

expect(received).toEqual(expected) // deep equality

- Expected  -  1
+ Received  + 93

- Array []
+ Array [
+   Object {
+     "description": "Ensure the contrast between foreground and background colors meets WCAG 2 AA minimum contrast ratio thresholds",
+     "help": "Elements must meet minimum color contrast ratio thresholds",
+     "helpUrl": "https://dequeuniversity.com/rules/axe/4.14/color-contrast?application=playwright",
+     "id": "color-contrast",
+     "impact": "serious",
+     "nodes": Array [
+       Object {
+         "all": Array [],
+         "any": Array [
+           Object {
+             "data": Object {
+               "bgColor": "#ffffff",
+               "contrastRatio": 1.13,
+               "expectedContrastRatio": "4.5:1",
+               "fgColor": "#e4f4f0",
+               "fontSize": "11.3pt (15px)",
+               "fontWeight": "normal",
+               "messageKey": null,
+             },
+             "id": "color-contrast",
+             "impact": "serious",
+             "message": "Element has insufficient color contrast of 1.13 (foreground color: #e4f4f0, background color: #ffffff, font size: 11.3pt (15px), font weight: normal). Expected contrast ratio of 4.5:1",
+             "relatedNodes": Array [
+               Object {
+                 "html": "<div class=\"feature-card _7ehYbq_success\" role=\"status\" aria-live=\"polite\">",
+                 "target": Array [
+                   ".feature-card",
+                 ],
+               },
+             ],
+           },
+         ],
+         "failureSummary": "Fix any of the following:
+   Element has insufficient color contrast of 1.13 (foreground color: #e4f4f0, background color: #ffffff, font size: 11.3pt (15px), font weight: normal). Expected contrast ratio of 4.5:1",
+         "html": "<p class=\"_7ehYbq_successText\">You already had this kit. The code is now used, so keep it with your records.</p>",
+         "impact": "serious",
+         "none": Array [],
+         "target": Array [
+           "._7ehYbq_successText",
+         ],
+       },
+       Object {
+         "all": Array [],
+         "any": Array [
+           Object {
+             "data": Object {
+               "bgColor": "#ffffff",
+               "contrastRatio": 1.13,
+               "expectedContrastRatio": "4.5:1",
+               "fgColor": "#e4f4f0",
+               "fontSize": "9.8pt (13px)",
+               "fontWeight": "normal",
+               "messageKey": null,
+             },
+             "id": "color-contrast",
+             "impact": "serious",
+             "message": "Element has insufficient color contrast of 1.13 (foreground color: #e4f4f0, background color: #ffffff, font size: 9.8pt (13px), font weight: normal). Expected contrast ratio of 4.5:1",
+             "relatedNodes": Array [
+               Object {
+                 "html": "<div class=\"feature-card _7ehYbq_success\" role=\"status\" aria-live=\"polite\">",
+                 "target": Array [
+                   ".feature-card",
+                 ],
+               },
+             ],
+           },
+         ],
+         "failureSummary": "Fix any of the following:
+   Element has insufficient color contrast of 1.13 (foreground color: #e4f4f0, background color: #ffffff, font size: 9.8pt (13px), font weight: normal). Expected contrast ratio of 4.5:1",
+         "html": "<p class=\"_7ehYbq_share\">Each code unlocks one teacher. Colleagues redeem the code from their own kit, or ask Curiocrate about a school-wide license.</p>",
+         "impact": "serious",
+         "none": Array [],
+         "target": Array [
+           "._7ehYbq_share",
+         ],
+       },
+     ],
+     "tags": Array [
+       "cat.color",
+       "wcag2aa",
+       "wcag143",
+       "TTv5",
+       "TT13.c",
+       "EN-301-549",
+       "EN-9.1.4.3",
+       "ACT",
+       "RGAAv4",
+       "RGAA-3.2.1",
+     ],
+   },
+ ]
```

# Page snapshot

```yaml
- generic [active] [ref=f3e1]:
  - link "Skip to content" [ref=f3e2] [cursor=pointer]:
    - /url: "#main"
  - generic [ref=f3e3]:
    - complementary [ref=f3e4]:
      - link "CurioCrate Studio" [ref=f3e5] [cursor=pointer]:
        - /url: /admin
        - generic [ref=f3e6]:
          - text: CurioCrate
          - generic [ref=f3e7]: Studio
      - navigation "Studio" [ref=f3e8]:
        - link "Home" [ref=f3e10] [cursor=pointer]:
          - /url: /admin
        - generic [ref=f3e13]:
          - generic [ref=f3e14]: Team
          - link "Inbox" [ref=f3e15] [cursor=pointer]:
            - /url: /admin/inbox
          - link "Chat" [ref=f3e18] [cursor=pointer]:
            - /url: /admin/chat
          - link "To-dos" [ref=f3e21] [cursor=pointer]:
            - /url: /admin/tasks
        - generic [ref=f3e25]:
          - generic [ref=f3e26]: Curriculum
          - link "Lessons" [ref=f3e27] [cursor=pointer]:
            - /url: /admin/content
          - link "Materials library" [ref=f3e31] [cursor=pointer]:
            - /url: /admin/files
          - link "Kits" [ref=f3e34] [cursor=pointer]:
            - /url: /admin/kits
        - generic [ref=f3e38]:
          - generic [ref=f3e39]: Schools & keys
          - link "Kit codes" [ref=f3e40] [cursor=pointer]:
            - /url: /admin/orders
          - link "Code lookup" [ref=f3e44] [cursor=pointer]:
            - /url: /admin/lookup
          - link "Schools" [ref=f3e48] [cursor=pointer]:
            - /url: /admin/schools
          - link "Teacher access" [ref=f3e52] [cursor=pointer]:
            - /url: /admin/access
        - generic [ref=f3e56]:
          - generic [ref=f3e57]: Oversight
          - link "Security" [ref=f3e58] [cursor=pointer]:
            - /url: /admin/security
          - link "Usage" [ref=f3e62] [cursor=pointer]:
            - /url: /admin/usage
          - link "Audit log" [ref=f3e65] [cursor=pointer]:
            - /url: /admin/audit
          - link "Team & roles" [ref=f3e68] [cursor=pointer]:
            - /url: /admin/team
          - link "Recently deleted" [ref=f3e72] [cursor=pointer]:
            - /url: /admin/trash
      - generic [ref=f3e75]:
        - 'link "My account: CurioCrateAdmin Admin" [ref=f3e76] [cursor=pointer]':
          - /url: /admin/account
          - generic [ref=f3e77]: "My account:"
          - generic [aria-hidden] [ref=f3e78]: C
          - generic [ref=f3e79]:
            - generic [ref=f3e80]: CurioCrateAdmin
            - generic [ref=f3e81]: Admin
        - generic [ref=f3e82]:
          - button "Switch to dark mode" [ref=f3e83] [cursor=pointer]: Dark
          - button "Sign out" [ref=f3e87] [cursor=pointer]
    - main [ref=f3e90]:
      - generic [ref=f3e92]:
        - region [ref=f3e93]:
          - heading "Schools & districts" [level=1] [ref=f3e94]
          - search [ref=f3e95]:
            - generic [ref=f3e96]:
              - generic [ref=f3e97]: Name, email domain or join code
              - textbox "Name, email domain or join code" [ref=f3e98]: Cerritos
            - button "Search" [ref=f3e99] [cursor=pointer]
          - table [ref=f3e101]:
            - rowgroup [ref=f3e102]:
              - row [ref=f3e103]:
                - columnheader "Name" [ref=f3e104]
                - columnheader "Type" [ref=f3e105]
                - columnheader "Join code" [ref=f3e106]
                - columnheader "Teachers" [ref=f3e107]
            - rowgroup [ref=f3e108]:
              - row [ref=f3e109]:
                - cell "Cerritos Middle School @e2e-pages.test" [ref=f3e110]:
                  - link "Cerritos Middle School" [ref=f3e111] [cursor=pointer]:
                    - /url: /admin/schools/7bf01d0a-688e-4e54-812b-192e7199cda5
                  - generic [ref=f3e112]: "@e2e-pages.test"
                - cell "school" [ref=f3e113]
                - cell "KXCVMJ" [ref=f3e114]
                - cell "1" [ref=f3e115]
        - region [ref=f3e116]:
          - heading "Add a school or district" [level=2] [ref=f3e117]
          - generic [ref=f3e118]:
            - generic [ref=f3e119]:
              - generic [ref=f3e120]: Name
              - textbox "Name" [ref=f3e121]
            - generic [ref=f3e122]:
              - generic [ref=f3e123]:
                - generic [ref=f3e124]: Type
                - combobox "Type" [ref=f3e125]:
                  - option "School" [selected]
                  - option "District"
              - generic [ref=f3e126]:
                - generic [ref=f3e127]: State
                - textbox "State" [ref=f3e128]
            - generic [ref=f3e129]:
              - generic [ref=f3e130]: Verified email domain (optional)
              - textbox "Verified email domain (optional)" [ref=f3e131]:
                - /placeholder: abcusd.org
              - paragraph [ref=f3e132]: Teachers who sign in with this domain join automatically. Only set it after confirming the domain belongs to the school.
            - button "Create" [ref=f3e133] [cursor=pointer]
    - status
  - alert [ref=f3e134]
```

# Test source

```ts
  1  | import AxeBuilder from "@axe-core/playwright";
  2  | import { expect, type Page } from "@playwright/test";
  3  | import fs from "node:fs";
  4  | import path from "node:path";
  5  | 
  6  | export const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
  7  | 
  8  | // Runs axe-core against the current page (WCAG 2.1 A + AA) and records the result so docs/vpat.md can be
  9  | // written from real check output. Fails the test on any violation.
  10 | export async function expectAccessible(page: Page, label: string) {
  11 |   await page.evaluate(() => document.fonts.ready);
  12 |   // Sections that ease in on scroll (.reveal) are shown first, as they are once a reader scrolls to them.
  13 |   await page.evaluate(() => document.querySelectorAll(".reveal").forEach((el) => el.classList.add("is-in")));
  14 |   // Measure the settled page: wait for finite entrance animations (fade-ins) to finish; the star twinkle is infinite.
  15 |   await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))));
  16 |   const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  17 |   const record = {
  18 |     label,
  19 |     url: page.url().replace(/^https?:\/\/[^/]+/, ""),
  20 |     violations: results.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length })),
  21 |     passes: results.passes.map((p) => p.id),
  22 |     incomplete: results.incomplete.map((i) => i.id),
  23 |   };
  24 |   const dir = path.join("test-results", "a11y");
  25 |   fs.mkdirSync(dir, { recursive: true });
  26 |   fs.writeFileSync(path.join(dir, `${label.replace(/[^a-z0-9]+/gi, "_")}.json`), JSON.stringify(record, null, 1));
  27 |   const summary = results.violations
  28 |     .map((v) => `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes.map((n) => n.target.join(" ") + " :: " + n.failureSummary?.split("\n")[1]).join("\n  ")}`)
  29 |     .join("\n");
> 30 |   expect(results.violations, `axe violations on ${label}:\n${summary}`).toEqual([]);
     |                                                                         ^ Error: axe violations on p1 redeem-success:
  31 | }
  32 | 
```