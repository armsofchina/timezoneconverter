#!/usr/bin/env node
/**
 * Renders the app icon artwork (assets/icon-artwork.svg) to the PNG sizes the
 * PWA manifest, iOS and browsers need, using the Playwright Chromium build.
 *   npm run icons
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const art = readFileSync(join(ROOT, 'assets', 'icon-artwork.svg'), 'utf8').replace(/<!--[\s\S]*?-->\s*/, '');
const svg = ({ round, scale }) => art.replace('{{ROUND}}', String(round)).replace('{{SCALE}}', String(scale));

const outputs = [
  { file: 'public/icons/icon-192.png', size: 192, round: 112, scale: 1, transparent: true },
  { file: 'public/icons/icon-512.png', size: 512, round: 112, scale: 1, transparent: true },
  // Maskable: full-bleed background, artwork inside the 80% safe zone.
  { file: 'public/icons/maskable-512.png', size: 512, round: 0, scale: 0.78, transparent: false },
  // iOS applies its own corner mask and ignores transparency.
  { file: 'public/apple-touch-icon.png', size: 180, round: 0, scale: 0.92, transparent: false },
  { file: 'public/icons/favicon-32.png', size: 32, round: 112, scale: 1.12, transparent: true },
];

mkdirSync(join(ROOT, 'public', 'icons'), { recursive: true });
writeFileSync(join(ROOT, 'public', 'favicon.svg'), svg({ round: 112, scale: 1 }));

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const o of outputs) {
  await page.setViewportSize({ width: o.size, height: o.size });
  const markup = svg(o).replace('width="512" height="512"', `width="${o.size}" height="${o.size}"`);
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${markup}</body></html>`,
  );
  await page.screenshot({ path: join(ROOT, o.file), omitBackground: o.transparent, clip: { x: 0, y: 0, width: o.size, height: o.size } });
  console.log('wrote', o.file);
}
await browser.close();
