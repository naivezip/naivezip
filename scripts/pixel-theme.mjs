export const MONO = `ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace`;

export const PALETTE = {
  light: {
    bg: '#FFFFFF',
    ink: '#2B3140',
    fg: '#1F2328',
    muted: '#656D76',
    subtle: '#9AA4AF',
    accent: '#2F80ED',
    hat: '#6D4AE0',
    band: '#2F80ED',
    star: '#F5B400',
    css: '#7C3AED',
    other: '#9AA4AF',
    off: '#E6EAF0',
    dash: '#C9D1DB',
    chipBg: '#F6F8FA',
    chipBorder: '#D0D7DE',
    secBorder: '#C9D1DB',
    page: '#E6EAF0',
    online: '#1A7F37',
  },
  dark: {
    bg: '#0F1320',
    ink: '#4C5A75',
    fg: '#E6EDF3',
    muted: '#8D96A0',
    subtle: '#5C6670',
    accent: '#4C9AFF',
    hat: '#8B6CFF',
    band: '#4C9AFF',
    star: '#FFC83D',
    css: '#A78BFA',
    other: '#6E7681',
    off: '#232A3A',
    dash: '#323B4E',
    chipBg: '#161C2E',
    chipBorder: '#2D374C',
    secBorder: '#2A3347',
    page: '#CBD5E1',
    online: '#3FB950',
  },
};

export function escapeXml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function pixels(map, x, y, px, colors) {
  let out = '';
  map.forEach((row, ry) => {
    [...row].forEach((ch, rx) => {
      if (ch === '.') return;
      out += `<rect x="${x + rx * px}" y="${y + ry * px}" width="${px}" height="${px}" fill="${colors[ch] || colors['#']}"/>`;
    });
  });
  return out;
}

export function stepped(x, y, w, h, st) {
  return `M${x + 2 * st} ${y}H${x + w - 2 * st}V${y + st}H${x + w - st}V${y + 2 * st}H${x + w}V${y + h - 2 * st}H${x + w - st}V${y + h - st}H${x + w - 2 * st}V${y + h}H${x + 2 * st}V${y + h - st}H${x + st}V${y + h - 2 * st}H${x}V${y + 2 * st}H${x + st}V${y + st}H${x + 2 * st}Z`;
}

export function segBar(x, y, w, h, n, filled, on, off) {
  const g = 2.5;
  const sw = (w - (n - 1) * g) / n;
  return Array.from(
    { length: n },
    (_, i) =>
      `<rect x="${(x + i * (sw + g)).toFixed(1)}" y="${y}" width="${sw.toFixed(1)}" height="${h}" fill="${i < filled ? on : off}"/>`
  ).join('');
}
