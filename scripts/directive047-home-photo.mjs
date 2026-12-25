import { chromium, webkit } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const browserName = process.env.VF_BROWSER === 'webkit' ? 'webkit' : 'chromium';
const engine = browserName === 'webkit' ? webkit : chromium;
const base = process.env.VF_BASE_URL || 'http://127.0.0.1:4173/';
const widths = [320, 360, 375, 390, 414, 430, 768, 1024, 1440, 1920];
const out = path.resolve('artifacts/directive047-' + browserName);
fs.mkdirSync(out, { recursive: true });
const browser = await engine.launch({ headless: true });
const report = { browser: browserName, base, widths, checks: [], issues: [] };

try {
  for (const width of widths) {
    const page = await browser.newPage({
      viewport: { width, height: width <= 430 ? 844 : 900 },
      deviceScaleFactor: 1,
      // Mobile viewport emulation for Android Chromium and iPhone Safari WebKit.
      isMobile: width <= 430,
      hasTouch: width <= 430,
    });
    const url = base + (base.includes('?') ? '&' : '?') + 'directive047=' + width + '#home';
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.locator('#app .vf-lx-home .vf41-hero-figure img').waitFor({ state: 'visible', timeout: 20000 });
      await page.waitForFunction(() => {
        const i = document.querySelector('#app .vf-lx-home .vf41-hero-figure img');
        return !!(i?.complete && i.naturalWidth > 0 && i.naturalHeight > 0);
      }, null, { timeout: 20000 });
      await page.locator('#app .vf-lx-home .vf41-hero-figure img').evaluate(async (img) => { if (img.decode) await img.decode(); });
      await page.waitForFunction(()=>{
        const launch=document.querySelector('#vf-help-launch');
        const top=document.querySelector('#vf-back-top');return !!launch&&getComputedStyle(launch).visibility==='hidden'&&getComputedStyle(launch).pointerEvents==='none'&&(!top||(getComputedStyle(top).visibility==='hidden'&&getComputedStyle(top).pointerEvents==='none'));
      },null,{timeout:10000});
      await page.evaluate(async () => { if (document.fonts?.ready) await document.fonts.ready; });
      await page.waitForTimeout(1250);
      const check = await page.evaluate(() => {
        const hero = document.querySelector('#app .vf-lx-home .vf-lx-quote-only');
        const outer = hero?.querySelector('.vf-lx-hero-visual');
        const figure = hero?.querySelector('.vf41-hero-figure');
        const image = figure?.querySelector('img');
        const quote = hero?.querySelector('.vf-lx-founder-quote-title');
        const r = image?.getBoundingClientRect(), fr = figure?.getBoundingClientRect(), o = outer?.getBoundingClientRect();
        const style = image ? getComputedStyle(image) : null;
        const qr = quote?.getBoundingClientRect(), hr = hero?.getBoundingClientRect();
        const visibleAncestors = [hero, quote, figure, image].map(el => el ? ({className: el.className || el.tagName, opacity: getComputedStyle(el).opacity, visibility: getComputedStyle(el).visibility, display: getComputedStyle(el).display}) : null);
        return {
          src: image?.getAttribute('src') || null,
          quote: quote?.textContent?.trim() || null,
          naturalWidth: image?.naturalWidth || 0,
          naturalHeight: image?.naturalHeight || 0,
          imageWidth: r?.width || 0,
          imageHeight: r?.height || 0,
          figureHeight: fr?.height || 0,
          outerHeight: o?.height || 0,
          objectFit: style?.objectFit || null,
          overflow: document.documentElement.scrollWidth - innerWidth,
          pictureCount: hero?.querySelectorAll('.vf41-hero-figure img').length || 0,
          heroType: outer?.className || null,
          heroTop: hr?.top ?? null,
          heroBottom: hr?.bottom ?? null,
          quoteTop: qr?.top ?? null,
          imageTop: r?.top ?? null,
          visibleAncestors,
        };
      });
      const issues = [];
      if (check.src !== 'assets/directive041/photos/dog-care.jpg') issues.push('original-dog-photo-not-loaded');
      if (check.pictureCount !== 1) issues.push('unexpected-home-hero-picture-count');
      if (!check.quote?.includes('Saving one innocent life') || !check.quote.includes('humanity still exists')) issues.push('founder-quote-changed');
      if (check.imageWidth < 100 || check.imageHeight < 100) issues.push('image-too-small-or-hidden');
      const naturalRatio = check.naturalWidth / check.naturalHeight;
      const displayedRatio = check.imageWidth / check.imageHeight;
      if (!Number.isFinite(displayedRatio) || Math.abs(naturalRatio - displayedRatio) > 0.02) issues.push('image-ratio-distorted-or-cropped');
      if (check.objectFit !== 'contain') issues.push('image-not-contain');
      if (check.outerHeight > check.figureHeight + 8) issues.push('unnecessary-vertical-reserved-space');
      if (check.overflow > 2) issues.push('horizontal-overflow');
      if (check.heroTop === null || check.heroTop > 900 || check.heroBottom < 80) issues.push('home-hero-not-in-initial-viewport');
      if (check.visibleAncestors.some(a => a && (a.opacity === '0' || a.visibility === 'hidden' || a.display === 'none'))) issues.push('photo-or-quote-not-visible');
      await page.screenshot({ path: path.join(out, 'homepage-' + width + '.png'), fullPage: false, animations: 'disabled', timeout: 25000 });
      // Dynamic public data can replace the hero between Playwright's element lookup and capture.
      // Retry only the screenshot on a detached element; DOM/photo assertions above stay strict.
      let heroCaptured = false;
      for (let attempt = 0; attempt < 5 && !heroCaptured; attempt++) {
        try {
          await page.locator('#app .vf-lx-home .vf-lx-quote-only').screenshot({ path: path.join(out, 'hero-full-' + width + '.png'), animations: 'disabled', timeout: 15000 });
          heroCaptured = true;
        } catch (error) {
          if (!/not attached to the DOM|Element is not attached/.test(String(error.message))) throw error;
          await page.waitForTimeout(450);
        }
      }
      if (!heroCaptured) throw Error('Unable to capture stable homepage section after repeated dynamic re-renders');
      await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
      await page.waitForFunction(()=>{
        const launch=document.querySelector('#vf-help-launch');
        const top=document.querySelector('#vf-back-top');return !!launch&&getComputedStyle(launch).visibility!=='hidden'&&(!top||getComputedStyle(top).visibility!=='hidden');
      },null,{timeout:10000});
      report.checks.push({ width, ...check, issues });
      if (issues.length) report.issues.push({ width, issues });
      console.log((issues.length ? 'FAIL ' : 'PASS ') + browserName + ' homepage photograph ' + width + 'px', issues);
    } catch (error) {
      report.issues.push({ width, issues: ['browser-error'], error: String(error?.message || error).slice(0, 800) });
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ browser: report.browser, captures: report.checks.length, issues: report.issues }, null, 2));
  if (report.issues.length) process.exitCode = 1;
}
