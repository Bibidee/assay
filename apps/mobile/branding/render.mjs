import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('/opt/node22/lib/node_modules/playwright');
import { readFileSync } from 'node:fs';
const svg = (extra = '') => readFileSync('mark.svg', 'utf8').replace('<g transform', extra + '<g transform');
const NAVY = '#142539';
const variants = {
  // full-bleed launcher/store icon
  'icon.png': { bg: NAVY, svg: svg(), size: 1024 },
  // adaptive foreground: mark scaled into the 66% safe zone, transparent
  'android-icon-foreground.png': { bg: 'transparent', svg: svg().replace('<g transform="translate(512 512)">', '<g transform="translate(512 512) scale(0.72)">'), size: 1024 },
  'android-icon-background.png': { bg: NAVY, svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"/>', size: 1024 },
  // monochrome (themed icons): single-colour silhouette
  'android-icon-monochrome.png': { bg: 'transparent', svg: svg().replace('<g transform="translate(512 512)">', '<g transform="translate(512 512) scale(0.72)">').replace(/#F4F7FA/g, '#FFFFFF').replace('#B47824', '#FFFFFF').replace('opacity="0.18"', 'opacity="0"'), size: 1024 },
  'splash-icon.png': { bg: 'transparent', svg: svg(), size: 1024 },
  'favicon.png': { bg: NAVY, svg: svg(), size: 96 },
};
const b = await chromium.launch(); const page = await b.newPage();
for (const [name, v] of Object.entries(variants)) {
  await page.setViewportSize({ width: v.size, height: v.size });
  await page.setContent(`<body style="margin:0;background:${v.bg}"><div style="width:${v.size}px;height:${v.size}px">${v.svg.replace('<svg ', `<svg width="${v.size}" height="${v.size}" `)}</div></body>`);
  await page.screenshot({ path: `../assets/images/${name}`, omitBackground: v.bg === 'transparent', clip: { x: 0, y: 0, width: v.size, height: v.size } });
}
await b.close();
