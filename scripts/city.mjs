// Renders a year of GitHub contributions as an animated isometric city (SVG).
// Usage: node scripts/city.mjs <username>
// Uses the GraphQL API when GITHUB_TOKEN is set, otherwise the public calendar page.
import { mkdirSync, writeFileSync } from 'node:fs';

const USER = process.argv[2] || process.env.GITHUB_REPOSITORY_OWNER;
if (!USER) throw new Error('Pass a GitHub username');

// ---------- data ----------
async function fromApi(token) {
  const query = `query($u:String!){user(login:$u){contributionsCollection{contributionCalendar{
    weeks{contributionDays{date contributionCount contributionLevel}}}}}}`;
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables: { u: USER } }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`GraphQL failed: ${JSON.stringify(json.errors || json)}`);
  const levels = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];
  return json.data.user.contributionsCollection.contributionCalendar.weeks
    .flatMap(w => w.contributionDays)
    .map(d => ({ date: d.date, count: d.contributionCount, level: levels.indexOf(d.contributionLevel) }));
}

async function fromPage() {
  const res = await fetch(`https://github.com/users/${USER}/contributions`);
  if (!res.ok) throw new Error(`Calendar page returned ${res.status}`);
  const html = await res.text();
  const counts = new Map();
  for (const [, id, text] of html.matchAll(/<tool-tip[^>]*for="([^"]+)"[^>]*>([^<]*)/g))
    counts.set(id, parseInt(text.replace(/,/g, ''), 10) || 0);
  return [...html.matchAll(/<td[^>]*data-date="([^"]+)"[^>]*id="([^"]+)"[^>]*data-level="(\d)"/g)]
    .map(([, date, id, level]) => ({ date, count: counts.get(id) ?? 0, level: +level }));
}

const days = (process.env.GITHUB_TOKEN ? await fromApi(process.env.GITHUB_TOKEN) : await fromPage())
  .sort((a, b) => a.date.localeCompare(b.date));
if (days.length < 300) throw new Error(`Only parsed ${days.length} days, refusing to draw`);

const total = days.reduce((s, d) => s + d.count, 0);
const best = days.reduce((a, b) => (b.count > a.count ? b : a));
const active = days.filter(d => d.count).length;
let longest = 0, run = 0;
for (const d of days) { run = d.count ? run + 1 : 0; longest = Math.max(longest, run); }

// ---------- helpers ----------
const f = n => String(+n.toFixed(1));
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
function seeded(str) { // stable randomness, so a given day always looks the same
  let h = 2166136261;
  for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const utc = s => new Date(`${s}T00:00:00Z`);
const fmt = (s, o) => utc(s).toLocaleDateString('en-US', { timeZone: 'UTC', ...o });

// ---------- camera: orthographic, weeks run up and to the right ----------
const W = 1200, H = 640, S = 18.4, YAW = 27 * Math.PI / 180, SIN_PITCH = 0.52;
const cos = Math.cos(YAW), sin = Math.sin(YAW);
const OX = 34, OY = 470;
const P = (w, d, z = 0) => [OX + S * (w * cos + d * sin), OY + S * SIN_PITCH * (d * cos - w * sin) - z];
const pts = a => a.map(p => p.map(f).join(',')).join(' ');
const poly = (a, fill, extra = '') => `<polygon points="${pts(a)}" fill="${fill}"${extra}/>`;
const shift = (from, to) => [to[0] - from[0], to[1] - from[1]].map(n => `${f(n)}px`).join(',');

// Three visible faces of a box: end wall (w0), front wall (d1), roof.
function box(w0, w1, d0, d1, z0, z1, [end, front, roof]) {
  return poly([P(w0, d0, z0), P(w0, d1, z0), P(w0, d1, z1), P(w0, d0, z1)], end)
    + poly([P(w0, d1, z0), P(w1, d1, z0), P(w1, d1, z1), P(w0, d1, z1)], front)
    + poly([P(w0, d0, z1), P(w1, d0, z1), P(w1, d1, z1), P(w0, d1, z1)], roof);
}

// ---------- layout ----------
const first = utc(days[0].date);
const offset = first.getUTCDay();
const LANE = 1.5, GAP = 0.8, EDGE = 1.5;
let gaps = 0, prevWeek = -1;
const months = [], weekPos = [];
for (const [i, d] of days.entries()) {
  d.week = Math.floor((i + offset) / 7);
  d.day = (i + offset) % 7;
  if (d.week !== prevWeek) {
    const label = fmt(d.date, { month: 'short' });
    // A cross street separates months; the partial opening month is merged into the next.
    if (!months.length) months.push({ label, week: 0 });
    else if (label !== months.at(-1).label) {
      if (d.week - months.at(-1).week < 3) months.at(-1).label = label;
      else { gaps += GAP; months.push({ label, week: d.week }); }
    }
    weekPos[d.week] = d.week + gaps;
    prevWeek = d.week;
  }
  d.w = weekPos[d.week];
  d.d = d.day + (d.day > 3 ? LANE : 0);
}
const wMax = weekPos.at(-1) + 1, dMax = 7 + LANE;
const [A0, A1, B0, B1] = [-0.7, wMax + 0.7, -0.5, dMax + EDGE];

// ---------- themes ----------
const themes = {
  dark: {
    sky: ['#0a1424', '#17304a', '#c9764f'], far: '#1d3550', near: '#13273c', snow: '#8fa9c0',
    water: ['#1b3a52', '#081320'], shimmer: '#f0b277', road: '#1a2430', lane: '#8a8f86', lot: '#2b3a44',
    park: ['#1f4a3a', '#245542', '#1b4234'], tree: ['#2f7a56', '#3b8f63', '#286a50'], trunk: '#33261f',
    slab: ['#22313f', '#2d4051'], ink: '#f4efe6', soft: '#a9bccb', accent: '#ffc46b', label: '#dbe6ee',
    walls: [['#24384c', '#35506a', '#4d6c88'], ['#1f4148', '#2f5c62', '#477c80'],
            ['#4a2f33', '#6d4445', '#8d5f5a'], ['#3b3a4c', '#56546b', '#73718a']],
    win: ['#ffd68a', '#ffb95e', '#fff0c4'], off: '#14212e', lit: 0.62, night: true,
  },
  light: {
    sky: ['#6fb7dd', '#b5dcea', '#fdeed0'], far: '#a5c3d2', near: '#7fa9b4', snow: '#ffffff',
    water: ['#7cc0cf', '#3b8ba3'], shimmer: '#e9fbff', road: '#5d6870', lane: '#f2efe2', lot: '#cfcabb',
    park: ['#8fc46c', '#9bce77', '#82b862'], tree: ['#4d9150', '#5ea65a', '#3f8049'], trunk: '#7a5a41',
    slab: ['#8c8676', '#aaa391'], ink: '#12303f', soft: '#27505f', accent: '#b3401f', label: '#22302f',
    walls: [['#bf9a7c', '#e6c6a4', '#f5dfc3'], ['#a35040', '#cc6d56', '#e39277'],
            ['#7d98a3', '#a9c3cb', '#cfe0e4'], ['#b8b09c', '#e6dfcc', '#f8f3e6']],
    win: ['#3f6d82', '#4b7f95', '#355f73'], off: '#5b8799', lit: 0.75, night: false,
  },
};

// ---------- pieces ----------
function windows(rng, t, w0, w1, d0, d1, z0, z1) {
  const lit = ['', '', ''], blink = [];
  let off = '';
  const quad = (a, b, c, d) => `M${a.map(f)}L${b.map(f)}L${c.map(f)}L${d.map(f)}z`;
  const cols = Math.max(2, Math.round((w1 - w0) / 0.24)), side = Math.max(1, Math.round((d1 - d0) / 0.36));
  for (let z = z0 + 4; z + 4 < z1; z += 7) {
    const add = q => {
      if (rng() > t.lit) off += q;
      else if (rng() < 0.05 && blink.length < 3) blink.push(q);
      else lit[Math.floor(rng() * 3)] += q;
    };
    for (let c = 0; c < cols; c++) {
      const u = w0 + (c + 0.24) * (w1 - w0) / cols, v = u + 0.54 * (w1 - w0) / cols;
      add(quad(P(u, d1, z), P(v, d1, z), P(v, d1, z + 3.6), P(u, d1, z + 3.6)));
    }
    for (let c = 0; c < side; c++) {
      const u = d0 + (c + 0.25) * (d1 - d0) / side, v = u + 0.5 * (d1 - d0) / side;
      add(quad(P(w0, u, z), P(w0, v, z), P(w0, v, z + 3.6), P(w0, u, z + 3.6)));
    }
  }
  return (off ? `<path d="${off}" fill="${t.off}" opacity=".6"/>` : '')
    + lit.map((p, i) => p && `<path d="${p}" fill="${t.win[i]}"/>`).join('')
    + blink.map(p => `<path d="${p}" fill="${t.win[2]}" class="tw" style="animation-delay:-${f(rng() * 9)}s"/>`).join('');
}

const heightOf = c => 13 + 165 * (c / Math.max(best.count, 8)) ** 0.72;

function building(d, t) {
  const rng = seeded(d.date), h = heightOf(d.count);
  const wall = t.walls[Math.floor(rng() * t.walls.length)];
  const x = d.w + 0.1, y = d.d + 0.1, L = 0.8;
  const tiers = h > 95 ? [[0, 0, 0.55], [0.1, 0.55, 0.84], [0.22, 0.84, 1]]
    : h > 48 ? [[0, 0, 0.72], [0.13, 0.72, 1]] : [[0, 0, 1]];
  let s = '';
  for (const [inset, a, b] of tiers) {
    const q = [x + inset, x + L - inset, y + inset, y + L - inset, h * a, h * b];
    s += box(...q, wall) + windows(rng, t, ...q);
  }
  if (h > 95) {
    const m = [x + L / 2, y + L / 2], a = P(...m, h), b = P(...m, h + 20);
    s += `<path d="M${a.map(f)}L${b.map(f)}" stroke="${wall[2]}" stroke-width="1.6"/>`
      + `<circle cx="${f(b[0])}" cy="${f(b[1])}" r="2.4" fill="#ff5a4d" class="bc" style="animation-delay:-${f(rng() * 2)}s"/>`;
  } else if (rng() < 0.6) {
    s += box(x + 0.15, x + 0.42, y + 0.2, y + 0.5, h, h + 4, wall); // rooftop unit
  }
  const o = P(d.w + 0.5, d.d + 0.9);
  return `<g class="up" style="transform-origin:${f(o[0])}px ${f(o[1])}px;animation-delay:${f(0.2 + d.week * 0.035 + d.day * 0.03)}s">`
    + `<title>${d.count} on ${d.date}</title>${s}</g>`;
}

function park(d, t) {
  const rng = seeded(d.date);
  const n = rng() < 0.42 ? 0 : rng() < 0.7 ? 1 : 2;
  const trees = Array.from({ length: n }, () => [d.w + 0.25 + rng() * 0.5, d.d + 0.25 + rng() * 0.5]).sort((a, b) => a[1] - b[1]);
  return trees.map(([w, y]) => {
    const [px, py] = P(w, y), r = 2.8 + rng() * 1.8, c = t.tree[Math.floor(rng() * 3)];
    return `<path d="M${f(px)},${f(py)}v-5" stroke="${t.trunk}" stroke-width="1.3"/>`
      + `<path d="M${f(px - r)},${f(py - 3)}L${f(px)},${f(py - 6 - r * 2)}L${f(px + r)},${f(py - 3)}z" fill="${c}"/>`;
  }).join('');
}

function car(lane, dir, color, dur, delay, t) {
  const from = dir > 0 ? A0 : A1 - 0.8, to = dir > 0 ? A1 - 0.8 : A0;
  const body = box(from, from + 0.72, lane, lane + 0.3, 1, 4.4, color)
    + box(from + 0.16, from + 0.52, lane + 0.04, lane + 0.26, 4.4, 7, ['#22303a', '#2f404c', color[2]]);
  const nose = dir > 0 ? from + 0.72 : from, tail = dir > 0 ? from : from + 0.72;
  const [hx, hy] = P(nose, lane + 0.3, 2.8), [tx, ty] = P(tail, lane + 0.3, 2.8);
  const beam = t.night
    ? poly([P(nose, lane + 0.15, 2), P(nose + dir * 2, lane - 0.2, 0), P(nose + dir * 2, lane + 0.5, 0)], '#ffe7a8', ' opacity=".28"') : '';
  const lamps = `<circle cx="${f(hx)}" cy="${f(hy)}" r="1.1" fill="#fff3c9"/><circle cx="${f(tx)}" cy="${f(ty)}" r="1.1" fill="#ff4b3e"/>`;
  return `<g class="car" style="--go:translate(${shift(P(from, lane), P(to, lane))});animation-duration:${dur}s;animation-delay:-${delay}s">${beam}${body}${lamps}</g>`;
}

function ridge(seed, base, amp, step, slope) {
  const rng = seeded(seed), a = [];
  for (let x = -20, i = 0; x <= W + step; x += step, i++)
    a.push([x, base - slope * x - (i % 2 ? amp * (0.55 + rng() * 0.45) : amp * rng() * 0.32)]);
  return a;
}

// ---------- scene ----------
function render(name) {
  const t = themes[name], rng = seeded(`scene-${USER}`), o = [];
  const HORIZON = 372;
  const label = `${USER}'s year on GitHub as a city: ${total} contributions, busiest day ${best.count} on ${fmt(best.date, { month: 'long', day: 'numeric' })}.`;
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">
<style>
text{font-family:ui-sans-serif,-apple-system,"Segoe UI",Helvetica,Arial,sans-serif}
.up{animation:up 1.1s cubic-bezier(.2,.9,.25,1) both}
.car{animation:go linear infinite}
.tw{animation:tw 9s steps(1) infinite}
.bc{animation:bc 2s ease-in-out infinite}
.st{animation:bc 5s ease-in-out infinite}
.sh{animation:sh 6s ease-in-out infinite alternate}
.cl{animation:cl linear infinite}
.pl{animation:pl 34s linear infinite}
.ss{animation:ss 13s ease-in infinite}
.b1{animation:sw 11s ease-in-out infinite alternate}
.b2{animation:sw 8s ease-in-out infinite alternate-reverse}
.in{animation:in 1s ease-out 2.6s both}
@keyframes up{from{transform:scaleY(0)}}
@keyframes go{to{transform:var(--go)}}
@keyframes tw{0%,100%{opacity:1}35%{opacity:.12}70%{opacity:1}85%{opacity:.12}}
@keyframes bc{50%{opacity:.2}}
@keyframes sh{from{transform:translateX(-14px);opacity:.15}to{transform:translateX(14px);opacity:.6}}
@keyframes cl{from{transform:translateX(-320px)}to{transform:translateX(${W + 120}px)}}
@keyframes pl{from{transform:translate(-60px,190px)}70%,to{transform:translate(${W + 80}px,40px)}}
@keyframes ss{0%,90%{transform:translate(0,0);opacity:0}91%{opacity:1}96%,100%{transform:translate(-260px,110px);opacity:0}}
@keyframes sw{from{transform:rotate(-26deg)}to{transform:rotate(24deg)}}
@keyframes in{from{opacity:0}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}.ss,.pl{display:none}}
</style>
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.sky[0]}"/><stop offset=".6" stop-color="${t.sky[1]}"/><stop offset="1" stop-color="${t.sky[2]}"/></linearGradient>
<linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.water[0]}"/><stop offset="1" stop-color="${t.water[1]}"/></linearGradient>
<linearGradient id="beam" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#fff1c2" stop-opacity=".5"/><stop offset="1" stop-color="#fff1c2" stop-opacity="0"/></linearGradient>
<clipPath id="frame"><rect width="${W}" height="${H}" rx="18"/></clipPath>
<clipPath id="wet"><rect y="${HORIZON}" width="${W}" height="${H - HORIZON}"/></clipPath>
</defs>
<g clip-path="url(#frame)"><rect width="${W}" height="${HORIZON + 2}" fill="url(#sky)"/>`);

  // sky
  if (t.night) {
    for (let i = 0; i < 90; i++) {
      const y = rng() * 270;
      o.push(`<circle cx="${f(rng() * W)}" cy="${f(y)}" r="${f(0.5 + rng() * 1.1)}" fill="#fff" opacity="${f(0.9 - y / 400)}"${i % 4 ? '' : ` class="st" style="animation-delay:-${f(rng() * 5)}s"`}/>`);
    }
    o.push(`<g fill="#f6ecd2"><circle cx="690" cy="92" r="34"/><g fill="#d9cba9" opacity=".7"><circle cx="680" cy="84" r="7"/><circle cx="702" cy="102" r="5"/><circle cx="699" cy="78" r="3"/></g></g>`);
    o.push(`<g class="ss"><path d="M860,40l70,-30" stroke="#fff" stroke-width="2" stroke-linecap="round"/></g>`);
  } else {
    o.push(`<circle cx="690" cy="92" r="54" fill="#fff6d8" opacity=".45"/><circle cx="690" cy="92" r="36" fill="#fff3c0"/>`);
  }
  for (const [y, k, dur, delay] of [[186, 1, 95, 20], [148, 0.7, 130, 95], [226, 0.55, 160, 60]])
    o.push(`<g class="cl" style="animation-duration:${dur}s;animation-delay:-${delay}s"><path transform="translate(0,${y}) scale(${k})" d="M0,40a20,20 0 0 1 22,-24a32,32 0 0 1 58,-8a26,26 0 0 1 42,12a18,18 0 0 1 24,20z" fill="${t.night ? '#4a6580' : '#fff'}" opacity="${t.night ? 0.35 : 0.85}"/></g>`);

  // mountains with snow caps
  const far = ridge('far', HORIZON, 165, 74, 0), near = ridge('near', HORIZON, 78, 52, 0);
  o.push(poly([[-20, HORIZON + 2], ...far, [W + 80, HORIZON + 2]], t.far));
  far.forEach((p, i) => {
    if (i % 2 === 0 || !far[i + 1]) return;
    const mix = (q, k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
    const l = mix(far[i - 1], 0.3), r = mix(far[i + 1], 0.3);
    o.push(poly([p, l, [p[0] - 7, l[1] - 5], [p[0] + 1, l[1] + 5], [p[0] + 9, r[1] - 6], r], t.snow, ' opacity=".8"'));
  });
  o.push(poly([[-20, HORIZON + 2], ...near, [W + 80, HORIZON + 2]], t.near));
  o.push(`<g class="pl"><path d="M0,0l26,-5l9,-9l4,0l-3,9l9,0l3,3l-10,4l-14,9l-5,0l6,-8l-21,1z" fill="${t.night ? '#c6d4df' : '#fff'}"/><circle cx="0" cy="0" r="2" fill="#ff5a4d" class="bc"/></g>`);

  // water
  o.push(`<rect y="${HORIZON}" width="${W}" height="${H - HORIZON}" fill="url(#sea)"/>`);
  for (let i = 0; i < 46; i++) {
    const y = HORIZON + 8 + rng() * (H - HORIZON - 14), l = 14 + rng() * 46, x = rng() * W;
    if (x + l > 660 && y > 535) continue; // keep the figures legible
    o.push(`<path class="sh" style="animation-delay:-${f(rng() * 12)}s" d="M${f(x)},${f(y)}h${f(l)}" stroke="${t.shimmer}" stroke-width="1.6" stroke-linecap="round" opacity=".35"/>`);
  }

  // island slab, streets and lots
  const T = 25;
  o.push(poly([P(A0, B0, -T), P(A0, B1, -T), P(A1, B1, -T), P(A1, B1, -T - 26), P(A0, B1, -T - 26), P(A0, B0, -T - 26)], '#04121c', ' opacity=".28" clip-path="url(#wet)"'));
  o.push(poly([P(A0, B0, -T), P(A0, B1, -T), P(A0, B1), P(A0, B0)], t.slab[0]));
  o.push(poly([P(A0, B1, -T), P(A1, B1, -T), P(A1, B1), P(A0, B1)], t.slab[1]));
  o.push(poly([P(A0, B0), P(A1, B0), P(A1, B1), P(A0, B1)], t.road));
  for (const y of [4 + LANE / 2, dMax + EDGE / 2]) {
    const [a, b] = [P(A0, y), P(A1, y)];
    o.push(`<path d="M${a.map(f)}L${b.map(f)}" stroke="${t.lane}" stroke-width="1.2" stroke-dasharray="7 8" opacity=".75"/>`);
  }
  for (const d of days) {
    const g = d.count ? t.lot : t.park[Math.floor(seeded(`${d.date}g`)() * 3)];
    o.push(poly([P(d.w + 0.03, d.d + 0.03), P(d.w + 0.97, d.d + 0.03), P(d.w + 0.97, d.d + 0.97), P(d.w + 0.03, d.d + 0.97)], g));
  }
  months.forEach((m, i) => {
    const end = months[i + 1]?.week ?? weekPos.length;
    if (end - m.week < 3) return;
    const [x, y] = P(weekPos[m.week] + 0.2, B1, -T + 7);
    o.push(`<text transform="matrix(${f(100 * cos) / 100},${(-sin * SIN_PITCH).toFixed(3)},0,1,${f(x)},${f(y)})" font-size="18" font-weight="600" fill="${t.label}">${m.label}</text>`);
  });

  // buildings, far to near: weeks run away from the camera, weekdays run toward it
  const paint = d => (d.count ? building(d, t) : park(d, t));
  const order = [...days].sort((a, b) => b.week - a.week || a.day - b.day);
  const paints = [['#8d2f27', '#c9463a', '#e2695b'], ['#b9bfc2', '#e4e8ea', '#ffffff'], ['#a87516', '#e0a326', '#f4c04f'], ['#1f5f78', '#2f86a6', '#55a9c6']];
  order.filter(d => d.day <= 3).forEach(d => o.push(paint(d)));
  [[4.2, -1, 0, 23, 2], [4.2, -1, 2, 23, 13], [4.95, 1, 1, 19, 5], [4.95, 1, 3, 19, 14]]
    .forEach(([l, dir, c, dur, del]) => o.push(car(l, dir, paints[c], dur, del, t)));
  order.filter(d => d.day > 3).forEach(d => o.push(paint(d)));
  [[dMax + 0.2, -1, 3, 27, 6], [dMax + 0.2, -1, 1, 27, 19], [dMax + 0.98, 1, 2, 21, 1], [dMax + 0.98, 1, 0, 21, 11]]
    .forEach(([l, dir, c, dur, del]) => o.push(car(l, dir, paints[c], dur, del, t)));

  // landmark: the busiest day
  const top = P(best.w + 0.5, best.d + 0.5, heightOf(best.count) + 22);
  if (t.night) for (const c of ['b1', 'b2'])
    o.push(`<g class="in"><path class="${c}" style="transform-origin:${f(top[0])}px ${f(top[1] + 22)}px" d="M${f(top[0] - 1.5)},${f(top[1] + 22)}l-24,-330h51l-24,330z" fill="url(#beam)"/></g>`);
  const flag = top[0] > 240 ? 'end' : 'start', fx = top[0] + (flag === 'end' ? -14 : 14);
  o.push(`<g class="in" text-anchor="${flag}"><text x="${f(fx)}" y="${f(top[1] - 4)}" font-size="21" font-weight="700" fill="${t.accent}">${best.count} in one day</text>`
    + `<text x="${f(fx)}" y="${f(top[1] + 16)}" font-size="17" fill="${t.ink}">${fmt(best.date, { month: 'long', day: 'numeric' })}</text></g>`);

  // title and figures sit in the two empty corners
  o.push(`<text x="44" y="78" font-size="46" font-weight="700" letter-spacing="-1" fill="${t.ink}">${esc(process.env.CITY_NAME || USER)}</text>`
    + `<text x="45" y="110" font-size="21" fill="${t.soft}">One year of contributions, built as a city</text>`);
  [[total.toLocaleString('en-US'), 'contributions'], [active, 'active days'], [longest, 'days, best streak']].forEach(([n, l], i) => {
    const x = 690 + i * 168;
    o.push(`<text x="${x}" y="588" font-size="38" font-weight="700" fill="${t.night ? t.accent : '#fff'}">${n}</text><text x="${x}" y="613" font-size="18" fill="${t.night ? t.label : '#fff'}">${l}</text>`);
  });
  o.push('</g></svg>');
  return o.join('\n');
}

mkdirSync('assets', { recursive: true });
for (const name of Object.keys(themes)) {
  const svg = render(name);
  writeFileSync(`assets/city-${name}.svg`, svg);
  console.log(`assets/city-${name}.svg ${(svg.length / 1024).toFixed(0)} KB`);
}
console.log({ total, active, longest, best: `${best.count} on ${best.date}` });
