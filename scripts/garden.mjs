// Builds assets/garden-beds.svg and assets/growing-season.svg from your GitHub data.
// Run: GITHUB_TOKEN=... GITHUB_USER=you node scripts/garden.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert';

const W = 1100;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function streaks(counts) {
  let longest = 0, run = 0;
  for (const c of counts) { run = c > 0 ? run + 1 : 0; longest = Math.max(longest, run); }
  let i = counts.length - 1, current = 0;
  if (counts[i] === 0) i--; // today not watered yet doesn't break the streak
  while (i >= 0 && counts[i] > 0) { current++; i--; }
  return { current, longest };
}
assert.deepStrictEqual(streaks([1, 1, 0, 2, 3, 0]), { current: 2, longest: 2 });
assert.deepStrictEqual(streaks([0, 1, 1, 1, 0, 1]), { current: 1, longest: 3 });

function card(h, title, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" font-family="JetBrains Mono, Consolas, Menlo, monospace">
<rect x="0.5" y="0.5" width="${W - 1}" height="${h - 1}" rx="12" fill="#0d1117" stroke="#30363d"/>
<text x="60" y="58" fill="#7d8590" font-size="15">// ${esc(title)}</text>
${body}</svg>`;
}

function gardenBeds(langs) {
  const rows = langs.map((l, i) => {
    const y = 110 + i * 40, w = Math.max(8, (675 * l.pct) / 100);
    return `<text x="60" y="${y + 5}" fill="#e6edf3" font-size="16">${esc(l.name)}</text>
<rect x="303" y="${y - 3}" width="675" height="6" rx="3" fill="#21262d"/>
<rect x="303" y="${y - 3}" width="${w}" height="6" rx="3" fill="${l.color}"/>
<text x="1040" y="${y + 5}" fill="#7d8590" font-size="15" text-anchor="end">${l.pct}%</text>`;
  });
  return card(120 + langs.length * 40, 'top_languages', rows.join('\n'));
}

function growingSeason(weeks, s) {
  const fill = { NONE: '#161b22', FIRST_QUARTILE: '#0e4429', SECOND_QUARTILE: '#006d32', THIRD_QUARTILE: '#26a641', FOURTH_QUARTILE: '#39d353' };
  const cells = weeks.flatMap((w, x) => w.contributionDays.map((d) =>
    `<rect x="${60 + x * 20}" y="${95 + new Date(d.date).getUTCDay() * 20}" width="16" height="16" rx="3" fill="${fill[d.contributionLevel]}"><title>${d.date}: ${d.contributionCount}</title></rect>`));
  const stat = (i, key, value) => `<text x="665" y="${110 + i * 45}" font-size="17"><tspan fill="#79c0ff">${key}</tspan><tspan fill="#7d8590"> = </tspan><tspan fill="#e6edf3">${value}</tspan><tspan fill="#7d8590">;</tspan></text>`;
  return card(265, `activity · last ${weeks.length} weeks`, cells.join('') +
    stat(0, 'current_streak', `${s.current}d`) + stat(1, 'longest_streak', `${s.longest}d`) + stat(2, `contributions_${new Date().getUTCFullYear()}`, s.year.toLocaleString('en-US')));
}

const { GITHUB_TOKEN, GITHUB_USER } = process.env;
if (!GITHUB_TOKEN || !GITHUB_USER) throw new Error('Set GITHUB_TOKEN and GITHUB_USER');
const yearStart = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1)).toISOString();
const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { Authorization: `bearer ${GITHUB_TOKEN}`, 'User-Agent': 'garden-readme' },
  body: JSON.stringify({ query: `{ user(login: "${GITHUB_USER}") {
    repositories(ownerAffiliations: OWNER, isFork: false, first: 100) { nodes { languages(first: 10) { edges { size node { name color } } } } }
    cal: contributionsCollection { contributionCalendar { weeks { contributionDays { date contributionCount contributionLevel } } } }
    year: contributionsCollection(from: "${yearStart}") { contributionCalendar { totalContributions } } } }` }),
});
const json = await res.json();
if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors ?? json));
const u = json.data.user;

const bytes = {};
for (const r of u.repositories.nodes) for (const e of r.languages.edges) {
  bytes[e.node.name] ??= { size: 0, color: e.node.color ?? '#8b949e' };
  bytes[e.node.name].size += e.size;
}
const total = Object.values(bytes).reduce((a, b) => a + b.size, 0) || 1;
const langs = Object.entries(bytes).sort((a, b) => b[1].size - a[1].size).slice(0, 5)
  .map(([name, v]) => ({ name, color: v.color, pct: Math.round((v.size / total) * 100) }));

const allWeeks = u.cal.contributionCalendar.weeks;
const s = streaks(allWeeks.flatMap((w) => w.contributionDays.map((d) => d.contributionCount)));
s.year = u.year.contributionCalendar.totalContributions;

mkdirSync('assets', { recursive: true });
writeFileSync('assets/garden-beds.svg', gardenBeds(langs));
writeFileSync('assets/growing-season.svg', growingSeason(allWeeks.slice(-26), s));
console.log('Planted', langs.map((l) => l.name).join(', '), s);
