import { expect, test, type Page } from "@playwright/test";

// Console noise that is expected from headless software GL / three.js, not from our code.
const IGNORED = [/THREE\.Clock/, /GL Driver Message/, /GPU stall/, /Failed to load resource.*404/];

function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !IGNORED.some((re) => re.test(m.text()))) errors.push(m.text()); });
  return errors;
}
const ready = (page: Page) => page.waitForFunction(() => /Separation/.test(document.body.innerText) && !/Loading simulation|Preparing/.test(document.body.innerText), null, { timeout: 60_000 });
const hud = (page: Page) => page.evaluate(() => document.body.innerText);

test("preset loads, plays and shows attribution", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/");
  await ready(page);
  const text = await hud(page);
  expect(text).toContain("SXS:BBH:0305");
  expect(text).toMatch(/CC-BY-4\.0/);
  await expect(page.getByRole("link", { name: /citations & licenses/ })).toHaveAttribute("href", "/THIRD_PARTY_NOTICES.md");
  await expect(page.locator("canvas").first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("URL state is honoured and the notices page is served", async ({ page, request }) => {
  await page.goto("/?sim=SXS:BBH:4044&t=0&mass=40");
  await ready(page);
  expect(await hud(page)).toContain("SXS:BBH:4044");
  await expect(page.getByLabel("Preset simulation")).toHaveValue("SXS:BBH:4044");
  expect((await request.get("/THIRD_PARTY_NOTICES.md")).ok()).toBe(true);
});

test("keyboard arrow keys step the simulation time", async ({ page }) => {
  await page.goto("/?sim=SXS:BBH:0305&t=-500");
  await ready(page);
  const slider = page.getByLabel("Simulation time");
  const t0 = Number(await slider.inputValue());
  await page.locator("canvas").first().click({ position: { x: 700, y: 300 } });
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(t0);
});

test("unsupported / unknown ids fail with a clear message", async ({ page }) => {
  await page.goto("/?sim=SXS:BBH:0001");
  await expect(page.getByRole("alert").filter({ hasText: /./ })).toContainText("not in the catalog index", { timeout: 30_000 });
});

test("catalog browser lists supported simulations and filters", async ({ page }) => {
  await page.goto("/");
  await ready(page);
  await page.getByText(/Browse all SXS simulations/).click();
  await expect(page.getByText(/\(3,\d{3} supported\)/)).toBeVisible();
  await page.getByLabel("Search by SXS number").fill("1000");
  await expect(page.getByRole("listitem").filter({ hasText: "1000" }).first()).toBeVisible();
});

test("signed-URL route rejects malformed requests", async ({ request }) => {
  for (const q of ["rec=../etc&file=Lev6:Strain_N2.h5", "rec=zggft-s0306&file=Lev6:../../x", "rec=zggft-s0306&file=Lev6:Other.h5", ""]) {
    expect((await request.get(`/api/sxs-url?${q}`)).status(), q).toBe(400);
  }
});

// Needs network access to the SXS data host, so it only runs when E2E_NETWORK=1.
test("downloads, converts and caches a non-preset simulation on this device", async ({ browser }) => {
  test.skip(!process.env.E2E_NETWORK, "set E2E_NETWORK=1 to run");
  const ctx = await browser.newContext();
  const first = await ctx.newPage();
  const errors = trackErrors(first);
  await first.goto("/?sim=SXS:BBH:1000");
  await ready(first);
  expect(await hud(first)).toContain("SXS:BBH:1000");
  expect(errors).toEqual([]);
  await first.close();
  const second = await ctx.newPage();
  let hostRequests = 0;
  second.on("request", (r) => { if (/osn\.mghpcc|api\/sxs-url/.test(r.url())) hostRequests++; });
  await second.goto("/?sim=SXS:BBH:1000");
  await ready(second);
  expect(hostRequests).toBe(0); // served from the IndexedDB cache
});

test("very large downloads ask for confirmation first", async ({ page }) => {
  await page.goto("/");
  await ready(page);
  await page.getByText(/Browse all SXS simulations/).click();
  await page.getByLabel("Search by SXS number").fill("2621");
  const row = page.getByRole("listitem").filter({ hasText: "2621" }).first();
  await row.getByRole("button", { name: "Load" }).click();
  await expect(row).toContainText(/Large download \(46 MB\)/);
  await row.getByRole("button", { name: "Cancel" }).click();
  await expect(row.getByRole("button", { name: "Load" })).toBeVisible();
  expect(await hud(page)).toContain("SXS:BBH:0305"); // nothing was loaded
});

test("older single-resolution simulation (files without a LevN prefix) loads", async ({ page }) => {
  test.skip(!process.env.E2E_NETWORK, "set E2E_NETWORK=1 to run");
  const errors = trackErrors(page);
  await page.goto("/?sim=SXS:BBH:0069");
  await ready(page);
  expect(await hud(page)).toContain("SXS:BBH:0069");
  expect(errors).toEqual([]);
});

test("SI toggle relabels the plots and scrubbing still maps to the same simulation time", async ({ page }) => {
  await page.goto("/?sim=SXS:BBH:0305&t=-300");
  await ready(page);
  const slider = page.getByLabel("Simulation time");
  const plot = page.locator(".u-over").first();
  const clickAt = async () => {
    const box = (await plot.boundingBox())!; // re-measured: SI mode adds a y-axis title, which narrows the plot area
    await page.mouse.click(box.x + box.width * 0.3, box.y + box.height / 2);
    return Number(await slider.inputValue());
  };
  const tGeometric = await clickAt();

  await page.getByRole("button", { name: /^SI \(/ }).click();
  await expect(page.getByText(/Physical units for a 65 M☉ total mass/)).toBeVisible();
  await expect(page.getByText(/separation d \(km\)/)).toBeVisible();
  await expect(page.getByText(/f_orb \(Hz\)/)).toBeVisible();
  await expect(page.getByText(/M_A \(M☉\)/)).toBeVisible(); // axis titles are drawn on the canvas, so check the legends
  const tSI = await clickAt();
  expect(Math.abs(tSI - tGeometric)).toBeLessThan(2); // same fraction of the time axis -> same simulation time (in M)

  await page.getByRole("button", { name: "Geometric (M)" }).click();
  await expect(page.getByText(/separation d \(M\)/)).toBeVisible();
});

// GPU-vs-CPU: the real sheet vertex shader (float render target readback) must match the TS reference.
for (const [sim, tOff] of [["SXS:BBH:0305", 0], ["SXS:BBH:4044", 0]] as const) {
  test(`sheet shader matches the CPU reference (${sim})`, async ({ page }) => {
    await page.goto(`/?sim=${sim}&t=${tOff}&probe=1`);
    await ready(page);
    await page.waitForFunction(() => typeof window.__probeSheet === "function");
    const out = await page.evaluate(() => {
      const pts: [number, number][] = [];
      for (let i = 0; i < 120; i++) { const r = 12 + (i * 97) % 100, a = i * 2.399963; pts.push([r * Math.cos(a), r * Math.sin(a)]); }
      const { t0, tPeak } = window.__probeSheet!(pts, 0, 0);
      const times = [t0 + 30, t0 + 400, tPeak - 600, tPeak - 100, tPeak, tPeak + 60, tPeak + 300];
      return [0, 1, 2].flatMap((pol) => times.map((t) => {
        const o = window.__probeSheet!(pts, t, pol as 0 | 1 | 2);
        const scale = Math.max(...o.cpu.map(Math.abs));
        const err = Math.max(...o.gpu.map((g, i) => Math.abs(g - o.cpu[i])));
        return { pol, t, scale, err };
      }));
    });
    expect(Math.max(...out.map((o) => o.scale))).toBeGreaterThan(0);
    const peak = Math.max(...out.map((o) => o.scale)); // float32 noise is relative to the loudest sample, not the quiet ones
    for (const o of out) expect(o.err, JSON.stringify(o)).toBeLessThanOrEqual(1e-3 * peak);
  });
}

// The 3D shell shader at off-equatorial directions (poles, mid-latitudes, both hemispheres) must match volumeWave().
for (const sim of ["SXS:BBH:0305", "SXS:BBH:4044"]) {
  test(`3D wave-field shader matches the CPU reference off the orbital plane (${sim})`, async ({ page }) => {
    await page.goto(`/?sim=${sim}&probe=1`);
    await ready(page);
    await page.waitForFunction(() => typeof window.__probeVolume === "function");
    const out = await page.evaluate(() => {
      const dirs: [number, number][] = [[0, 0], [Math.PI, 1], [0.2, 2], [Math.PI - 0.3, 4]];
      for (let i = 0; i < 100; i++) dirs.push([Math.acos(1 - 2 * ((i + 0.5) / 100)), i * 2.399963]); // Fibonacci sphere
      const { t0, tPeak } = window.__probeVolume!(dirs, 30, 0, 0);
      const times = [t0 + 30, t0 + 400, tPeak - 600, tPeak - 100, tPeak, tPeak + 60, tPeak + 300];
      return [0, 1, 2].flatMap((pol) => [14, 30, 90].flatMap((r) => times.map((t) => {
        const o = window.__probeVolume!(dirs, r, t, pol as 0 | 1 | 2);
        return { pol, r, t, scale: Math.max(...o.cpu.map(Math.abs)), err: Math.max(...o.gpu.map((g, i) => Math.abs(g - o.cpu[i]))) };
      })));
    });
    const peak = Math.max(...out.map((o) => o.scale));
    expect(peak).toBeGreaterThan(0);
    for (const o of out) expect(o.err, JSON.stringify(o)).toBeLessThanOrEqual(1e-3 * peak);
  });
}
