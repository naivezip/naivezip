import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');
const ASSETS_DIR = resolve(ROOT_DIR, 'assets');

const USERNAME = process.env.GITHUB_USERNAME || 'naivezip';

function getToken() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN.trim();
  if (process.env.GH_TOKEN) return process.env.GH_TOKEN.trim();
  try {
    return execSync('gh auth token', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    throw new Error('Missing GITHUB_TOKEN / GH_TOKEN environment variable (and `gh auth token` failed).');
  }
}

const QUERY = `
query ($login: String!) {
  user(login: $login) {
    login
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
      totalCount
      nodes {
        stargazerCount
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node {
              name
              color
            }
          }
        }
      }
    }
    contributionsCollection {
      totalCommitContributions
      restrictedContributionsCount
      totalRepositoriesWithContributedCommits
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
          }
        }
      }
    }
    pullRequests {
      totalCount
    }
    issues {
      totalCount
    }
  }
}
`;

async function fetchGitHubStats(token, username) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': `${username}-profile-stats`,
    },
    body: JSON.stringify({ query: QUERY, variables: { login: username } }),
  });

  if (!res.ok) {
    throw new Error(`GitHub GraphQL error: ${res.status} ${res.statusText}`);
  }

  const json = await res.json();
  if (json.errors?.length) {
    throw new Error(`GraphQL errors: ${JSON.stringify(json.errors)}`);
  }

  const user = json.data.user;
  const repos = user.repositories.nodes || [];
  const stars = repos.reduce((sum, r) => sum + (r.stargazerCount || 0), 0);

  const langMap = new Map();
  for (const repo of repos) {
    for (const edge of repo.languages?.edges || []) {
      const { name, color } = edge.node;
      const prev = langMap.get(name) || { name, color: color || '#8B949E', size: 0 };
      prev.size += edge.size;
      langMap.set(name, prev);
    }
  }

  const totalBytes = [...langMap.values()].reduce((s, l) => s + l.size, 0);
  const sorted = [...langMap.values()].sort((a, b) => b.size - a.size);
  const languages =
    totalBytes > 0
      ? sorted.slice(0, 4).map((l) => ({
          name: l.name,
          color: l.color,
          pct: (l.size / totalBytes) * 100,
        }))
      : [];

  const cc = user.contributionsCollection;
  const days = (cc.contributionCalendar.weeks || []).flatMap((w) => w.contributionDays || []);

  let longest = 0;
  let run = 0;
  for (const d of days) {
    if (d.contributionCount > 0) {
      run += 1;
      if (run > longest) longest = run;
    } else {
      run = 0;
    }
  }

  let streak = 0;
  let idx = days.length - 1;
  if (idx >= 0 && days[idx].contributionCount === 0) idx -= 1;
  while (idx >= 0 && days[idx].contributionCount > 0) {
    streak += 1;
    idx -= 1;
  }

  return {
    login: user.login,
    total: cc.contributionCalendar.totalContributions,
    commits: cc.totalCommitContributions + (cc.restrictedContributionsCount || 0),
    repos: cc.totalRepositoriesWithContributedCommits,
    prs: user.pullRequests.totalCount,
    issues: user.issues.totalCount,
    stars,
    streak,
    longest,
    languages,
  };
}

async function fetchGhfindScore(username) {
  try {
    const res = await fetch(`https://ghfind.com/api/score/${encodeURIComponent(username)}`, {
      headers: { 'User-Agent': `${username}-profile-stats` },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (typeof data?.final_score !== 'number' || Number.isNaN(data.final_score)) return null;
    return {
      score: data.final_score,
      beat: typeof data?.percentile?.beat === 'number' ? data.percentile.beat : null,
    };
  } catch (err) {
    console.warn(`ghfind fetch skipped (using fallback): ${err.message}`);
    return null;
  }
}

function escapeXml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const MONO = `ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace`;

const PALETTE = {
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
  },
  dark: {
    bg: '#0F1320',
    ink: '#3A4358',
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
  },
};

const PIX = {
  hat: [
    '.........##.',
    '........##..',
    '.......###..',
    '......###...',
    '.....####...',
    '.....#####..',
    '....##*###..',
    '....######..',
    '...########.',
    '...bbbbbbbb.',
    '############',
    '.##########.',
  ],
  commit: ['...#...', '..###..', '.#####.', '#######', '.#####.', '..###..', '...#...'],
  pr: ['..#####', '....###', '...#.##', '..#...#', '.#.....', '#......', '.......'],
  issue: ['..###..', '.#...#.', '#..#..#', '#.###.#', '#..#..#', '.#...#.', '..###..'],
  star: ['...#...', '..###..', '#######', '.#####.', '..###..', '.##.##.', '##...##'],
  repo: ['######.', '#....#.', '#.##.#.', '#....#.', '#.##.#.', '#....#.', '######.'],
  flame: ['...#...', '..##...', '..###..', '.####.#', '.######', '#######', '.#####.'],
};

function pixels(map, x, y, px, colors) {
  let out = '';
  map.forEach((row, ry) => {
    [...row].forEach((ch, rx) => {
      if (ch === '.') return;
      out += `<rect x="${x + rx * px}" y="${y + ry * px}" width="${px}" height="${px}" fill="${colors[ch] || colors['#']}"/>`;
    });
  });
  return out;
}

function stepped(x, y, w, h, st) {
  return `M${x + 2 * st} ${y}H${x + w - 2 * st}V${y + st}H${x + w - st}V${y + 2 * st}H${x + w}V${y + h - 2 * st}H${x + w - st}V${y + h - st}H${x + w - 2 * st}V${y + h}H${x + 2 * st}V${y + h - st}H${x + st}V${y + h - 2 * st}H${x}V${y + 2 * st}H${x + st}V${y + st}H${x + 2 * st}Z`;
}

function segBar(x, y, w, h, n, filled, on, off) {
  const g = 2.5;
  const sw = (w - (n - 1) * g) / n;
  return Array.from(
    { length: n },
    (_, i) =>
      `<rect x="${(x + i * (sw + g)).toFixed(1)}" y="${y}" width="${sw.toFixed(1)}" height="${h}" fill="${i < filled ? on : off}"/>`
  ).join('');
}

function langColor(l, t) {
  if (l.name === 'CSS') return t.css;
  if (l.name === 'Other') return t.other;
  return l.color;
}

function renderSvg(s, ghfind, mode) {
  const t = PALETTE[mode];
  const W = 840;
  const H = 252;

  let lvl;
  let barLabel;
  let barValue;
  let barFilled;
  let barSub;

  if (ghfind) {
    const score = ghfind.score;
    lvl = Math.min(100, Math.max(1, Math.floor(score)));
    barLabel = 'GHFIND';
    barValue = `${score.toFixed(1)} / 100`;
    barFilled = Math.max(1, Math.min(20, Math.round((score / 100) * 20)));
    const topStr = ghfind.beat != null ? ` · top ${Math.max(1, Math.round(100 - ghfind.beat))}%` : '';
    barSub = lvl >= 100 ? `max level${topStr}` : `${(lvl + 1 - score).toFixed(1)} pts to Lv.${lvl + 1}${topStr}`;
  } else {
    lvl = Math.max(1, Math.floor(Math.sqrt(s.total)));
    const lo = lvl * lvl;
    const hi = (lvl + 1) * (lvl + 1);
    barLabel = 'EXP';
    barValue = `${s.total} / ${hi}`;
    barFilled = Math.max(1, Math.min(20, Math.round(((s.total - lo) / (hi - lo)) * 20)));
    barSub = `${hi - s.total} contribs to Lv.${lvl + 1}`;
  }

  const statRows = [
    ['commit', 'COMMITS', s.commits],
    ['pr', 'PULL REQS', s.prs],
    ['issue', 'ISSUES', s.issues],
    ['star', 'STARS', s.stars],
    ['repo', 'REPOS', s.repos],
  ]
    .map(([icon, label, val], i) => {
      const y = 82 + i * 30;
      const lineStart = 314 + label.length * 7.4 + 8;
      const lineEnd = 512 - String(val).length * 8.5;
      return `
  ${pixels(PIX[icon], 294, y - 11, 2, { '#': icon === 'star' ? t.star : t.accent })}
  <text x="314" y="${y}" font-family="${MONO}" font-size="12" fill="${t.muted}">${label}</text>
  <line x1="${lineStart.toFixed(1)}" y1="${y - 4}" x2="${lineEnd.toFixed(1)}" y2="${y - 4}" stroke="${t.dash}" stroke-width="2" stroke-dasharray="2 4"/>
  <text x="524" y="${y}" text-anchor="end" font-family="${MONO}" font-size="14" font-weight="700" fill="${t.fg}">${val}</text>`;
    })
    .join('');

  const spells = s.languages
    .slice(0, 4)
    .map((l, i) => {
      const y = 82 + i * 38;
      return `
  <text x="574" y="${y}" font-family="${MONO}" font-size="12" font-weight="600" fill="${t.fg}">${escapeXml(l.name)}</text>
  <text x="812" y="${y}" text-anchor="end" font-family="${MONO}" font-size="11" fill="${t.muted}">${l.pct.toFixed(1)}%</text>
  ${segBar(574, y + 8, 238, 8, 20, Math.max(1, Math.round(l.pct / 5)), langColor(l, t), t.off)}`;
    })
    .join('');

  const streakLabel = s.streak > 0 ? `${s.streak}-day` : '0-day';

  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(s.login)}'s GitHub Statistics">
  <title>${escapeXml(s.login)}'s GitHub Statistics</title>
  <path d="${stepped(0, 0, W, H, 4)}" fill="${t.ink}"/>
  <path d="${stepped(3, 3, W - 6, H - 6, 4)}" fill="${t.bg}"/>

  ${pixels(PIX.hat, 28, 22, 6, { '#': t.hat, '*': t.star, b: t.band })}
  <text x="114" y="48" font-family="${MONO}" font-size="19" font-weight="700" fill="${t.fg}">${escapeXml(s.login)}</text>
  <text x="114" y="70" font-family="${MONO}" font-size="12" font-weight="600" fill="${t.hat}">Lv.${lvl} · AI Wizard</text>
  <text x="114" y="88" font-family="${MONO}" font-size="11" fill="${t.muted}">class: full-stack</text>

  <text x="28" y="132" font-family="${MONO}" font-size="11" font-weight="700" letter-spacing="0.06em" fill="${t.muted}">${barLabel}</text>
  <text x="252" y="132" text-anchor="end" font-family="${MONO}" font-size="11" fill="${t.muted}">${barValue}</text>
  ${segBar(28, 140, 224, 10, 20, barFilled, t.accent, t.off)}
  <text x="28" y="168" font-family="${MONO}" font-size="10.5" fill="${t.subtle}">${escapeXml(barSub)}</text>

  ${pixels(PIX.flame, 28, 197, 2, { '#': '#F97316' })}
  <text x="48" y="208" font-family="${MONO}" font-size="12" fill="${t.fg}"><tspan font-weight="700">${streakLabel}</tspan> streak</text>
  <text x="48" y="226" font-family="${MONO}" font-size="10.5" fill="${t.subtle}">best: ${s.longest}d · ${s.total} contribs/yr</text>

  <line x1="272" y1="28" x2="272" y2="${H - 28}" stroke="${t.dash}" stroke-width="2" stroke-dasharray="4 4"/>
  <text x="294" y="46" font-family="${MONO}" font-size="11" font-weight="700" letter-spacing="0.08em" fill="${t.muted}">▸ STATS</text>${statRows}

  <line x1="550" y1="28" x2="550" y2="${H - 28}" stroke="${t.dash}" stroke-width="2" stroke-dasharray="4 4"/>
  <text x="574" y="46" font-family="${MONO}" font-size="11" font-weight="700" letter-spacing="0.08em" fill="${t.muted}">▸ SPELLBOOK</text>${spells}
</svg>
`;
}

async function main() {
  const token = getToken();
  const [stats, ghfind] = await Promise.all([
    fetchGitHubStats(token, USERNAME),
    fetchGhfindScore(USERNAME),
  ]);

  mkdirSync(ASSETS_DIR, { recursive: true });
  writeFileSync(resolve(ASSETS_DIR, 'stats-light.svg'), renderSvg(stats, ghfind, 'light'), 'utf8');
  writeFileSync(resolve(ASSETS_DIR, 'stats-dark.svg'), renderSvg(stats, ghfind, 'dark'), 'utf8');

  const lvlInfo = ghfind ? `Lv.${Math.floor(ghfind.score)} (ghfind ${ghfind.score.toFixed(1)})` : `Lv.${Math.floor(Math.sqrt(stats.total))} (fallback)`;
  console.log(`Generated assets/stats-light.svg & assets/stats-dark.svg for @${stats.login} | ${lvlInfo}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
