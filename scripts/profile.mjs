// Draws the profile README cards as animated SVGs from live GitHub data.
// Usage: node scripts/profile.mjs <username>   (GITHUB_TOKEN optional)
import { mkdirSync, writeFileSync } from 'node:fs';

const USER = process.argv[2] || process.env.GITHUB_REPOSITORY_OWNER;
if (!USER) throw new Error('Pass a GitHub username');
const TOKEN = process.env.GITHUB_TOKEN;

// ---------- edit me ----------
const NAME = 'Aayush Karki';
const TAGLINE = 'Full-stack web apps, from database to interface.';
const PROJECTS = [
  { repo: 'HRIS', text: ['Multi-tenant HR system growing', 'into a full ERP platform.'], tags: ['fastapi', 'postgresql', 'react'] },
  { repo: 'AMS', text: ['Attendance management with', 'shift-aware clock in and out.'], tags: ['fastapi', 'react', 'docker'] },
  { repo: 'RagChatbot', text: ['Chat with your own documents,', 'with cited sources.'], tags: ['rag', 'chromadb', 'langchain'] },
  { repo: 'MyPortfolio', text: ['Interactive 3D portfolio, adapted', 'from an open-source template.'], tags: ['three.js', 'react', 'gsap'] },
];

// ---------- data ----------
const auth = TOKEN ? { authorization: `bearer ${TOKEN}` } : {};
async function get(url, headers = {}) {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`${url} returned ${res.status}`);
  return res;
}
const api = async path => (await get(`https://api.github.com${path}`, auth)).json();

async function calendarFromApi() {
  const query = `query($u:String!){user(login:$u){contributionsCollection{contributionCalendar{
    weeks{contributionDays{date contributionCount}}}}}}`;
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { ...auth, 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables: { u: USER } }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`GraphQL failed: ${JSON.stringify(json.errors || json)}`);
  return json.data.user.contributionsCollection.contributionCalendar.weeks
    .flatMap(w => w.contributionDays).map(d => ({ date: d.date, count: d.contributionCount }));
}
async function calendarFromPage() {
  const html = await (await get(`https://github.com/users/${USER}/contributions`)).text();
  const counts = new Map();
  for (const [, id, text] of html.matchAll(/<tool-tip[^>]*for="([^"]+)"[^>]*>([^<]*)/g))
    counts.set(id, parseInt(text.replace(/,/g, ''), 10) || 0);
  return [...html.matchAll(/<td[^>]*data-date="([^"]+)"[^>]*id="([^"]+)"/g)]
    .map(([, date, id]) => ({ date, count: counts.get(id) ?? 0 }));
}

const [days, repos, avatar] = await Promise.all([
  TOKEN ? calendarFromApi() : calendarFromPage(),
  api(`/users/${USER}/repos?per_page=100`),
  get(`https://github.com/${USER}.png?size=200`).then(async r =>
    `data:${r.headers.get('content-type')};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`),
]);
days.sort((a, b) => a.date.localeCompare(b.date));
if (days.length < 300) throw new Error(`Only parsed ${days.length} days, refusing to draw`);

const own = repos.filter(r => !r.fork);
const langs = Object.fromEntries(await Promise.all(own.map(async r => [r.name, await api(`/repos/${USER}/${r.name}/languages`)])));
const bytes = {};
for (const l of Object.values(langs)) for (const [k, v] of Object.entries(l)) bytes[k] = (bytes[k] || 0) + v;
const topLangs = Object.entries(bytes).sort((a, b) => b[1] - a[1]).map(([k]) => k);

const total = days.reduce((s, d) => s + d.count, 0);
const best = days.reduce((a, b) => (b.count > a.count ? b : a));
const active = days.filter(d => d.count).length;
let streak = 0, run = 0;
for (const d of days) { run = d.count ? run + 1 : 0; streak = Math.max(streak, run); }
const byMonth = {};
for (const d of days) byMonth[d.date.slice(0, 7)] = (byMonth[d.date.slice(0, 7)] || 0) + d.count;

// ---------- shared look ----------
const f = n => String(+n.toFixed(1));
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const num = n => n.toLocaleString('en-US');
const when = (s, o) => new Date(s).toLocaleDateString('en-US', { timeZone: 'UTC', ...o });
const MINT = '#7ff0d4', INK = '#f1fbf8', SOFT = '#a5cfc6', VIOLET = '#a78bfa', BLUE = '#6d9bff', GOLD = '#ffd479';
const DOT = { TypeScript: '#4b8fe0', JavaScript: '#f1e05a', Python: '#5b9bd5', HTML: '#e8683f', CSS: '#9a6bdb', Dockerfile: '#5aa7b8' };

function card(w, h, label, body, css = '') {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">
<style>
text{font-family:ui-sans-serif,-apple-system,"Segoe UI",Helvetica,Arial,sans-serif}
.m{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.glow{animation:drift 14s ease-in-out infinite alternate}
.pulse{animation:pulse 2.4s ease-in-out infinite}
.in{animation:in .8s ease-out both}
.gx{transform-box:fill-box;transform-origin:left;animation:gx 1.2s cubic-bezier(.2,.9,.25,1) .4s both}
.gy{transform-box:fill-box;transform-origin:bottom;animation:gy .9s cubic-bezier(.2,.9,.25,1) both}
@keyframes drift{to{transform:translate(${f(w * 0.3)}px,20px)}}
@keyframes pulse{50%{opacity:.25}}
@keyframes in{from{opacity:0;transform:translateY(10px)}}
@keyframes gx{from{transform:scaleX(0)}}
@keyframes gy{from{transform:scaleY(0)}}
${css}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
</style>
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1c5a50"/><stop offset=".55" stop-color="#174640"/><stop offset="1" stop-color="#1d3f5c"/></linearGradient>
<radialGradient id="hl"><stop offset="0" stop-color="#4fd1b0" stop-opacity=".42"/><stop offset="1" stop-color="#4fd1b0" stop-opacity="0"/></radialGradient>
<radialGradient id="vi"><stop offset="0" stop-color="#6b5bd6" stop-opacity=".5"/><stop offset="1" stop-color="#6b5bd6" stop-opacity="0"/></radialGradient>
<clipPath id="c"><rect width="${w}" height="${h}" rx="22"/></clipPath>
</defs>
<g clip-path="url(#c)"><rect width="${w}" height="${h}" fill="url(#bg)"/>
<ellipse class="glow" cx="${f(w * 0.25)}" cy="0" rx="${f(w * 0.32)}" ry="${f(h * 0.7)}" fill="url(#hl)"/>
<ellipse cx="${w}" cy="${h}" rx="${f(w * 0.3)}" ry="${f(h * 0.6)}" fill="url(#vi)"/>
${body}</g>
<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="21" fill="none" stroke="#5fd6bb" stroke-opacity=".4" stroke-width="2"/>
</svg>`;
}
const panel = (x, y, w, h, r = 18) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="#0a1e22" fill-opacity=".82" stroke="#5fd6bb" stroke-opacity=".35" stroke-width="1.5"/>`;

// ---------- header ----------
function header() {
  let x = 64;
  const pills = topLangs.slice(0, 4).map((l, i) => {
    const w = 62 + l.length * 10.6;
    const s = `<g class="in" style="animation-delay:${0.4 + i * 0.12}s"><rect x="${x}" y="222" width="${f(w)}" height="42" rx="21" fill="#17383a" stroke="#5fd6bb" stroke-opacity=".45" stroke-width="1.5"/>`
      + `<circle cx="${x + 22}" cy="243" r="6" fill="${DOT[l] || MINT}"/><text x="${x + 38}" y="249.500" font-size="18" font-weight="600" fill="${INK}">${esc(l)}</text></g>`;
    x += Math.round(w) + 14;
    return s;
  }).join('');
  return card(1200, 320, `${NAME}, @${USER}. ${TAGLINE}`, `${panel(32, 32, 1136, 256)}
<clipPath id="av"><circle cx="130" cy="130" r="64"/></clipPath>
<image href="${avatar}" x="66" y="66" width="128" height="128" clip-path="url(#av)"/>
<circle cx="130" cy="130" r="66" fill="none" stroke="#2f6d62" stroke-width="4"/>
<circle class="orbit" cx="130" cy="130" r="66" fill="none" stroke="${MINT}" stroke-width="4" stroke-linecap="round" stroke-dasharray="110 305"/>
<g class="in"><text class="m" x="226" y="92" font-size="19" fill="${MINT}">@${esc(USER)}</text>
<text x="224" y="146" font-size="54" font-weight="800" letter-spacing="-1.500" fill="${INK}">${esc(NAME)}</text>
<text x="226" y="184" font-size="22" fill="${SOFT}">${esc(TAGLINE)}</text></g>
${pills}
<g class="in" style="animation-delay:.3s" text-anchor="middle"><text x="1030" y="154" font-size="64" font-weight="800" letter-spacing="-1" fill="${MINT}">${num(total)}</text>
<text x="1030" y="188" font-size="18" fill="${SOFT}">contributions</text></g>
<circle class="pulse" cx="1140" cy="60" r="5" fill="${MINT}"/>`,
  `.orbit{transform-origin:130px 130px;animation:orbit 7s linear infinite}
@keyframes orbit{to{transform:rotate(360deg)}}`);
}

// ---------- city ----------
function city() {
  const W = 1200, H = 620, UX = 13.1, UY = 7.3, OX = 432, OY = 118;
  const P = (w, d, z = 0) => [OX + (w - d) * UX, OY + (w + d) * UY - z];
  const poly = (a, fill, x = '') => `<polygon points="${a.map(p => p.map(f).join(',')).join(' ')}" fill="${fill}"${x}/>`;
  const box = (w0, w1, d0, d1, z0, z1, [left, right, top]) =>
    poly([P(w0, d1, z0), P(w1, d1, z0), P(w1, d1, z1), P(w0, d1, z1)], left)
    + poly([P(w1, d0, z0), P(w1, d1, z0), P(w1, d1, z1), P(w1, d0, z1)], right)
    + poly([P(w0, d0, z1), P(w1, d0, z1), P(w1, d1, z1), P(w0, d1, z1)], top);
  const shades = [
    ['#1a4d47', '#164139', '#25645a'], ['#2f8f7c', '#236d5f', '#4db69e'], ['#3fae96', '#2e8472', '#66cfb5'],
    ['#5cc9b0', '#419a86', '#8ae6cf'], ['#7fdfc8', '#58b39e', '#b6f7e6'],
  ];
  const offset = new Date(days[0].date).getUTCDay();
  const height = c => 14 + 150 * (c / Math.max(best.count, 8)) ** 0.72;
  const cells = days.map((d, i) => ({ ...d, w: Math.floor((i + offset) / 7), k: (i + offset) % 7 }));
  const weeks = cells.at(-1).w + 1;
  const o = [];

  // base slab, then a light that runs along its front edge
  o.push(poly([P(-0.6, 7.6, -34), P(weeks + 0.6, 7.6, -34), P(weeks + 0.6, -0.6, -34), P(-0.6, -0.6, -34)], '#041210', ' opacity=".35"'));
  o.push(box(-0.6, weeks + 0.6, -0.6, 7.6, -14, 0, ['#123a36', '#0e2e2b', '#0f3431']));
  const [e0, e1] = [P(-0.6, 7.6, -7), P(weeks + 0.6, 7.6, -7)];
  for (const delay of [0, 3])
    o.push(`<path class="run" style="animation-delay:-${delay}s" d="M${e0.map(f)}L${e1.map(f)}" pathLength="100" stroke="${delay ? VIOLET : MINT}" stroke-width="3" stroke-linecap="round" stroke-dasharray="6 114"/>`);

  let last = '';
  for (const c of cells) {
    const m = when(c.date, { month: 'short' });
    if (m === last) continue;
    if (last && c.w < weeks - 1) {
      const [x, y] = P(c.w + 0.5, 8.4, -20);
      o.push(`<text x="${f(x)}" y="${f(y)}" text-anchor="end" font-size="16" fill="${SOFT}">${m}</text>`);
    }
    last = m;
  }

  // weeks and weekdays both run toward the camera, so this order paints far to near
  for (const c of cells.sort((a, b) => a.w - b.w || a.k - b.k)) {
    const [x0, x1, y0, y1] = [c.w + 0.06, c.w + 0.94, c.k + 0.06, c.k + 0.94];
    if (!c.count) { o.push(box(x0, x1, y0, y1, 0, 3, shades[0])); continue; }
    const h = height(c.count), r = c.count / best.count;
    const isBest = c.date === best.date;
    const shade = isBest ? ['#f0b84e', '#c48c2e', '#ffe2a0'] : shades[r > 0.5 ? 4 : r > 0.25 ? 3 : r > 0.09 ? 2 : 1];
    let s = box(x0, x1, y0, y1, 0, h, shade), i = 0;
    for (let z = 9; z + 6 < h; z += 9) for (const u of [0.2, 0.56]) { // windows on both walls
      i++;
      const lit = (c.w * 7 + c.k * 13 + i * 5) % 9;
      const cls = lit === 0 ? ` class="tw" style="animation-delay:-${(c.w + i) % 8}s"` : '';
      const fill = lit < 3 ? '#fff3c4' : '#0c3a35', op = lit < 3 ? '' : ' opacity=".32"';
      s += poly([P(x0 + u, y1, z), P(x0 + u + 0.2, y1, z), P(x0 + u + 0.2, y1, z + 4), P(x0 + u, y1, z + 4)], fill, op + cls);
      s += poly([P(x1, y0 + u, z), P(x1, y0 + u + 0.2, z), P(x1, y0 + u + 0.2, z + 4), P(x1, y0 + u, z + 4)], fill, op);
    }
    const [bx, by] = P(c.w + 0.5, c.k + 0.94);
    o.push(`<g class="up" style="transform-origin:${f(bx)}px ${f(by)}px;animation-delay:${f(0.2 + c.w * 0.03 + c.k * 0.04)}s">${s}</g>`);
  }

  // busiest day marker
  const b = cells.find(c => c.date === best.date), [tx, ty] = P(b.w + 0.5, b.k + 0.5, height(best.count));
  const flip = tx > W - 260 ? -1 : 1;
  o.push(`<g class="late"><path d="M${f(tx)},${f(ty)}v-34h${26 * flip}" fill="none" stroke="${GOLD}" stroke-width="2"/>`
    + `<circle class="pulse" cx="${f(tx)}" cy="${f(ty)}" r="4.500" fill="${GOLD}"/>`
    + `<g text-anchor="${flip > 0 ? 'start' : 'end'}"><text x="${f(tx + 34 * flip)}" y="${f(ty - 32)}" font-size="22" font-weight="700" fill="${GOLD}">${best.count} in one day</text>`
    + `<text x="${f(tx + 34 * flip)}" y="${f(ty - 9)}" font-size="18" fill="${INK}">${when(best.date, { month: 'long', day: 'numeric' })}</text></g></g>`);

  for (let i = 0; i < 22; i++)
    o.push(`<circle class="mote" style="animation-delay:-${f(i * 1.7 % 11)}s" cx="${(i * 173) % W}" cy="${120 + (i * 97) % 460}" r="${f(1.2 + (i % 3) * 0.6)}" fill="${MINT}"/>`);

  return card(W, H, `Contribution city: ${total} contributions in the last year, ${active} active days, busiest day ${best.count}.`,
    `<rect width="${W}" height="${H}" fill="#0a1e22" opacity=".35"/>${o.join('\n')}
<text class="m" x="48" y="66" font-size="18" letter-spacing="1" fill="${MINT}">contribution city</text>
<text x="46" y="122" font-size="56" font-weight="800" letter-spacing="-1" fill="${INK}">${num(total)}</text>
<text x="48" y="154" font-size="20" fill="${SOFT}">contributions in the last year</text>
<text x="48" y="528" font-size="20" fill="${INK}">${active} active days</text>
<text x="48" y="556" font-size="20" fill="${INK}">${streak}-day best streak</text>`,
  `.up{animation:up 1.1s cubic-bezier(.2,1.2,.3,1) both}
.late{animation:in .8s ease-out 2.4s both}
.tw{animation:tw 8s steps(1) infinite}
.run{animation:run 6s linear infinite}
.mote{animation:mote 11s linear infinite}
@keyframes up{from{transform:scaleY(0)}}
@keyframes tw{0%,100%{opacity:1}40%{opacity:.1}75%{opacity:1}88%{opacity:.1}}
@keyframes run{from{stroke-dashoffset:6}to{stroke-dashoffset:-104}}
@keyframes mote{0%{transform:translateY(40px);opacity:0}30%,60%{opacity:.55}100%{transform:translateY(-70px);opacity:0}}`);
}

// ---------- stats: each small graphic shows real data ----------
function stats() {
  const months = Object.values(byMonth).slice(-12), peak = Math.max(...months, 1);
  const barW = 208;
  const track = `<rect y="0" width="${barW}" height="10" rx="5" fill="#20413f"/>`;
  const repoLangs = {};
  for (const r of own) if (r.language) repoLangs[r.language] = (repoLangs[r.language] || 0) + 1;
  const mix = Object.entries(repoLangs).sort((a, b) => b[1] - a[1]), sum = mix.reduce((s, [, n]) => s + n, 0) || 1;
  let mx = 0;
  const pip = Math.min(24, (barW - (streak - 1) * 6) / Math.max(streak, 1));
  const items = [
    ['Contributions', num(total), MINT, months.map((n, i) => `<rect class="gy" style="animation-delay:${f(0.3 + i * 0.06)}s" x="${f(i * 17.6)}" y="${f(10 - Math.max(3, 40 * n / peak))}" width="12" height="${f(Math.max(3, 40 * n / peak))}" rx="2" fill="${MINT}"/>`).join(''), 'by month'],
    ['Active days', num(active), VIOLET, `${track}<rect class="gx" width="${f(barW * active / days.length)}" height="10" rx="5" fill="${VIOLET}"/>`, `${Math.round(100 * active / days.length)}% of the year`],
    ['Best streak', `${streak} days`, BLUE, Array.from({ length: Math.min(streak, 30) }, (_, i) => `<rect class="in" style="animation-delay:${f(0.4 + i * 0.12)}s" x="${f(i * (pip + 6))}" width="${f(Math.max(pip, 2))}" height="10" rx="3" fill="${BLUE}"/>`).join(''), 'in a row'],
    ['Public repos', num(own.length), GOLD, `<g class="gx">${mix.map(([l, n]) => { const w = barW * n / sum, s = `<rect x="${f(mx)}" width="${f(w - 3)}" height="10" rx="3" fill="${DOT[l] || GOLD}"/>`; mx += w; return s; }).join('')}</g>`, 'by main language'],
  ];
  return card(1200, 310, `${total} contributions, ${active} active days, ${streak}-day best streak, ${own.length} public repos.`,
    items.map(([k, v, c, g, note], i) => {
      const x = 32 + i * 288;
      return `${panel(x, 32, 272, 246)}<text x="${x + 28}" y="76" font-size="20" font-weight="600" fill="${SOFT}">${k}</text>
<text class="in" x="${x + 27}" y="134" font-size="50" font-weight="800" letter-spacing="-1" fill="${c}">${v}</text>
<g transform="translate(${x + 28},${200})">${g}</g><text x="${x + 28}" y="248" font-size="18" fill="${SOFT}">${note}</text>`;
    }).join('\n'));
}

// ---------- one card per project, so each can link to its repo ----------
function project({ repo, text, tags }) {
  const r = repos.find(x => x.name === repo);
  if (!r) throw new Error(`Repo ${repo} not found`);
  const l = Object.entries(langs[repo] || {}), all = l.reduce((s, [, n]) => s + n, 0) || 1;
  const [lang, n] = l.sort((a, b) => b[1] - a[1])[0] || ['None', 0], pct = Math.round(100 * n / all);
  const C = 2 * Math.PI * 44;
  let x = 48;
  const pills = tags.map(t => {
    const w = 28 + t.length * 10.3, s = `<rect x="${f(x)}" y="196" width="${f(w)}" height="34" rx="17" fill="#17383a" stroke="#5fd6bb" stroke-opacity=".4"/><text class="m" x="${f(x + 14)}" y="219" font-size="17" fill="${MINT}">${esc(t)}</text>`;
    x += w + 10;
    return s;
  }).join('');
  const stars = r.stargazers_count ? `${r.stargazers_count} star${r.stargazers_count > 1 ? 's' : ''}, ` : '';
  return card(590, 300, `${repo}: ${text.join(' ')}`, `${panel(16, 16, 558, 268)}
<text class="m" x="48" y="78" font-size="30" font-weight="700" fill="${INK}">${esc(repo)}<tspan class="cur" fill="${MINT}">_</tspan></text>
${text.map((t, i) => `<text x="48" y="${120 + i * 28}" font-size="21" fill="${SOFT}">${esc(t)}</text>`).join('')}
${pills}<text x="48" y="262" font-size="17" fill="${SOFT}">${stars}updated ${when(r.pushed_at, { month: 'short', year: 'numeric' })}</text>
<circle cx="492" cy="104" r="44" fill="none" stroke="#20413f" stroke-width="10"/>
<circle class="ring" cx="492" cy="104" r="44" fill="none" stroke="${DOT[lang] || MINT}" stroke-width="10" stroke-dasharray="${f(C * pct / 100)} ${f(C)}" transform="rotate(-90 492 104)"/>
<text x="492" y="111" text-anchor="middle" font-size="21" font-weight="700" fill="${INK}">${pct}%</text>
<text x="492" y="176" text-anchor="middle" font-size="17" fill="${SOFT}">${esc(lang)}</text>`,
  `.cur{animation:pulse 1.1s steps(1) infinite}
.ring{animation:ring 1.6s ease-out .3s both}
@keyframes ring{from{stroke-dasharray:0 ${f(C)}}}`);
}

mkdirSync('assets', { recursive: true });
const out = { header: header(), city: city(), stats: stats() };
for (const p of PROJECTS) out[`project-${p.repo.toLowerCase()}`] = project(p);
for (const [name, svg] of Object.entries(out)) {
  writeFileSync(`assets/${name}.svg`, svg);
  console.log(`assets/${name}.svg ${(svg.length / 1024).toFixed(0)} KB`);
}
console.log({ total, active, streak, best: `${best.count} on ${best.date}`, topLangs: topLangs.slice(0, 5) });
