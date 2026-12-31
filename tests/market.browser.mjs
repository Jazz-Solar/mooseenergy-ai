import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { resolve, extname } from "node:path";
import { chromium } from "playwright";
import { authStub, fixtureResponse } from "./admin-fixtures.mjs";
const root = resolve("."),
  out = resolve("../browser");
await mkdir(out, { recursive: true });
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, "http://local").pathname,
      file = resolve(
        root,
        "." + (path.endsWith("/") ? path + "index.html" : path),
      );
    if (!file.startsWith(root + "/")) throw Error();
    res.setHeader(
      "content-type",
      { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" }[
        extname(file)
      ] || "text/plain",
    );
    res.end(await readFile(file));
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await chromium.launch(
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
    : {},
);
try {
  for (const width of [320, 390, 1440]) {
    const context = await browser.newContext({
        viewport: { width, height: 1040 },
      }),
      page = await context.newPage(),
      errors = [],
      writes = [];
    page.setDefaultTimeout(5000);
    page.on("pageerror", (err) => errors.push(err.message));
    await context.route("https://esm.sh/**", (r) =>
      r.fulfill({ contentType: "text/javascript", body: authStub }),
    );
    const at = "2026-12-31T20:00:00Z",
      job = "12345678-1111-4444-8111-123456789123";
    const providers = [
      {
        name: "Workshop North",
        category: "Installer",
        enrolled: true,
        gaps: [],
      },
      {
        name: "Lakeview <img src=x>",
        category: "Solar Electrical Tech",
        gaps: ["insurance", "licence", "consent"],
      },
      {
        name: "Training centre",
        category: "Trainer",
        gaps: ["account", "profile", "verification", "wsib"],
      },
      {
        name: "East Service",
        category: null,
        gaps: [
          "verification",
          "profile",
          "account",
          "consent",
          "insurance",
          "wsib",
        ],
      },
    ];
    const c = {
      id: job,
      job,
      status: "open",
      category: "Installer",
      stage: "completed",
      reporter: "Owner",
      created_at: at,
      reason: "Check the final task. <img src=x>",
      provider: "Simulator",
      cents: 19250,
      technician_cents: 17500,
      fee_cents: 1750,
      items: [{ task: "Inspection", cents: 17500 }],
      completed: [0],
    };
    let reads = 0;
    await context.route("**/functions/v1/**", async (route) => {
      const b = route.request().postDataJSON(),
        name = new URL(route.request().url()).pathname.split("/").at(-1);
      let result;
      if (b.action === "market_readiness") {
        reads++;
        result = {
          data: {
            providers,
            profiles: 3,
            unlinked: 0,
            simulation: true,
            attention: 0,
            practice: 2,
            incidentTests: 0,
            testDestinations: 1,
            alerts: [{ job: "12345678", kind: "charge.refunded", at }],
            at,
          },
        };
      } else if (b.action === "market_cases") {
        const show =
          (b.input.view === "active") ===
          ["open", "reviewing"].includes(c.status);
        result = { data: { rows: show ? [c] : [], total: show ? 1 : 0 } };
      } else if (b.action === "market_decide") {
        writes.push(b.input);
        c.status =
          b.input.decision === "review" ? "reviewing" : b.input.decision;
        c.mine = true;
        c.decision = b.input.note;
        result = { data: c.status };
      } else result = fixtureResponse(name, b);
      return route.fulfill({ json: result });
    });
    try {
      await page.goto(
        `http://127.0.0.1:${server.address().port}/admin/?environment=development`,
      );
      await page
        .getByLabel("EMAIL", { exact: true })
        .fill("preview@example.invalid");
      await page.getByLabel("PASSWORD", { exact: true }).fill("fixture");
      await page.getByRole("button", { name: "Sign In", exact: true }).click();
      await page.locator(".overview-totals").waitFor({ state: "attached" });
      assert.equal(reads, 0);
      if (width < 900)
        await page.getByRole("button", { name: "Menu", exact: true }).click();
      await page.locator('[data-admin-page="market"]').click();
      const main = page.locator("#market");
      await main.getByText("Workshop North").waitFor();
      await main.getByText(/Stripe test setup incomplete/).waitFor();
      await main.getByText(/charge.refunded/).waitFor();
      const fits = async () =>
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
      await fits();
      assert.equal(await main.locator("img").count(), 0);
      await page.screenshot({
        path: resolve(out, `market-${width}.png`),
        fullPage: true,
      });
      await main.getByLabel("Show gaps only").check();
      assert.equal(await main.locator("#mk-providers li").count(), 3);
      await main.getByRole("button", { name: "Open disputes" }).click();
      await main.locator("summary").click();
      await fits();
      assert.equal(await main.locator("img").count(), 0);
      await main.getByRole("button", { name: "Start review" }).click();
      await main.locator("dialog [data-close]").click();
      assert.equal(writes.length, 0);
      await main.getByRole("button", { name: "Start review" }).click();
      await main.locator("dialog button[type=submit]").click();
      await main
        .getByRole("button", { name: "Record simulator refund" })
        .click();
      await main.locator("textarea").fill("Agreed during test");
      await main.locator("dialog button[type=submit]").click();
      await main.getByText("No open disputes in your queue.").waitFor();
      assert.deepEqual(writes, [
        { id: job, decision: "review" },
        { id: job, decision: "refunded", note: "Agreed during test" },
      ]);
      await main.getByRole("button", { name: "Decisions" }).click();
      await main.getByText(/Decision · Agreed/).waitFor();
      Object.assign(c, {
        status: "reviewing",
        provider: "Stripe test",
        mine: true,
      });
      await main.getByRole("button", { name: "Open disputes" }).click();
      await main.getByRole("button", { name: "Resolve hold" }).waitFor();
      assert.equal(await main.getByText("Record simulator refund").count(), 0);
      await fits();
      assert.deepEqual(errors, []);
      console.log("Marketplace passed", width);
    } catch (err) {
      console.error(
        width,
        errors,
        (await page.locator("body").innerText()).slice(-650),
      );
      throw err;
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}
