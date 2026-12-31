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
    const systems = Array.from({ length: 18 }, (_, i) => ({
      id: "s" + i,
      name: i ? "Rooftop " + i : "Centre <img src=x>",
      provider: i < 8 ? "fronius" : "enphase",
      links: 1,
      days: i < 13 ? 4 : 0,
      kwh: i < 13 ? 521.2 : null,
      latest: i < 13 ? "2026-12-29" : null,
      integrated: true,
      issue: i > 12 ? "UPSTREAM_UNAVAILABLE" : null,
    }));
    const records = [
      {
        kind: "member",
        name: "Alex",
        subject: "u1",
        code: "P01",
        enrolled: "2026-07-01",
        trained: "2026-11-24",
        enabled: true,
        active: true,
        reference: "ATT-1",
        version: 1,
      },
    ];
    let fail = false;
    const reads = [];
    await context.route("**/functions/v1/**", async (route) => {
      const b = route.request().postDataJSON(),
        name = new URL(route.request().url()).pathname.split("/").at(-1);
      let result;
      if (b.action === "oeb_dashboard") {
        reads.push(b.input);
        result = {
          data: {
            month: b.input.month || "2026-12-01",
            through: "2026-12-30",
            today: "2026-12-31",
            at: "2026-12-31T15:00:00Z",
            accounts: 24,
            logins: 6,
            contacted: 12,
            outreach: 35,
            practice: 1,
            openBookings: 2,
            bookings: [],
            surveys: 1,
            rating: 4,
            systems,
            people: [{ id: "u1", name: "Alex" }],
            providers: [],
            records,
          },
        };
      } else if (b.action === "oeb_save") {
        if (fail)
          return route.fulfill({
            status: 409,
            json: { error: { code: "CONFLICT", message: "Conflict" } },
          });
        writes.push(b.input);
        records.push({
          ...b.input,
          name: systems[0].name,
          version: 1,
          live: true,
        });
        result = { data: 1 };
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
      assert.equal(reads.length, 0);
      if (width < 900)
        await page.getByRole("button", { name: "Menu", exact: true }).click();
      await page.locator('[data-admin-page="oeb"]').click();
      const main = page.locator("#oeb");
      await main.locator("[data-add]").click();
      await main.locator("[name=subject]").selectOption("s0");
      await main.locator("[name=code]").fill("A01");
      await main.locator("[name=location]").fill("L01");
      await main.locator("[name=enrolled]").fill("2026-10-01");
      await main.getByLabel("Evidence reference").fill("FORM-1");
      await main.getByText("Save record").click();
      await main.getByText("Record saved.").waitFor();
      assert.equal(writes.length, 1);
      assert.equal(writes[0].enabled, true);
      assert.equal(await main.locator("img").count(), 0);
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        "no page overflow",
      );
      await page.screenshot({ path: out + "/oeb-" + width + ".png" });
      await main.locator("[data-edit]").click();
      fail = true;
      await main.getByText("Save record").click();
      await main.getByText(/another person edited/).waitFor();
      await main.locator("[data-cancel]").click();
      await main.locator("[data-filter]").click();
      await main.getByText("5 records", { exact: true }).waitFor();
      await main.getByLabel("Search records").fill("Rooftop 16");
      await main.getByText("1 record", { exact: true }).waitFor();
      await main.getByLabel("Reporting month").fill("2026-11");
      await page
        .waitForResponse(
          async (r) =>
            r.url().includes("staff-site-access") &&
            r.request().postDataJSON()?.input?.month === "2026-11-01",
        )
        .catch(() => {});
      assert.equal(reads.at(-1).month, "2026-11-01");
      const downloaded = page.waitForEvent("download");
      await main.locator("[data-export]").click();
      const csv = await readFile(await (await downloaded).path(), "utf8");
      assert(
        !csv.includes("Alex") &&
          !csv.includes("FORM-1") &&
          !csv.includes("Centre"),
      );
      assert.match(csv, /A01/);
      assert.deepEqual(errors, []);
    } catch (err) {
      console.error(
        width,
        errors,
        (await page.locator("body").innerText()).slice(-600),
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
