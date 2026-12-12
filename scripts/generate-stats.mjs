import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MONO, PALETTE, escapeXml, pixels, segBar, stepped } from './pixel-theme.mjs';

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
  bot: ['..#..', '#####', '#.#.#', '#####', '.#.#.'],
  sparkle: ['..#..', '..#..', '#####', '..#..', '..#..'],
  globe: ['.###.', '#.#.#', '#####', '#.#.#', '.###.'],
  questAgent: ['..#..', '.###.', '#####', '.###.', '..#..'],
  questStack: ['#####', '.....', '#####', '.....', '#####'],
  questTool: ['.###.', '#...#', '#.###', '#...#', '.###.'],
  sparkLg: ['...#...', '...#...', '..###..', '#######', '..###..', '...#...', '...#...'],
  sparkSm: ['.#.', '###', '.#.'],
  commit: ['...#...', '..###..', '.#####.', '#######', '.#####.', '..###..', '...#...'],
  pr: ['..#####', '....###', '...#.##', '..#...#', '.#.....', '#......', '.......'],
  issue: ['..###..', '.#...#.', '#..#..#', '#.###.#', '#..#..#', '.#...#.', '..###..'],
  star: ['...#...', '..###..', '#######', '.#####.', '..###..', '.##.##.', '##...##'],
  repo: ['######.', '#....#.', '#.##.#.', '#....#.', '#.##.#.', '#....#.', '######.'],
  flame: ['...#...', '..##...', '..###..', '.####.#', '.######', '#######', '.#####.'],
};

function langColor(l, t) {
  if (l.name === 'CSS') return t.css;
  if (l.name === 'Other') return t.other;
  return l.color;
}

function computeLevel(s, ghfind) {
  if (ghfind) {
    const score = ghfind.score;
    const lvl = Math.min(100, Math.max(1, Math.floor(score)));
    const topStr = ghfind.beat != null ? ` · top ${Math.max(1, Math.round(100 - ghfind.beat))}%` : '';
    return {
      lvl,
      barLabel: 'GHFIND',
      barValue: `${score.toFixed(1)} / 100`,
      barFilled: Math.max(1, Math.min(20, Math.round((score / 100) * 20))),
      barSub: lvl >= 100 ? `max level${topStr}` : `${(lvl + 1 - score).toFixed(1)} pts to Lv.${lvl + 1}${topStr}`,
    };
  }
  const lvl = Math.max(1, Math.floor(Math.sqrt(s.total)));
  const lo = lvl * lvl;
  const hi = (lvl + 1) * (lvl + 1);
  return {
    lvl,
    barLabel: 'EXP',
    barValue: `${s.total} / ${hi}`,
    barFilled: Math.max(1, Math.min(20, Math.round(((s.total - lo) / (hi - lo)) * 20))),
    barSub: `${hi - s.total} contribs to Lv.${lvl + 1}`,
  };
}

function roleChip(x, y, w, iconMap, iconColor, label, t) {
  const h = 23;
  return `
  <path d="${stepped(x, y, w, h, 2)}" fill="${t.chipBorder}"/>
  <path d="${stepped(x + 2, y + 2, w - 4, h - 4, 2)}" fill="${t.chipBg}"/>
  ${pixels(iconMap, x + 8, y + 6, 2, { '#': iconColor })}
  <text x="${x + 24}" y="${y + 15.5}" font-family="${MONO}" font-size="11" font-weight="600" fill="${t.fg}">${escapeXml(label)}</text>`;
}

function renderHeroSvg(s, ghfind, mode) {
  const t = PALETTE[mode];
  const PAD = 4;
  const CW = 648;
  const CH = 304;
  const W = CW + PAD * 2;
  const H = CH + PAD * 2;
  const { lvl, barLabel, barValue, barFilled, barSub } = computeLevel(s, ghfind);
  const streakLabel = s.streak > 0 ? `${s.streak}-day` : '0-day';

  const chips = [
    roleChip(116, 86, 184, PIX.bot, t.accent, 'AI Full-Stack Developer', t),
    roleChip(308, 86, 126, PIX.sparkle, t.hat, 'Wannabe Wizard', t),
    roleChip(442, 86, 166, PIX.globe, t.star, 'Open Source Explorer', t),
  ].join('');

  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Hi there, I'm ${escapeXml(s.login)} — Lv.${lvl} AI Full-Stack Developer">
  <title>${escapeXml(s.login)} — Wizard Profile</title>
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

  ${pixels(PIX.hat, 28, 30, 6, { '#': t.hat, '*': t.star, b: t.band })}
  <text x="116" y="51" font-family="${MONO}" font-size="22" font-weight="700" fill="${t.fg}">Hi there, I'm <tspan fill="${t.hat}">${escapeXml(s.login)}</tspan><tspan class="cursor" fill="${t.accent}">_</tspan></text>
  <text x="116" y="73" font-family="${MONO}" font-size="12.5" font-weight="600" fill="${t.hat}">Lv.${lvl}<tspan font-weight="400" fill="${t.subtle}"> · </tspan><tspan font-weight="400" fill="${t.muted}">class: full-stack</tspan></text>
  ${chips}

  <g class="tw1">${pixels(PIX.sparkLg, 594, 24, 3, { '#': t.hat })}</g>
  <g class="tw2">${pixels(PIX.sparkle, 572, 48, 2, { '#': t.star })}</g>
  <g class="tw3">${pixels(PIX.sparkSm, 616, 56, 2, { '#': t.accent })}</g>

  <line x1="28" y1="128" x2="${W - 28}" y2="128" stroke="${t.dash}" stroke-width="2" stroke-dasharray="4 4"/>

  <text x="28" y="150" font-family="${MONO}" font-size="11" font-weight="700" letter-spacing="0.08em" fill="${t.muted}">▸ ABOUT</text>
  <text x="28" y="170" font-family="${MONO}" font-size="12" fill="${t.fg}">Software developer focused on AI full-stack development and open-source software.</text>

  <text x="28" y="196" font-family="${MONO}" font-size="11" font-weight="700" letter-spacing="0.08em" fill="${t.muted}">▸ EXPLORING</text>
  ${pixels(PIX.questAgent, 28, 206, 2, { '#': t.hat })}
  <text x="45" y="215" font-family="${MONO}" font-size="12" fill="${t.fg}">AI applications &amp; agents</text>
  ${pixels(PIX.questStack, 232, 206, 2, { '#': t.accent })}
  <text x="249" y="215" font-family="${MONO}" font-size="12" fill="${t.fg}">Modern full-stack architectures</text>
  ${pixels(PIX.questTool, 486, 206, 2, { '#': t.star })}
  <text x="503" y="215" font-family="${MONO}" font-size="12" fill="${t.fg}">Developer tooling</text>

  <line x1="28" y1="234" x2="${W - 28}" y2="234" stroke="${t.dash}" stroke-width="2" stroke-dasharray="4 4"/>

  <text x="28" y="256" font-family="${MONO}" font-size="11" font-weight="700" letter-spacing="0.06em" fill="${t.muted}">${barLabel}</text>
  <text x="372" y="256" text-anchor="end" font-family="${MONO}" font-size="11" fill="${t.muted}">${barValue}</text>
  ${segBar(28, 264, 344, 10, 20, barFilled, t.accent, t.off)}
  <text x="28" y="291" font-family="${MONO}" font-size="10.5" fill="${t.subtle}">${escapeXml(barSub)}</text>

  <line x1="396" y1="246" x2="396" y2="294" stroke="${t.dash}" stroke-width="2" stroke-dasharray="4 4"/>

  ${pixels(PIX.flame, 418, 254, 2, { '#': '#F97316' })}
  <text x="438" y="266" font-family="${MONO}" font-size="13" fill="${t.fg}"><tspan font-weight="700">${streakLabel}</tspan> streak</text>
  <text x="438" y="286" font-family="${MONO}" font-size="11" fill="${t.subtle}">best: ${s.longest}d · ${s.total} contribs/yr</text>
</svg>
`;
}

function renderMetricsSvg(s, mode) {
  const t = PALETTE[mode];
  const PAD = 4;
  const CW = 318;
  const CH = 208;
  const W = CW + PAD * 2;
  const H = CH + PAD * 2;

  const statRows = [
    ['commit', 'COMMITS', s.commits],
    ['pr', 'PULL REQS', s.prs],
    ['issue', 'ISSUES', s.issues],
    ['star', 'STARS', s.stars],
    ['repo', 'REPOS', s.repos],
  ]
    .map(([icon, label, val], i) => {
      const y = 64 + i * 31;
      const lineStart = 46 + label.length * 7.2 + 10;
      const lineEnd = W - 26 - String(val).length * 9 - 10;
      return `
  ${pixels(PIX[icon], 24, y - 11, 2, { '#': icon === 'star' ? t.star : t.accent })}
  <text x="46" y="${y}" font-family="${MONO}" font-size="11.5" fill="${t.muted}">${label}</text>
  <line x1="${lineStart.toFixed(1)}" y1="${y - 4}" x2="${lineEnd.toFixed(1)}" y2="${y - 4}" stroke="${t.dash}" stroke-width="2" stroke-dasharray="2 4"/>
  <text x="${W - 24}" y="${y}" text-anchor="end" font-family="${MONO}" font-size="13.5" font-weight="700" fill="${t.fg}">${val}</text>`;
    })
    .join('');

  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(s.login)}'s GitHub Stats">
  <title>${escapeXml(s.login)}'s GitHub Stats</title>
  <path d="${stepped(PAD, PAD, CW, CH, 4)}" fill="${t.secBorder}"/>
  <path d="${stepped(PAD + 2, PAD + 2, CW - 4, CH - 4, 4)}" fill="${t.bg}"/>

  <text x="24" y="33" font-family="${MONO}" font-size="11" font-weight="700" letter-spacing="0.08em" fill="${t.muted}">▸ STATS</text>${statRows}
</svg>
`;
}

function renderSpellbookSvg(s, mode) {
  const t = PALETTE[mode];
  const PAD = 4;
  const CW = 318;
  const CH = 208;
  const W = CW + PAD * 2;
  const H = CH + PAD * 2;

  const spells = s.languages
    .slice(0, 4)
    .map((l, i) => {
      const y = 62 + i * 38;
      return `
  <text x="24" y="${y}" font-family="${MONO}" font-size="11.5" font-weight="600" fill="${t.fg}">${escapeXml(l.name)}</text>
  <text x="${W - 24}" y="${y}" text-anchor="end" font-family="${MONO}" font-size="11" fill="${t.muted}">${l.pct.toFixed(1)}%</text>
  ${segBar(24, y + 8, CW - 40, 8, 20, Math.max(1, Math.round(l.pct / 5)), langColor(l, t), t.off)}`;
    })
    .join('');

  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(s.login)}'s Spellbook">
  <title>${escapeXml(s.login)}'s Spellbook</title>
  <path d="${stepped(PAD, PAD, CW, CH, 4)}" fill="${t.secBorder}"/>
  <path d="${stepped(PAD + 2, PAD + 2, CW - 4, CH - 4, 4)}" fill="${t.bg}"/>

  <text x="24" y="33" font-family="${MONO}" font-size="11" font-weight="700" letter-spacing="0.08em" fill="${t.muted}">▸ SPELLBOOK</text>${spells}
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
  for (const mode of ['light', 'dark']) {
    writeFileSync(resolve(ASSETS_DIR, `stats-hero-${mode}.svg`), renderHeroSvg(stats, ghfind, mode), 'utf8');
    writeFileSync(resolve(ASSETS_DIR, `stats-metrics-${mode}.svg`), renderMetricsSvg(stats, mode), 'utf8');
    writeFileSync(resolve(ASSETS_DIR, `stats-spellbook-${mode}.svg`), renderSpellbookSvg(stats, mode), 'utf8');
  }

  const lvlInfo = ghfind ? `Lv.${Math.floor(ghfind.score)} (ghfind ${ghfind.score.toFixed(1)})` : `Lv.${Math.floor(Math.sqrt(stats.total))} (fallback)`;
  console.log(`Generated hierarchical stats SVGs (light & dark) for @${stats.login} | ${lvlInfo}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
