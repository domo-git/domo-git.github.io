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

// Stacked panels: each panel sticks until the next one has slid over it.
// A panel taller than the screen sticks once its bottom edge reaches the screen bottom.
const panels = [...document.querySelectorAll('.panel')].filter(p => !p.classList.contains('foot'));
const links = new Map([...document.querySelectorAll('nav a[href^="#"]')].map(a => [a.getAttribute('href').slice(1), a]));
let chromeH = 0, frame = 0;
function measure() {
  chromeH = document.querySelector('.chrome').offsetHeight;
  panels.forEach(p => p.style.setProperty('--stick', Math.min(chromeH, innerHeight - p.offsetHeight) + 'px'));
  tick();
}
function tick() {
  frame = 0;
  let current = null;
  panels.forEach((p, i) => {
    const next = panels.slice(i + 1).find(n => !n.hidden);
    if (!calm && next) {
      const prog = (innerHeight - next.getBoundingClientRect().top) / Math.max(1, innerHeight - chromeH);
      p.style.setProperty('--p', Math.max(0, Math.min(1, prog)).toFixed(3));
    }
    if (!p.hidden && p.id && p.getBoundingClientRect().top <= innerHeight * 0.45) current = p.id;
  });
  links.forEach((a, id) => id === current ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
}
const queue = () => { if (!frame) frame = requestAnimationFrame(tick); };
if (!calm) {
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', measure);
  if ('ResizeObserver' in window) { const ro = new ResizeObserver(measure); panels.forEach(p => ro.observe(p)); ro.observe(document.querySelector('.chrome')); }
  measure();
} else { addEventListener('scroll', queue, { passive: true }); tick(); }
