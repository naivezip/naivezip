import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MONO, PALETTE, escapeXml, pixels, stepped } from './pixel-theme.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');
const ASSETS_DIR = resolve(ROOT_DIR, 'assets');

const PIX = {
  mail: [
    '#######',
    '##...##',
    '#.#.#.#',
    '#..#..#',
    '#.....#',
    '#######',
    '.......',
  ],
  github: [
    '.#...#.',
    '#######',
    '#.#.#.#',
    '#######',
    '.#####.',
    '..#.#..',
    '.#...#.',
  ],
  book: [
    '.#######',
    'b#######',
    'b###*###',
    'b##***##',
    'b###*###',
    'b#######',
    'bpppppp.',
    '.#######',
  ],
};

function renderButtonSvg({ width, iconMap, iconX = 14, iconY = 12, iconKey, iconColors, label, value, ariaLabel }, mode) {
  const t = PALETTE[mode];
  const PAD = 4;
  const CH = 36;
  const W = width + PAD * 2;
  const H = CH + PAD * 2;
  const sepX = PAD + 36 + label.length * 7.2 + 10;
  const valX = sepX + 12;
  const colors = iconColors ? iconColors(t) : { '#': t[iconKey] };

  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(ariaLabel)}">
  <title>${escapeXml(ariaLabel)}</title>
  <path d="${stepped(PAD, PAD, width, CH, 3)}" fill="${t.secBorder}"/>
  <path d="${stepped(PAD + 2, PAD + 2, width - 4, CH - 4, 3)}" fill="${t.bg}"/>
  ${pixels(iconMap, PAD + iconX, PAD + iconY - 1, 2, colors)}
  <text x="${PAD + 36}" y="${PAD + 22}" font-family="${MONO}" font-size="11" font-weight="700" letter-spacing="0.06em" fill="${t.muted}">${escapeXml(label)}</text>
  <line x1="${sepX.toFixed(0)}" y1="${PAD + 9}" x2="${sepX.toFixed(0)}" y2="${PAD + 27}" stroke="${t.dash}" stroke-width="2" stroke-dasharray="2 3"/>
  <text x="${valX.toFixed(0)}" y="${PAD + 22}" font-family="${MONO}" font-size="11.5" font-weight="600" fill="${t.fg}">${escapeXml(value)}</text>
</svg>
`;
}

function main() {
  mkdirSync(ASSETS_DIR, { recursive: true });

  const emailBtn = {
    width: 230,
    iconMap: PIX.mail,
    iconY: 13,
    iconKey: 'hat',
    label: 'EMAIL',
    value: 'zipz6110@gmail.com',
    ariaLabel: 'Email: zipz6110@gmail.com',
  };

  const githubBtn = {
    width: 174,
    iconMap: PIX.github,
    iconY: 12,
    iconKey: 'accent',
    label: 'GITHUB',
    value: '@naivezip',
    ariaLabel: 'GitHub: @naivezip',
  };

  const blogBtn = {
    width: 220,
    iconMap: PIX.book,
    iconX: 13,
    iconY: 11,
    iconColors: (t) => ({ '#': t.hat, b: t.band, '*': t.star, p: t.page }),
    label: 'BLOG',
    value: 'naivezip.github.io',
    ariaLabel: 'Blog: naivezip.github.io',
  };

  for (const mode of ['light', 'dark']) {
    writeFileSync(resolve(ASSETS_DIR, `btn-email-${mode}.svg`), renderButtonSvg(emailBtn, mode), 'utf8');
    writeFileSync(resolve(ASSETS_DIR, `btn-github-${mode}.svg`), renderButtonSvg(githubBtn, mode), 'utf8');
    writeFileSync(resolve(ASSETS_DIR, `btn-blog-${mode}.svg`), renderButtonSvg(blogBtn, mode), 'utf8');
  }

  console.log('Generated tertiary pixel action buttons (light & dark) in assets/');
}

main();
