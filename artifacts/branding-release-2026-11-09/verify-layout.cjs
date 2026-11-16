const { chromium } = require('C:/Users/Tamia/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../out');
const origin = 'https://branding-review.invalid';
const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain' };

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage();
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      let file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
      if (file !== root && !file.startsWith(root + path.sep)) return route.abort();
      if (file === root) file = path.join(root, 'index.html');
      else if (!path.extname(file)) file += '.html';
      try {
        await route.fulfill({ status: 200, contentType: types[path.extname(file)] || 'application/octet-stream', body: await fs.readFile(file) });
      } catch { await route.fulfill({ status: 404, body: 'Not found' }); }
    });
    const results = [];
    for (const width of [320, 390, 768, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(origin, { waitUntil: 'load' });
      const header = page.locator('body > div > header').first();
      await header.getByText('Silver Taxi Sydney', { exact: true }).waitFor();
      const layout = await header.evaluate(el => {
        const logo = el.querySelector('a[href="/"]');
        const words = logo.querySelectorAll('p');
        const controls = el.querySelector('a[href^="tel:"]').parentElement;
        const l = logo.getBoundingClientRect(), c = controls.getBoundingClientRect();
        return {
          prefixSize: parseFloat(getComputedStyle(words[0]).fontSize),
          mainSize: parseFloat(getComputedStyle(words[1]).fontSize),
          prefixOpacity: getComputedStyle(words[0]).opacity,
          fullNameFits: words[1].scrollWidth <= words[1].clientWidth + 1,
          logoRight: l.right, controlsLeft: c.left,
          overflow: document.documentElement.scrollWidth > innerWidth + 1,
        };
      });
      assert(layout.prefixSize >= 12 && layout.prefixSize < layout.mainSize);
      assert.equal(layout.prefixOpacity, '1');
      assert(layout.fullNameFits, `Logo clipped at ${width}`);
      assert(layout.logoRight <= layout.controlsLeft, `Header controls overlap at ${width}`);
      assert(!layout.overflow, `Page overflows at ${width}`);
      assert.equal(await page.title(), 'Sydney Taxi Booking | Northern Silver Taxi');
      assert.equal(await header.getByRole('link', { name: 'Call 1300 046 956' }).getAttribute('href'), 'tel:1300046956');
      if (width < 1280) {
        await header.getByRole('button', { name: 'Open menu' }).click();
        await header.getByRole('navigation', { name: 'Mobile navigation' }).waitFor();
        await header.getByRole('button', { name: 'Close menu' }).click();
      }
      if ([320, 390, 1440].includes(width)) await page.screenshot({ path: path.join(__dirname, `homepage-${width}.png`) });
      results.push({ width, ...layout, menuPassed: width < 1280 });
    }
    await fs.writeFile(path.join(__dirname, 'layout-result.json'), JSON.stringify(results, null, 2) + '\n');
    console.log('Responsive header, readable Northern, call link, title and mobile menu passed at 320, 390, 768, 1280 and 1440 pixels.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
