import puppeteer from 'puppeteer-core';
import path from 'path';
import fs from 'fs';

const CHROME_PATH = process.env.PUPPETEER_EXECUTABLE_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const ARTIFACT_DIR = '/Users/labibhasan/.gemini/antigravity/brain/ab6734a5-b698-4e7d-8732-c8fdfa7fbc81';
const DOCS_SCREENSHOTS_DIR = path.join(process.cwd(), 'tests/artifacts/screenshots/add-product-pricing-reposition');

fs.mkdirSync(DOCS_SCREENSHOTS_DIR, { recursive: true });

const ADMIN_TOKEN = "282|f16npzwPS2OZ6eEdIDL9wX8fZR1CO3TtHJ16MRPrbd6c3a7e";
const ADMIN_USER = {
  id: 3,
  name: "Ayaan Super Admin",
  email: "ayaanclproject26@gmail.com",
  role: "admin",
  is_super_admin: true,
  access_level: "super_admin",
  status: "active"
};

export async function captureScreenshots(prefix = 'before', baseUrl = 'https://ayaanclothing.com') {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--window-size=1440,900'],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });

    // Pre-seed admin authentication
    await page.goto(`${baseUrl}/efg27`, { waitUntil: 'domcontentloaded' });
    await page.evaluate((token, user) => {
      localStorage.setItem('ayaan_admin_token', token);
      localStorage.setItem('ayaan_admin_session', JSON.stringify(user));
    }, ADMIN_TOKEN, ADMIN_USER);

    const targetUrl = `${baseUrl}/efg27/products/new`;
    console.log(`Navigating to ${targetUrl} as authenticated super admin...`);
    await page.goto(targetUrl, { waitUntil: 'networkidle2', timeout: 30000 });

    // Wait for the pricing section to render
    await page.waitForSelector('#section-pricing', { timeout: 20000 });
    console.log('Found #section-pricing on page');

    // Desktop screenshot
    const desktopPath = path.join(ARTIFACT_DIR, `01_${prefix}_add_product_desktop.png`);
    const docsDesktopPath = path.join(DOCS_SCREENSHOTS_DIR, `01_${prefix}_add_product_desktop.png`);
    await page.screenshot({ path: desktopPath, fullPage: false });
    fs.copyFileSync(desktopPath, docsDesktopPath);
    console.log(`Saved desktop ${prefix} screenshot:`, desktopPath);

    // Full page desktop screenshot
    const desktopFullPath = path.join(ARTIFACT_DIR, `01_${prefix}_add_product_desktop_full.png`);
    await page.screenshot({ path: desktopFullPath, fullPage: true });

    // Tablet screenshot
    await page.setViewport({ width: 768, height: 1024 });
    await new Promise(r => setTimeout(r, 600));
    const tabletPath = path.join(ARTIFACT_DIR, `02_${prefix}_add_product_tablet.png`);
    await page.screenshot({ path: tabletPath, fullPage: false });
    fs.copyFileSync(tabletPath, path.join(DOCS_SCREENSHOTS_DIR, `02_${prefix}_add_product_tablet.png`));
    console.log(`Saved tablet ${prefix} screenshot:`, tabletPath);

    // Mobile screenshot
    await page.setViewport({ width: 375, height: 812 });
    await new Promise(r => setTimeout(r, 600));
    const mobilePath = path.join(ARTIFACT_DIR, `03_${prefix}_add_product_mobile.png`);
    await page.screenshot({ path: mobilePath, fullPage: false });
    fs.copyFileSync(mobilePath, path.join(DOCS_SCREENSHOTS_DIR, `03_${prefix}_add_product_mobile.png`));
    console.log(`Saved mobile ${prefix} screenshot:`, mobilePath);

    console.log(`All ${prefix} screenshots captured successfully.`);
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && process.argv[1].endsWith('capture-product-form-screenshots.mjs')) {
  const prefix = process.argv[2] || 'before';
  const url = process.argv[3] || 'https://ayaanclothing.com';
  captureScreenshots(prefix, url).catch((err) => {
    console.error(`Error capturing ${prefix} screenshots:`, err);
    process.exit(1);
  });
}
