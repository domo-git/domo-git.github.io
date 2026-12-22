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
  items = items.filter(i => Date.parse(i.published) >= cutoff && i.link.startsWith('https://'));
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

/* ---------- chapters: three transitions, damped so they glide ----------
   Opening  : the intro is replaced in place; an iris opens onto the first chapter.
   Middle   : each chapter slides over the last, which settles back and dims.
   Closing  : the final chapter grows from an inset card to full width.
   Progress is smoothed toward the scroll position, so effects trail it gently. */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = t => t * t * (3 - 2 * t);
const root = document.documentElement, chrome = document.querySelector('.chrome');
const stack = $('stack'), scene = $('scene'), hero = $('hero');
const all = ['hero', 'playbooks', 'projects', 'tools', 'news', 'about'].map($);
const navLinks = new Map([...document.querySelectorAll('nav a[href^="#"]')].map(a => [a.getAttribute('href').slice(1), a]));
const cur = new Map(), tgt = new Map(), shown = new Map();
let act = [], tops = [], fit = false, chromeH = 0, pinH = 0, T1 = 0, stackTop = 0, vh = 0, tone = 'h', navId = null, railIdx = -2, raf = 0, last = 0;

function measure() {
  vh = innerHeight; chromeH = chrome.offsetHeight; pinH = vh - chromeH;
  act = all.filter(p => !p.hidden);
  fit = false;
  if (!calm) {
    T1 = Math.round(pinH * 0.85);
    stack.style.setProperty('--chrome-h', chromeH + 'px');
    stack.style.setProperty('--pin-h', pinH + 'px');
    stack.style.setProperty('--scene-h', (pinH * 2 + T1) + 'px');
    scene.dataset.fit = 'yes';   // try the pinned layout, then check that both layers fit the screen
    const need = Math.max(hero.firstElementChild.offsetHeight, all[1].firstElementChild.offsetHeight) + 56;
    fit = need <= pinH && innerWidth >= 700;
    if (!fit) delete scene.dataset.fit;
  }
  all[1].dataset.enter = fit ? 'replace' : 'expand';
  act.forEach(p => { if (!(fit && (p === hero || p === all[1]))) p.style.setProperty('--stick', Math.min(chromeH, vh - p.offsetHeight) + 'px'); });
  stackTop = stack.getBoundingClientRect().top + scrollY;
  tops = [];
  act.forEach((p, i) => {
    if (!i) tops[0] = stackTop;
    else if (fit && i === 1) tops[1] = stackTop;
    else if (fit && i === 2) tops[2] = stackTop + pinH + T1;
    else tops[i] = tops[i - 1] + act[i - 1].offsetHeight;
  });
  shown.clear();
}

function apply(i, e) {
  const p = act[i], prev = act[i - 1], mode = p.dataset.enter, wrap = p.firstElementChild;
  const key = e.toFixed(3);
  if (shown.get(p) === key) return;
  shown.set(p, key);
  const s = ease(e);
  wrap.style.transform = e < 0.999 ? `translate3d(0,${((1 - e) * (mode === 'replace' ? 30 : 46)).toFixed(1)}px,0)` : '';
  if (mode === 'expand') {
    const k = 1 - s, r = (34 + k * 30).toFixed(1);
    p.style.clipPath = e < 0.999 ? `inset(0 ${(k * 6).toFixed(2)}% 0 ${(k * 6).toFixed(2)}% round ${r}px ${r}px 0 0)` : '';
  } else if (mode === 'replace') {
    p.style.clipPath = e < 0.999 ? `circle(${(s * 125).toFixed(2)}% at 50% 100%)` : '';
    prev.style.opacity = (1 - s * 0.85).toFixed(3);
    prev.style.transform = `scale(${(1 - s * 0.05).toFixed(4)}) translate3d(0,${(-s * 24).toFixed(1)}px,0)`;
    p.inert = e < 0.02; prev.inert = e > 0.98;
  }
  if (mode !== 'replace') {
    prev.style.setProperty('--p', key);
    prev.style.transform = e > 0 ? `translate3d(0,${(e * 26).toFixed(1)}px,0)` : '';
  }
}

function updateActive(y) {
  let idx = -1;
  act.forEach((p, i) => {
    if (!i) return;
    const on = fit && i === 1 ? (cur.get(p) || 0) > 0.5 : tops[i] - y <= vh * 0.5;
    if (on) idx = i;
  });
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
  $('rail-bar').style.transform = `scaleY(${clamp(y / Math.max(1, root.scrollHeight - vh)).toFixed(3)})`;
}

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const k = 1 - Math.exp(-dt * 9);
  const y = scrollY;
  let busy = false;
  act.forEach((p, i) => {
    if (!i) return;
    const t = fit && i === 1 ? clamp((y - (stackTop - chromeH)) / T1) : clamp((vh - (tops[i] - y)) / Math.max(1, vh - chromeH));
    let c = cur.has(p) ? cur.get(p) : t;
    if (calm) c = t;
    else if (Math.abs(t - c) > 0.0005) { c += (t - c) * k; busy = true; } else c = t;
    cur.set(p, c);
    if (!calm) apply(i, c);
  });
  updateActive(y);
  raf = busy ? requestAnimationFrame(frame) : 0;
}
const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
let pending = 0;
const remeasure = () => { if (pending) return; pending = requestAnimationFrame(() => { pending = 0; measure(); kick(); }); };

measure();
cur.clear();
kick();
addEventListener('scroll', kick, { passive: true });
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
