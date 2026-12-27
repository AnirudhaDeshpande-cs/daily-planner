// Draws the app icons (run only when the design changes): npm run icons
import { chromium } from '@playwright/test';
const art = pad => {
  const s = 100 - pad * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%">
  <rect width="100" height="100" fill="#fff"/>
  <g transform="translate(${pad} ${pad}) scale(${s / 100})">
    <rect x="14" y="18" width="72" height="22" fill="#FBEAE3"/><rect x="14" y="18" width="7" height="22" fill="#C4512B"/>
    <rect x="28" y="26" width="36" height="6.5" fill="#2E2420"/>
    <rect x="14" y="53" width="72" height="2.2" fill="#E6C1B3"/>
    <rect x="14" y="67" width="72" height="3.4" fill="#C4512B"/>
    <rect x="14" y="82" width="72" height="2.2" fill="#E6C1B3"/>
  </g></svg>`;
};
const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
for (const [name, size, pad] of [['apple-touch-icon', 180, 0], ['icon-192', 192, 0], ['icon-512', 512, 0], ['icon-maskable-512', 512, 10]]) {
  const p = await b.newPage({ viewport: { width: size, height: size } });
  await p.setContent(`<style>*{margin:0}svg{display:block}</style>${art(pad)}`);
  await p.screenshot({ path: `public/icons/${name}.png` });
}
await b.close();
