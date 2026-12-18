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
  const blades = [];
  for (let x = 50, i = 0; x < W - 40; x += 61, i++) {
    const tall = 22 + ((i * 37) % 20), lean = ((i * 13) % 11) - 5;
    blades.push(`<path d="M${x} ${h} Q${x + lean} ${h - tall / 2} ${x + lean * 2 + 3} ${h - tall}" />`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" font-family="Segoe UI, Ubuntu, Helvetica, Arial, sans-serif">
<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c2940"/><stop offset="1" stop-color="#22361f"/></linearGradient>
<clipPath id="r"><rect width="${W}" height="${h}" rx="24"/></clipPath></defs>
<g clip-path="url(#r)"><rect width="${W}" height="${h}" fill="url(#bg)"/>
<g stroke="#4f8a3a" stroke-width="2.5" fill="none" stroke-linecap="round">${blades.join('')}</g></g>
<text x="60" y="62" fill="#8fd16a" font-size="15" font-weight="800" letter-spacing="2">✿ ${esc(title)}</text>
${body}</svg>`;
}

function gardenBeds(langs) {
  const rows = langs.map((l, i) => {
    const y = 130 + i * 45, w = Math.max(20, (675 * l.pct) / 100);
    return `<rect x="60" y="${y - 13}" width="26" height="26" rx="5" fill="${l.color}"/>
<text x="73" y="${y + 4}" fill="#10151c" font-size="11" font-weight="800" text-anchor="middle">${esc(l.name.slice(0, 2).toUpperCase())}</text>
<text x="101" y="${y + 6}" fill="#f2f5f0" font-size="18" font-weight="700">${esc(l.name)}</text>
<rect x="303" y="${y - 10}" width="675" height="20" rx="10" fill="#3b4b42"/>
<rect x="303" y="${y - 10}" width="${w}" height="20" rx="10" fill="${l.color}"/>
<text x="1072" y="${y + 6}" fill="#b9d6a8" font-size="16" font-weight="700" text-anchor="end">${l.pct}%</text>`;
  });
  return card(160 + langs.length * 45, 'GARDEN BEDS', rows.join('\n'));
}

function growingSeason(weeks, s) {
  const fill = { NONE: '#2b3838', FIRST_QUARTILE: '#3a5a2a', SECOND_QUARTILE: '#4a7230', THIRD_QUARTILE: '#64993f', FOURTH_QUARTILE: '#8fd16a' };
  const max = Math.max(...weeks.flatMap((w) => w.contributionDays.map((d) => d.contributionCount)));
  const cells = weeks.flatMap((w, x) => w.contributionDays.map((d) => {
    const c = d.contributionCount > 0 && d.contributionCount === max ? '#f2d06b' : fill[d.contributionLevel];
    return `<rect x="${60 + x * 20}" y="${105 + new Date(d.date).getUTCDay() * 20}" width="16" height="16" rx="3" fill="${c}"><title>${d.date}: ${d.contributionCount}</title></rect>`;
  }));
  const stat = (i, label, value) => `<text x="665" y="${110 + i * 70}" fill="#9fc79a" font-size="13" font-family="Consolas, monospace" letter-spacing="2">${label}</text>
<text x="665" y="${145 + i * 70}" fill="#f2f5f0" font-size="28" font-weight="800">${value}</text>`;
  return card(330, `GROWING SEASON · ${weeks.length} WEEKS`, cells.join('') +
    stat(0, 'WATERED IN A ROW', `${s.current} days`) + stat(1, 'LONGEST BLOOM', `${s.longest} days`) + stat(2, 'SEEDS THIS YEAR', s.year.toLocaleString('en-US')));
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
