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

function renderWizardSvg(s, ghfind, mode) {
  const t = PALETTE[mode];
  const PAD = 4;
  const CW = 368;
  const CH = 288;
  const W = CW + PAD * 2;
  const H = CH + PAD * 2;
  const { lvl, barLabel, barValue, barFilled, barSub } = computeLevel(s, ghfind);
  const streakLabel = s.streak > 0 ? `${s.streak}-day` : '0-day';

  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(s.login)}'s Wizard Sheet">
  <title>${escapeXml(s.login)}'s Wizard Sheet</title>
  <path d="${stepped(PAD, PAD, CW, CH, 4)}" fill="${t.ink}"/>
  <path d="${stepped(PAD + 3, PAD + 3, CW - 6, CH - 6, 4)}" fill="${t.bg}"/>

  <text x="26" y="34" font-family="${MONO}" font-size="11" font-weight="700" letter-spacing="0.08em" fill="${t.muted}">▸ WIZARD SHEET</text>

  ${pixels(PIX.hat, 26, 50, 6, { '#': t.hat, '*': t.star, b: t.band })}
  <text x="114" y="76" font-family="${MONO}" font-size="20" font-weight="700" fill="${t.fg}">${escapeXml(s.login)}</text>
  <text x="114" y="98" font-family="${MONO}" font-size="13" font-weight="600" fill="${t.hat}">Lv.${lvl}</text>
  <text x="114" y="117" font-family="${MONO}" font-size="11.5" fill="${t.muted}">class: full-stack</text>

  <text x="26" y="156" font-family="${MONO}" font-size="11" font-weight="700" letter-spacing="0.06em" fill="${t.muted}">${barLabel}</text>
  <text x="${W - 26}" y="156" text-anchor="end" font-family="${MONO}" font-size="11" fill="${t.muted}">${barValue}</text>
  ${segBar(26, 165, CW - 44, 11, 20, barFilled, t.accent, t.off)}
  <text x="26" y="194" font-family="${MONO}" font-size="11" fill="${t.subtle}">${escapeXml(barSub)}</text>

  <line x1="26" y1="216" x2="${W - 26}" y2="216" stroke="${t.dash}" stroke-width="2" stroke-dasharray="4 4"/>

  ${pixels(PIX.flame, 26, 238, 2, { '#': '#F97316' })}
  <text x="48" y="250" font-family="${MONO}" font-size="13" fill="${t.fg}"><tspan font-weight="700">${streakLabel}</tspan> streak</text>
  <text x="48" y="269" font-family="${MONO}" font-size="11" fill="${t.subtle}">best: ${s.longest}d · ${s.total} contribs/yr</text>
</svg>
`;
}

function renderMetricsSvg(s, mode) {
  const t = PALETTE[mode];
  const PAD = 4;
  const CW = 368;
  const CH = 212;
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
      const y = 66 + i * 32;
      const lineStart = 48 + label.length * 7.4 + 10;
      const lineEnd = W - 26 - String(val).length * 9 - 10;
      return `
  ${pixels(PIX[icon], 26, y - 11, 2, { '#': icon === 'star' ? t.star : t.accent })}
  <text x="48" y="${y}" font-family="${MONO}" font-size="12" fill="${t.muted}">${label}</text>
  <line x1="${lineStart.toFixed(1)}" y1="${y - 4}" x2="${lineEnd.toFixed(1)}" y2="${y - 4}" stroke="${t.dash}" stroke-width="2" stroke-dasharray="2 4"/>
  <text x="${W - 26}" y="${y}" text-anchor="end" font-family="${MONO}" font-size="14" font-weight="700" fill="${t.fg}">${val}</text>`;
    })
    .join('');

  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(s.login)}'s GitHub Stats">
  <title>${escapeXml(s.login)}'s GitHub Stats</title>
  <path d="${stepped(PAD, PAD, CW, CH, 4)}" fill="${t.ink}"/>
  <path d="${stepped(PAD + 3, PAD + 3, CW - 6, CH - 6, 4)}" fill="${t.bg}"/>

  <text x="26" y="34" font-family="${MONO}" font-size="11" font-weight="700" letter-spacing="0.08em" fill="${t.muted}">▸ STATS</text>${statRows}
</svg>
`;
}

function renderSpellbookSvg(s, mode) {
  const t = PALETTE[mode];
  const PAD = 4;
  const CW = 368;
  const CH = 212;
  const W = CW + PAD * 2;
  const H = CH + PAD * 2;

  const spells = s.languages
    .slice(0, 4)
    .map((l, i) => {
      const y = 64 + i * 39;
      return `
  <text x="26" y="${y}" font-family="${MONO}" font-size="12" font-weight="600" fill="${t.fg}">${escapeXml(l.name)}</text>
  <text x="${W - 26}" y="${y}" text-anchor="end" font-family="${MONO}" font-size="11.5" fill="${t.muted}">${l.pct.toFixed(1)}%</text>
  ${segBar(26, y + 8, CW - 44, 9, 20, Math.max(1, Math.round(l.pct / 5)), langColor(l, t), t.off)}`;
    })
    .join('');

  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(s.login)}'s Spellbook">
  <title>${escapeXml(s.login)}'s Spellbook</title>
  <path d="${stepped(PAD, PAD, CW, CH, 4)}" fill="${t.ink}"/>
  <path d="${stepped(PAD + 3, PAD + 3, CW - 6, CH - 6, 4)}" fill="${t.bg}"/>

  <text x="26" y="34" font-family="${MONO}" font-size="11" font-weight="700" letter-spacing="0.08em" fill="${t.muted}">▸ SPELLBOOK</text>${spells}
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
    writeFileSync(resolve(ASSETS_DIR, `stats-wizard-${mode}.svg`), renderWizardSvg(stats, ghfind, mode), 'utf8');
    writeFileSync(resolve(ASSETS_DIR, `stats-metrics-${mode}.svg`), renderMetricsSvg(stats, mode), 'utf8');
    writeFileSync(resolve(ASSETS_DIR, `stats-spellbook-${mode}.svg`), renderSpellbookSvg(stats, mode), 'utf8');
  }

  const lvlInfo = ghfind ? `Lv.${Math.floor(ghfind.score)} (ghfind ${ghfind.score.toFixed(1)})` : `Lv.${Math.floor(Math.sqrt(stats.total))} (fallback)`;
  console.log(`Generated responsive stats SVGs (light & dark) for @${stats.login} | ${lvlInfo}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
