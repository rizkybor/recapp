// Pemakaian: node render.mjs jobs.json && node export.mjs <folder repo>
import fs from 'node:fs';
import sharp from 'sharp';
const root = process.argv[2], A = `${root}/mobile/assets/`, L = `${root}/design/logo/`;
const INK = '#0E1116', DOT = '#FF4B36', WHITE = '#FFFFFF';
const mark = (line, dot, { scale = 1.12, bg = '' } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${bg && `<rect width="1024" height="1024" fill="${bg}"/>`}<g transform="translate(512 512) scale(${scale}) translate(-510 -515)"><path d="M330 780V415A165 165 0 1 1 495 580L690 780" fill="none" stroke="${line}" stroke-width="118" stroke-linecap="round" stroke-linejoin="round"/><circle cx="495" cy="415" r="62" fill="${dot}"/></g></svg>\n`;
const flat = {
  'recapp-2d-mark': mark(INK, DOT),
  'recapp-2d-mark-on-dark': mark(WHITE, DOT),
  'recapp-2d-mark-mono': mark(INK, INK),
  'recapp-2d-icon': mark(INK, DOT, { scale: 1, bg: WHITE }),
  'recapp-2d-icon-dark': mark(WHITE, DOT, { scale: 1, bg: INK }),
  'recapp-2d-icon-tinted': mark(WHITE, '#B8B8B8', { scale: 1, bg: '#000000' }),
  'android-foreground': mark(INK, DOT, { scale: 0.68 }),
  'android-monochrome': mark(WHITE, WHITE, { scale: 0.68 }),
  // Hanya titiknya: layar pembuka bawaan HP, sebelum animasi menggambar garisnya.
  'splash-dot': mark('none', DOT),
};
for (const [n, svg] of Object.entries(flat)) fs.writeFileSync(`${L}${n}.svg`, svg);
const png = (src, size, out, opaque) => {
  let p = sharp(src).resize(size, size);
  if (opaque) p = p.flatten({ background: WHITE }).removeAlpha();
  return p.png({ compressionLevel: 9 }).toFile(out);
};
const svg = (n) => `${L}${n}.svg`;
await Promise.all([
  png(svg('recapp-2d-icon'), 1024, A + 'icon.png', true), png(svg('recapp-2d-icon-dark'), 1024, A + 'icon-dark.png', true), png(svg('recapp-2d-icon-tinted'), 1024, A + 'icon-tinted.png', true),
  png(svg('splash-dot'), 720, A + 'splash-icon.png'), png(svg('android-foreground'), 1024, A + 'android-icon-foreground.png'), png(svg('android-monochrome'), 1024, A + 'android-icon-monochrome.png'),
  png('out/3d-light.png', 480, A + 'logo-3d.png', true),
  png('out/3d-light.png', 1024, L + 'recapp-3d-icon.png', true), png('out/3d-dark.png', 1024, L + 'recapp-3d-icon-dark.png', true),
  png('out/3d-mark.png', 1024, L + 'recapp-3d-mark.png'), png('out/3d-mark-on-dark.png', 1024, L + 'recapp-3d-mark-on-dark.png'),
  ...['meeting', 'briefing', 'evaluasi'].flatMap((t) => [png(`out/${t}.png`, 384, `${A}types/${t}.png`), png(`out/${t}.png`, 1024, `${L}icon-${t}.png`)]),
]);
