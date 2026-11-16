import { createServer } from "node:http";
import { readFile, readdir, mkdir, writeFile } from "node:fs/promises";
import { resolve, relative, extname } from "node:path";
import { pathToFileURL } from "node:url";

// Run against the production export. External services are blocked: no bookings,
// contact messages, admin writes, payment requests or measurement are sent.
const { webkit, devices } = await import(pathToFileURL(process.env.SAFARI_PLAYWRIGHT_MODULE).href);
const phase = process.argv[2] ?? "baseline";
const root = resolve("out");
const folder = resolve("artifacts/safari-audit", phase);
await mkdir(folder, { recursive: true });
const server = createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    let file = resolve(root, `.${pathname}`);
    if (relative(root, file).startsWith("..")) { res.writeHead(403).end(); return; }
    if (pathname === "/") file = resolve(root, "index.html");
    else if (!extname(file)) file += ".html";
    const data = await readFile(file);
    const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".png": "image/png", ".txt": "text/plain", ".xml": "application/xml" };
    res.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream" });
    res.end(data);
  } catch { res.writeHead(404).end(); }
});
await new Promise(done => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await webkit.launch({ headless: true });
const report = { engine: `WebKit ${browser.version()} on Windows`, phase, pages: [], checks: [], failures: [] };
async function context(options) {
  const ctx = await browser.newContext({ locale: "en-AU", timezoneId: "Australia/Sydney", ...options });
  await ctx.route("**/*", route => route.request().url().startsWith(base) ? route.continue() : route.abort());
  return ctx;
}
async function ready(page) {
  await page.locator("main").waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.querySelectorAll("main > section:first-child img")).map(img => img.complete ? Promise.resolve() : new Promise(done => { img.addEventListener("load", done, { once: true }); img.addEventListener("error", done, { once: true }); })));
  });
}
function check(name, pass, detail) {
  report.checks.push({ name, pass, detail });
  if (!pass) report.failures.push({ name, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}: ${JSON.stringify(detail)}`);
}
async function dimensions(page) {
  return page.evaluate(() => ({ width: innerWidth, height: innerHeight, scrollWidth: document.documentElement.scrollWidth, h1: document.querySelector("h1")?.textContent, image: (() => { const img = document.querySelector("main > section:first-child img"); if (!img) return null; const r = img.getBoundingClientRect(); return { loaded: img.complete && img.naturalWidth > 0, width: r.width, height: r.height, src: img.currentSrc.split("/").pop() }; })(), offenders: Array.from(document.querySelectorAll("main *, header *, footer *")).filter(el => el.getBoundingClientRect().width && el.getBoundingClientRect().right > innerWidth + 1).slice(0, 5).map(el => ({ tag: el.tagName, text: el.textContent?.slice(0, 80), className: el.className })) }));
}
try {
  const phone = await context({ ...devices["iPhone 13"], viewport: { width: 375, height: 568 } });
  const page = await phone.newPage();
  await page.goto(base);
  await page.getByRole("button", { name: "Manage choices", exact: true }).click();
  const consent = await page.getByRole("dialog", { name: "Your privacy choices" }).evaluate(el => ({ top: el.getBoundingClientRect().top, bottom: el.getBoundingClientRect().bottom, height: el.clientHeight, scrollHeight: el.scrollHeight, overflowY: getComputedStyle(el).overflowY }));
  check("expanded privacy choices fit a short iPhone", consent.top >= -1 && consent.bottom <= 569, consent);
  const consentBackground = await page.getByRole("dialog", { name: "Your privacy choices" }).evaluate(el => getComputedStyle(el).backgroundColor);
  check("privacy panel keeps its near-opaque white background", ["rgba(255, 255, 255, 0.98)", "rgb(255, 255, 255)"].includes(consentBackground), { background: consentBackground });
  await page.screenshot({ path: resolve(folder, "privacy-short-iphone.png") });
  await page.getByRole("button", { name: "Reject optional", exact: true }).click();
  await page.setViewportSize({ width: 568, height: 320 });
  await page.getByRole("button", { name: "Open menu", exact: true }).click();
  const menu = await page.getByRole("navigation", { name: "Mobile navigation" }).evaluate(el => ({ top: el.getBoundingClientRect().top, bottom: el.getBoundingClientRect().bottom, height: el.clientHeight, scrollHeight: el.scrollHeight, overflowY: getComputedStyle(el).overflowY }));
  check("mobile menu fits a short landscape viewport", menu.bottom <= 321 && (menu.scrollHeight <= menu.height || ["auto", "scroll"].includes(menu.overflowY)), menu);
  const lastLink = page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("link", { name: "Contact", exact: true });
  await lastLink.scrollIntoViewIfNeeded();
  const lastLinkPosition = await lastLink.boundingBox();
  check("last mobile menu link remains reachable", lastLinkPosition.y >= 68 && lastLinkPosition.y + lastLinkPosition.height <= 321, lastLinkPosition);
  await page.screenshot({ path: resolve(folder, "menu-landscape.png") });
  await page.getByRole("button", { name: "Close menu", exact: true }).click();
  for (const [path, name] of [["/", "home"], ["/services/airport-taxi-sydney", "sydney-airport"], ["/services/western-sydney-airport-taxi", "western-sydney-airport"]]) {
    await page.goto(base + path);
    for (const size of [{ width: 320, height: 568 }, { width: 375, height: 812 }, { width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 812, height: 375 }, { width: 1440, height: 900 }]) {
      await page.setViewportSize(size); await ready(page);
      const d = await dimensions(page);
      check(`${name} hero at ${size.width}`, d.scrollWidth <= size.width + 1 && !!d.image?.loaded && d.image.height > 100, d);
      if (size.width === 375) await page.screenshot({ path: resolve(folder, `${name}-iphone.png`) });
    }
    await page.setViewportSize({ width: 375, height: 812 });
    if (name !== "home") {
      await page.getByRole("button", { name: "Go to the booking form", exact: true }).first().click();
      await page.waitForFunction(() => { const top = document.getElementById("booking-form").getBoundingClientRect().top; return top >= 68 && top <= 200; });
      const airport = await page.getByRole("combobox", { name: "Airport", exact: true }).innerText();
      check(`${name} booking action preserves airport and visible form heading`, airport === (name === "sydney-airport" ? "Sydney Airport" : "Western Sydney Airport"), { airport });
    }
  }
  await page.goto(base);
  await Promise.all([page.waitForURL(base + "/book"), page.getByRole("button", { name: "Book online", exact: true }).click()]);
  check("home Book online reaches the booking page", new URL(page.url()).pathname === "/book", {});
  await page.goto(base);
  await Promise.all([page.waitForURL(base + "/book"), page.getByRole("button", { name: "Airport booking", exact: true }).click()]);
  check("home Airport booking opens Sydney Airport options", await page.getByRole("combobox", { name: "Airport", exact: true }).innerText() === "Sydney Airport", {});
  await page.getByRole("button", { name: "Close airport trip options", exact: true }).click();
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(base + "/book"); await ready(page);
  await page.getByRole("button", { name: "Book for Later", exact: true }).click();
  await page.getByRole("radio", { name: "Return", exact: true }).check();
  const dates = await page.locator('input[type="datetime-local"]').evaluateAll(els => els.map(el => ({ id: el.id, height: el.getBoundingClientRect().height, width: el.getBoundingClientRect().width, parentWidth: el.parentElement.getBoundingClientRect().width, fontSize: parseFloat(getComputedStyle(el).fontSize) })));
  check("outbound and return date inputs fit and avoid iOS focus zoom", dates.length === 2 && dates.every(d => d.height >= 40 && d.width <= d.parentWidth + 1 && d.fontSize >= 16), dates);
  await page.getByRole("button", { name: "Edit pickup date and time", exact: true }).click();
  check("date edit button focuses the native input", await page.locator("#scheduled-at").evaluate(el => el === document.activeElement), {});
  await page.locator("#scheduled-at").fill("2026-11-01T10:30");
  await page.locator("#return-scheduled-at").fill("2026-11-02T10:30");
  await page.getByRole("button", { name: /Contact details —/ }).click();
  const formSize = await dimensions(page);
  check("expanded booking form has no horizontal overflow", formSize.scrollWidth <= 321, formSize);
  const inputFonts = await page.locator('input:not([type="checkbox"]):not([type="radio"]), textarea, select').evaluateAll(els => els.filter(el => el.getBoundingClientRect().height > 0).map(el => ({ id: el.id, fontSize: parseFloat(getComputedStyle(el).fontSize) })));
  check("visible booking text inputs use at least 16px on touch screens", inputFonts.every(input => input.fontSize >= 16), inputFonts);
  await page.screenshot({ path: resolve(folder, "booking-iphone.png"), fullPage: true });
  await page.getByRole("combobox", { name: "Payment option", exact: true }).click();
  const popover = await page.getByRole("listbox").evaluate(el => ({ top: el.getBoundingClientRect().top, bottom: el.getBoundingClientRect().bottom, width: el.getBoundingClientRect().width }));
  check("payment dropdown stays inside the iPhone viewport", popover.top >= -1 && popover.bottom <= 569 && popover.width <= 321, popover);
  await page.keyboard.press("Escape");
  await page.goto(base + "/contact-us"); await ready(page);
  const contact = await dimensions(page);
  check("contact page fits the narrow iPhone", contact.scrollWidth <= 321, contact);
  const submitColors = await page.getByRole("button", { name: "Send message", exact: true }).evaluate(el => ({ color: getComputedStyle(el).color, background: getComputedStyle(el).backgroundColor }));
  check("contact submit button has its intended visible navy background", submitColors.background === "rgb(0, 45, 88)" && submitColors.color === "rgb(255, 255, 255)", submitColors);
  await page.screenshot({ path: resolve(folder, "contact-iphone.png"), fullPage: true });
  await phone.close();

  async function htmlPaths(dir) {
    const paths = [];
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const file = resolve(dir, entry.name);
      if (entry.isDirectory()) { if (entry.name !== "_next") paths.push(...await htmlPaths(file)); }
      else if (entry.name.endsWith(".html") && !["404.html", "_not-found.html"].includes(entry.name)) {
        const path = relative(root, file).replaceAll("\\", "/").replace(/\.html$/, "");
        paths.push(path === "index" ? "/" : `/${path}`);
      }
    }
    return paths;
  }
  const allPaths = await htmlPaths(root);
  const mobile = await context({ ...devices["iPhone 13"] });
  const desktop = await context({ ...devices["Desktop Safari"] });
  for (const ctx of [mobile, desktop]) await ctx.addInitScript(() => localStorage.setItem("nst-measurement-consent-v2", JSON.stringify({ version: 2, analytics: false, advertising: false, updatedAt: new Date().toISOString() })));
  const adminProbe = await mobile.newPage();
  await adminProbe.goto(base + "/admin");
  const adminSignInAvailable = await adminProbe.getByRole("heading", { name: "Admin sign in", exact: true }).waitFor({ timeout: 5000 }).then(() => true, () => false);
  report.adminCoverage = adminSignInAvailable ? "Sign-in screens only; authenticated views reviewed statically" : "Admin views reviewed statically; isolated browser cannot finish admin initialization";
  await adminProbe.close();
  const paths = allPaths.filter(path => adminSignInAvailable || !path.startsWith("/admin"));
  report.excludedRoutes = allPaths.filter(path => !paths.includes(path));
  const widths = [{ width: 320, height: 568 }, { width: 375, height: 812 }, { width: 812, height: 375 }, { width: 1024, height: 768 }, { width: 1440, height: 900 }];
  const queue = paths.flatMap(path => widths.map(size => ({ path, ...size })));
  await Promise.all(Array.from({ length: 3 }, async () => {
    const p = await mobile.newPage();
    const mac = await desktop.newPage();
    for (let item; (item = queue.shift());) {
      const current = item.width === 1440 ? mac : p;
      try {
        await current.setViewportSize({ width: item.width, height: item.height });
        const response = await current.goto(base + item.path); await ready(current);
        if (item.path.startsWith("/admin")) await current.getByRole("heading", { name: "Admin sign in", exact: true }).waitFor({ timeout: 5000 });
        const d = await dimensions(current);
        const pass = response.ok() && d.scrollWidth <= item.width + 1;
        report.pages.push({ ...item, pass, ...d });
        if (!pass) { report.failures.push({ name: `${item.path} at ${item.width}`, detail: d }); console.log(`FAIL page ${item.path} ${item.width}: ${JSON.stringify(d)}`); }
      } catch (error) { report.pages.push({ ...item, pass: false, error: error.message }); report.failures.push({ name: `${item.path} at ${item.width}`, detail: error.message }); }
      if (report.pages.length % 30 === 0) console.log(`Audited ${report.pages.length}/${paths.length * widths.length} route/viewport combinations`);
    }
    await p.close();
    await mac.close();
  }));
  await mobile.close();
  await desktop.close();
  report.routeCount = paths.length;
  console.log(`SUMMARY ${paths.length} routes, ${report.pages.length} route/viewport combinations, ${report.checks.length} interaction checks, ${report.failures.length} failures`);
} catch (error) { report.failures.push({ name: "audit execution", detail: error.stack }); console.error(error); }
finally {
  await writeFile(resolve(folder, "report.json"), JSON.stringify(report, null, 2));
  await browser.close(); server.close();
}
if (phase === "final" && report.failures.length) process.exitCode = 1;
