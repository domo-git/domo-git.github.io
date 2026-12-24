'use strict';
const MAX_AGE_DAYS = 7, ROTATE_MS = 8000, LIST_MAX = 20, TICKER_MAX = 14, TICKER_PX_PER_SEC = 55;
const $ = id => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let items = [], source = 'All', index = 0, hover = false, paused = calm;

const ago = iso => {
  const h = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 36e5));
  return h < 1 ? 'just now' : h < 24 ? h + 'h ago' : Math.floor(h / 24) + 'd ago';
};
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;   // feed text is never treated as HTML
  return n;
};
// only plain https links are ever used as hrefs (defence in depth; the build script enforces this too)
const safe = s => { try { return new URL(s.link).protocol === 'https:'; } catch (e) { return false; } };
const visible = () => items.filter(i => source === 'All' || i.source === source);

/* ---------- news ---------- */
function showFeatured() {
  const top = visible().slice(0, 5);
  $('featured').hidden = !top.length;
  if (!top.length) return;
  index = (index + top.length) % top.length;
  const s = top[index];
  $('f-meta').textContent = `${s.source} · ${ago(s.published)}`;
  $('f-link').textContent = s.title;
  $('f-link').href = s.link;
  $('count').textContent = `${index + 1} of ${top.length}`;
  $('pause').textContent = paused ? 'Play' : 'Pause';
}

function renderTicker() {
  const track = $('track'), recent = items.slice(0, TICKER_MAX);
  $('ticker').hidden = !recent.length;
  track.replaceChildren();
  if (!recent.length) return;
  const copies = calm ? 1 : 2;   // second copy makes the loop seamless
  for (let c = 0; c < copies; c++) {
    recent.forEach(s => {
      const li = el('li'), a = el('a'), b = el('b', '', s.source);
      a.append(b, s.title);
      a.href = s.link; a.target = '_blank'; a.rel = 'noopener noreferrer';
      if (c) { a.tabIndex = -1; li.setAttribute('aria-hidden', 'true'); }
      li.append(a);
      track.append(li);
    });
  }
  if (!calm) requestAnimationFrame(() => {
    track.style.animationDuration = Math.max(30, Math.round(track.scrollWidth / 2 / TICKER_PX_PER_SEC)) + 's';
  });
}

function render() {
  const counts = {};
  items.forEach(i => { counts[i.source] = (counts[i.source] || 0) + 1; });
  const names = ['All', ...Object.keys(counts).sort()];
  $('filters').replaceChildren(...names.map(name => {
    const b = el('button');
    b.type = 'button';
    b.append(name, el('span', 'n', String(name === 'All' ? items.length : counts[name])));
    b.setAttribute('aria-pressed', String(name === source));
    b.onclick = () => { source = name; index = 0; render(); };
    return b;
  }));
  $('list').replaceChildren(...visible().slice(0, LIST_MAX).map(s => {
    const li = el('li'), h = el('h3'), a = el('a', '', s.title);
    a.href = s.link; a.target = '_blank'; a.rel = 'noopener noreferrer';
    h.append(a);
    li.append(el('p', 'meta', `${s.source} · ${ago(s.published)}`), h);
    return li;
  }));
  showFeatured();
}

async function load() {
  let generated = null;
  try {
    const res = await fetch('news.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status);
    const data = await res.json();
    items = data.items;
    generated = data.generated;
  } catch { /* keep what is loaded; the age filter below still applies */ }
  // Anything too old is removed outright. No stories means no news UI at all.
  const cutoff = Date.now() - MAX_AGE_DAYS * 864e5;
  items = items.filter(i => Date.parse(i.published) >= cutoff && safe(i));
  const has = items.length > 0;
  $('news').hidden = $('nav-news').hidden = !has;
  $('pulse').hidden = !has;
  if (has) {
    const n = new Set(items.map(i => i.source)).size;
    $('pulse').textContent = `Tracking ${items.length} recent stories from ${n} sources` + (generated ? ` · updated ${ago(generated)}` : '');
    $('updated').textContent = generated ? 'Updated ' + ago(generated) : '';
  }
  if (source !== 'All' && !items.some(i => i.source === source)) source = 'All';
  renderTicker();
  render();
}

$('prev').onclick = () => { index--; showFeatured(); };
$('next').onclick = () => { index++; showFeatured(); };
$('pause').onclick = () => { paused = !paused; showFeatured(); };
$('featured').onmouseenter = () => { hover = true; };
$('featured').onmouseleave = () => { hover = false; };
$('tpause').onclick = () => {
  const on = $('ticker').classList.toggle('paused');
  $('tpause').setAttribute('aria-pressed', String(on));
  $('tpause').textContent = on ? 'Play' : 'Pause';
};
setInterval(() => {
  if (!paused && !hover && !document.hidden && !$('featured').contains(document.activeElement)) { index++; showFeatured(); }
}, ROTATE_MS);
setInterval(load, 10 * 60 * 1000);
load();

/* ---------- interactivity ---------- */
// Stagger cards inside [data-stagger] containers.
document.querySelectorAll('[data-stagger]').forEach(c => [...c.children].forEach((k, i) => {
  k.classList.add('reveal');
  k.style.setProperty('--d', (i * 90) + 'ms');
}));

// Fade-and-rise sections into view; drop the reveal classes afterwards so hover effects stay snappy.
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver(entries => entries.forEach(en => {
    if (!en.isIntersecting) return;
    io.unobserve(en.target);
    en.target.classList.add('in');
    setTimeout(() => en.target.classList.remove('reveal', 'in'), 1300);
  }), { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
  document.querySelectorAll('.reveal').forEach(n => io.observe(n));

}

// Soft spotlight that follows the pointer across glass cards.
if (matchMedia('(hover: hover)').matches) {
  addEventListener('pointermove', e => {
    const c = e.target.closest && e.target.closest('.glass');
    if (!c) return;
    const r = c.getBoundingClientRect();
    c.style.setProperty('--mx', (e.clientX - r.left) + 'px');
    c.style.setProperty('--my', (e.clientY - r.top) + 'px');
  }, { passive: true });
}

/* ---------- chapters ----------
   The transitions themselves are CSS scroll-driven animations (see style.css), so the
   browser runs them. This script only measures layout, tracks the active chapter and
   handles in-page links. */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const root = document.documentElement, chrome = document.querySelector('.chrome');
const stack = $('stack'), scene = $('scene'), hero = $('hero');
const all = ['hero', 'playbooks', 'projects', 'tools', 'news', 'about'].map($);
const navLinks = new Map([...document.querySelectorAll('nav a[href^="#"]')].map(a => [a.getAttribute('href').slice(1), a]));
let act = [], tops = [], fit = false, chromeH = 0, pinH = 0, T1 = 0, stackTop = 0, vh = 0, tone = 'h', navId = null, railIdx = -2, tick = 0;

function measure() {
  vh = innerHeight; chromeH = chrome.offsetHeight; pinH = vh - chromeH;
  act = all.filter(p => !p.hidden);
  fit = false;
  if (!calm) {
    T1 = Math.round(pinH * 0.85);
    stack.style.setProperty('--chrome-h', chromeH + 'px');
    stack.style.setProperty('--pin-h', pinH + 'px');
    stack.style.setProperty('--scene-h', (pinH * 2 + T1) + 'px');
    stack.style.setProperty('--t1', T1 + 'px');
    stack.style.setProperty('--tr', Math.round(pinH * 0.9) + 'px');
    scene.dataset.fit = 'yes';   // try the pinned layout, then check both layers fit the screen
    const need = Math.max(hero.firstElementChild.offsetHeight, all[1].firstElementChild.offsetHeight) + 56;
    fit = need <= pinH && innerWidth >= 700;
    if (!fit) delete scene.dataset.fit;
  }
  act.forEach(p => { if (!(fit && (p === hero || p === all[1]))) p.style.setProperty('--stick', Math.min(chromeH, vh - p.offsetHeight) + 'px'); });
  stackTop = stack.getBoundingClientRect().top + scrollY;
  tops = [];
  act.forEach((p, i) => {
    if (!i) tops[0] = stackTop;
    else if (fit && i === 1) tops[1] = stackTop;
    else if (fit && i === 2) tops[2] = stackTop + pinH + T1;
    else tops[i] = tops[i - 1] + act[i - 1].offsetHeight;
  });
  buildEffects();
}


/* Browsers without CSS scroll-driven animations get the same effects from the Web Animations API,
   with each animation's progress set from the scroll position. */
const native = CSS.supports('animation-timeline: view()');
const FX = {
  heroOut: [{ opacity: 1, transform: 'none' }, { opacity: 0.1, transform: 'scale(.93) translate3d(0,-26px,0)' }],
  irisPin: [{ clipPath: 'circle(0% at 50% 100%)' }, { clipPath: 'circle(125% at 50% 100%)' }],
  irisFlow: [{ clipPath: 'circle(0% at 50% 0%)' }, { clipPath: 'circle(150% at 50% 0%)' }],
  slashRight: [{ clipPath: 'polygon(-5% -100px,-5% -100px,-45% 110%,-45% 110%)' }, { clipPath: 'polygon(-5% -100px,110% -100px,110% 110%,-5% 110%)' }],
  slashLeft: [{ clipPath: 'polygon(105% -100px,105% -100px,145% 110%,145% 110%)' }, { clipPath: 'polygon(-10% -100px,105% -100px,105% 110%,-10% 110%)' }],
  curtain: [{ clipPath: 'inset(-60px 50% 0 50%)' }, { clipPath: 'inset(-60px 0 0 0)' }],
  card: [{ clipPath: 'inset(0 7% 0 7% round 64px 64px 0 0)' }, { clipPath: 'inset(-60px 0 0 0 round 0)' }],
  riseIn: [{ transform: 'translate3d(0,56px,0)' }, { transform: 'none' }],
  slideLeft: [{ transform: 'translate3d(-110px,40px,0)' }, { transform: 'none' }],
  zoomIn: [{ transform: 'scale(.9)', opacity: 0.15 }, { transform: 'none', opacity: 1 }],
  tiltUp: [{ transform: 'perspective(1200px) rotateX(14deg) translate3d(0,80px,0)', transformOrigin: '50% 0' }, { transform: 'none', transformOrigin: '50% 0' }],
  dim: [{ opacity: 0 }, { opacity: 0.34 }]
};
let effects = [];
function buildEffects() {
  effects.forEach(([a]) => a.cancel());
  effects = [];
  if (native || calm) return;
  const add = (el, name, get, pseudo) => {
    const a = el.animate(FX[name], { duration: 1000, fill: 'both', easing: 'linear', pseudoElement: pseudo || undefined });
    a.pause();
    effects.push([a, get]);
  };
  const entry = i => () => clamp((vh - (tops[i] - scrollY)) / Math.max(1, pinH * 0.9));
  const pin = () => clamp((scrollY - (stackTop - chromeH)) / T1);
  const by = { projects: ['slashRight', 'slideLeft'], tools: ['curtain', 'zoomIn'], news: ['slashLeft', 'tiltUp'], about: ['card', 'riseIn'] };
  act.forEach((p, i) => {
    if (!i) return;
    if (p === all[1]) {
      if (fit) { add(hero, 'heroOut', pin); add(p, 'irisPin', pin); add(p.firstElementChild, 'riseIn', pin); }
      else { add(p, 'irisFlow', entry(i)); add(p.firstElementChild, 'riseIn', entry(i)); }
    } else {
      const [panel, content] = by[p.id];
      add(p, panel, entry(i)); add(p.firstElementChild, content, entry(i));
    }
    if (i > 1) add(act[i - 1], 'dim', entry(i), '::before');
  });
}

function update() {
  tick = 0;
  const y = scrollY;
  effects.forEach(([a, get]) => { a.currentTime = get() * 1000; });
  let idx = -1;
  act.forEach((p, i) => {
    if (!i) return;
    const on = fit && i === 1 ? y - (stackTop - chromeH) > T1 * 0.5 : tops[i] - y <= vh * 0.5;
    if (on) idx = i;
  });
  if (fit) {   // the layer that is not showing should not take keyboard focus
    const t = clamp((y - (stackTop - chromeH)) / T1);
    all[1].inert = t < 0.02;
    hero.inert = t > 0.98;
  }
  const p = idx < 0 ? hero : act[idx], t = p.dataset.tone || 'h';
  if (t !== tone) { tone = t; root.dataset.tone = t; }
  const id = idx < 0 ? '' : p.id;
  if (id !== navId) {
    navId = id;
    navLinks.forEach((a, k) => k === id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
    const a = navLinks.get(id), nav = a && a.parentElement;
    if (nav && nav.scrollWidth > nav.clientWidth) nav.scrollTo({ left: a.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2, behavior: calm ? 'auto' : 'smooth' });
  }
  if (idx !== railIdx) {
    railIdx = idx;
    $('rail-no').textContent = p.dataset.no || '00';
    $('rail-name').textContent = p.dataset.name || 'Intro';
  }
}
const queue = () => { if (!tick) tick = requestAnimationFrame(update); };
let pending = 0;
const remeasure = () => { if (pending) return; pending = requestAnimationFrame(() => { pending = 0; measure(); queue(); }); };

measure();
update();
addEventListener('scroll', queue, { passive: true });
addEventListener('resize', remeasure);
if ('ResizeObserver' in window) {
  const ro = new ResizeObserver(remeasure);
  ro.observe(chrome);
  all.forEach(p => ro.observe(p.firstElementChild));
}

// In-page links: jump to the exact scroll position where each chapter has fully arrived.
document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[href^="#"]');
  if (!a) return;
  const id = a.getAttribute('href').slice(1), t = document.getElementById(id), i = act.indexOf(t);
  if (!t || i < 0) return;
  e.preventDefault();
  const y = fit && i === 1 ? stackTop - chromeH + T1 : tops[i] - chromeH;
  scrollTo({ top: Math.max(0, y), behavior: calm ? 'auto' : 'smooth' });
  history.replaceState(null, '', '#' + id);
});

/* ---------- ambience: very faint data rain in the side margins (dark mode, wide screens only) ---------- */
(() => {
  const cv = $('rain');
  if (!cv || calm) return;
  const ctx = cv.getContext('2d'), mq = matchMedia('(prefers-color-scheme: dark)'), root = document.documentElement;
  const FALLBACK = ['0x7f454c46', 'tcp/443', 'tcp/22', '0xdeadbeef', 'sha256', 'tcp/3389', 'AES-256', 'ed25519', 'tcp/8080'];
  const GAP = 28, LH = 15;
  const dark = () => (root.dataset.theme || (mq.matches ? 'dark' : 'light')) === 'dark';
  // real CVE IDs from the live feed when there are any, plain protocol bits otherwise
  const tokens = () => {
    const ids = items.flatMap(i => String(i.title || '').match(/CVE-\d{4}-\d{4,}/g) || []);
    return ids.length ? [...new Set(ids)].concat(FALLBACK) : FALLBACK;
  };
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const probe = document.createElement('i');   // lets the browser resolve --accent (a light-dark() value) into a plain colour
  probe.hidden = true; probe.style.color = 'var(--accent)'; document.body.append(probe);
  let cols = [], pool = FALLBACK, W = 0, H = 0, color = '#ffb394', last = 0, colorAt = 0, running = false, rt = 0;
  const fresh = (c, top) => { c.t = pick(pool).split(''); c.v = 14 + Math.random() * 24; c.y = top ? Math.random() * H * 1.2 - 120 : -Math.random() * 160; };
  function build() {
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    pool = tokens(); cols = [];
    for (let x = 24; x < W; x += GAP) {
      if (Math.abs(x - W / 2) < 540) continue;   // the middle is the content
      const c = { x }; fresh(c, true); cols.push(c);
    }
  }
  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    if (now - last < 42) return;                // about 24 fps is plenty for something this faint
    const dt = Math.min((now - last) / 1000, .2); last = now;
    if (now - colorAt > 600) { color = getComputedStyle(probe).color || color; pool = tokens(); colorAt = now; }
    ctx.clearRect(0, 0, W, H);
    ctx.font = '12px ui-monospace, Menlo, Consolas, monospace'; ctx.textAlign = 'center'; ctx.fillStyle = color;
    for (const c of cols) {
      c.y += c.v * dt;
      const n = c.t.length;
      if (c.y - n * LH > H) { fresh(c, false); continue; }
      for (let k = 0; k < n; k++) {
        const yy = c.y - (n - 1 - k) * LH;
        if (yy < -LH || yy > H + LH) continue;
        ctx.globalAlpha = k === n - 1 ? .6 : .1 + .2 * (k / n);
        ctx.fillText(c.t[k], c.x, yy);
      }
    }
    ctx.globalAlpha = 1;
  }
  function sync() {
    const want = dark() && innerWidth >= 1100 && !document.hidden;
    if (want && !running) { running = true; build(); last = performance.now(); requestAnimationFrame(frame); }
    else if (!want && running) { running = false; ctx.clearRect(0, 0, cv.width, cv.height); }
  }
  addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (running) build(); sync(); }, 200); });
  document.addEventListener('visibilitychange', sync);
  mq.addEventListener('change', sync);
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  sync();
})();
