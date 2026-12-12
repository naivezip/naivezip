import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MONO, PALETTE, escapeXml, pixels, stepped } from './pixel-theme.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');
const ASSETS_DIR = resolve(ROOT_DIR, 'assets');

const PIX = {
  // 5x5 crisp role & quest icons (10x10 at px=2)
  bot: [
    '..#..',
    '#####',
    '#.#.#',
    '#####',
    '.#.#.',
  ],
  sparkle: [
    '..#..',
    '..#..',
    '#####',
    '..#..',
    '..#..',
  ],
  globe: [
    '.###.',
    '#.#.#',
    '#####',
    '#.#.#',
    '.###.',
  ],
  questAgent: [
    '..#..',
    '.###.',
    '#####',
    '.###.',
    '..#..',
  ],
  questStack: [
    '#####',
    '.....',
    '#####',
    '.....',
    '#####',
  ],
  questTool: [
    '.###.',
    '#...#',
    '#.###',
    '#...#',
    '.###.',
  ],
  // 7x7 button & decorative icons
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
  sparkLg: [
    '...#...',
    '...#...',
    '..###..',
    '#######',
    '..###..',
    '...#...',
    '...#...',
  ],
  sparkSm: [
    '.#.',
    '###',
    '.#.',
  ],
};

function roleChip(x, y, w, iconMap, iconColor, label, t) {
  const h = 22;
  return `
  <path d="${stepped(x, y, w, h, 2)}" fill="${t.chipBorder}"/>
  <path d="${stepped(x + 2, y + 2, w - 4, h - 4, 2)}" fill="${t.chipBg}"/>
  ${pixels(iconMap, x + 8, y + 6, 2, { '#': iconColor })}
  <text x="${x + 24}" y="${y + 15}" font-family="${MONO}" font-size="10.5" font-weight="600" fill="${t.fg}">${escapeXml(label)}</text>`;
}

function renderHeroSvg(mode) {
  const t = PALETTE[mode];
  const PAD = 4;
  const CW = 368;
  const CH = 288;
  const W = CW + PAD * 2;
  const H = CH + PAD * 2;

  const chips = [
    roleChip(26, 74, 178, PIX.bot, t.accent, 'AI Full-Stack Developer', t),
    roleChip(212, 74, 120, PIX.sparkle, t.hat, 'Wannabe Wizard', t),
    roleChip(26, 102, 160, PIX.globe, t.star, 'Open Source Explorer', t),
  ].join('');

  const quests = [
    [PIX.questAgent, t.hat, 'AI applications & agents'],
    [PIX.questStack, t.accent, 'Modern full-stack architectures'],
    [PIX.questTool, t.star, 'Developer tooling'],
  ]
    .map(([icon, color, text], i) => {
      const y = 236 + i * 18;
      return `
  ${pixels(icon, 26, y - 9, 2, { '#': color })}
  <text x="44" y="${y}" font-family="${MONO}" font-size="11.5" fill="${t.fg}">${escapeXml(text)}</text>`;
    })
    .join('');

  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Hi there, I'm naivezip — AI Full-Stack Developer, Wannabe Wizard, Open Source Explorer">
  <title>naivezip — Player Profile</title>
  <style>
    @keyframes blink {
      0%, 49% { opacity: 1; }
      50%, 100% { opacity: 0; }
    }
    @keyframes twinkle {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.3; }
    }
    .cursor { animation: blink 1.1s step-end infinite; }
    .tw1 { animation: twinkle 2.4s steps(2, end) infinite; }
    .tw2 { animation: twinkle 3.2s steps(2, end) 0.8s infinite; }
    .tw3 { animation: twinkle 2.8s steps(2, end) 1.5s infinite; }
  </style>
  <path d="${stepped(PAD, PAD, CW, CH, 4)}" fill="${t.ink}"/>
  <path d="${stepped(PAD + 3, PAD + 3, CW - 6, CH - 6, 4)}" fill="${t.bg}"/>

  <text x="26" y="34" font-family="${MONO}" font-size="11" font-weight="700" letter-spacing="0.08em" fill="${t.muted}">▸ PLAYER PROFILE</text>
  <text x="26" y="60" font-family="${MONO}" font-size="18" font-weight="700" fill="${t.fg}">Hi there, I'm <tspan fill="${t.hat}">naivezip</tspan><tspan class="cursor" fill="${t.accent}">_</tspan></text>
  ${chips}

  <g class="tw1">${pixels(PIX.sparkLg, 322, 22, 3, { '#': t.hat })}</g>
  <g class="tw2">${pixels(PIX.sparkle, 302, 46, 2, { '#': t.star })}</g>
  <g class="tw3">${pixels(PIX.sparkSm, 340, 52, 2, { '#': t.accent })}</g>

  <line x1="26" y1="138" x2="${W - 26}" y2="138" stroke="${t.dash}" stroke-width="2" stroke-dasharray="4 4"/>

  <text x="26" y="158" font-family="${MONO}" font-size="11" font-weight="700" letter-spacing="0.08em" fill="${t.muted}">▸ ABOUT</text>
  <text x="26" y="177" font-family="${MONO}" font-size="11.5" fill="${t.fg}">Software developer focused on AI full-stack</text>
  <text x="26" y="194" font-family="${MONO}" font-size="11.5" fill="${t.fg}">development and open-source software.</text>

  <text x="26" y="218" font-family="${MONO}" font-size="11" font-weight="700" letter-spacing="0.08em" fill="${t.muted}">▸ EXPLORING</text>${quests}
</svg>
`;
}

function renderButtonSvg({ width, iconMap, iconY = 12, iconKey, label, value, ariaLabel }, mode) {
  const t = PALETTE[mode];
  const PAD = 4;
  const CH = 38;
  const W = width + PAD * 2;
  const H = CH + PAD * 2;
  const sepX = PAD + 36 + label.length * 7.2 + 10;
  const valX = sepX + 12;

  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(ariaLabel)}">
  <title>${escapeXml(ariaLabel)}</title>
  <path d="${stepped(PAD, PAD, width, CH, 3)}" fill="${t.ink}"/>
  <path d="${stepped(PAD + 2, PAD + 2, width - 4, CH - 4, 3)}" fill="${t.bg}"/>
  ${pixels(iconMap, PAD + 14, PAD + iconY, 2, { '#': t[iconKey] })}
  <text x="${PAD + 36}" y="${PAD + 23}" font-family="${MONO}" font-size="11" font-weight="700" letter-spacing="0.06em" fill="${t.muted}">${escapeXml(label)}</text>
  <line x1="${sepX.toFixed(0)}" y1="${PAD + 10}" x2="${sepX.toFixed(0)}" y2="${PAD + 28}" stroke="${t.dash}" stroke-width="2" stroke-dasharray="2 3"/>
  <text x="${valX.toFixed(0)}" y="${PAD + 23}" font-family="${MONO}" font-size="12" font-weight="600" fill="${t.fg}">${escapeXml(value)}</text>
</svg>
`;
}

function main() {
  mkdirSync(ASSETS_DIR, { recursive: true });

  const emailBtn = {
    width: 234,
    iconMap: PIX.mail,
    iconY: 13,
    iconKey: 'hat',
    label: 'EMAIL',
    value: 'zipz6110@gmail.com',
    ariaLabel: 'Email: zipz6110@gmail.com',
  };

  const githubBtn = {
    width: 176,
    iconMap: PIX.github,
    iconY: 12,
    iconKey: 'accent',
    label: 'GITHUB',
    value: '@naivezip',
    ariaLabel: 'GitHub: @naivezip',
  };

  for (const mode of ['light', 'dark']) {
    writeFileSync(resolve(ASSETS_DIR, `hero-${mode}.svg`), renderHeroSvg(mode), 'utf8');
    writeFileSync(resolve(ASSETS_DIR, `btn-email-${mode}.svg`), renderButtonSvg(emailBtn, mode), 'utf8');
    writeFileSync(resolve(ASSETS_DIR, `btn-github-${mode}.svg`), renderButtonSvg(githubBtn, mode), 'utf8');
  }

  console.log('Generated responsive hero and button SVGs (light & dark) in assets/');
}

main();
