'use strict';
const MAX_AGE_DAYS = 7, ROTATE_MS = 8000;
const $ = id => document.getElementById(id);
let items = [], source = 'All', index = 0, hover = false;
let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;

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

function render() {
  $('filters').replaceChildren(...['All', ...[...new Set(items.map(i => i.source))].sort()].map(name => {
    const b = el('button', '', name);
    b.type = 'button';
    b.dataset.mark = name === 'All' ? '★' : name.replace(/^The /, '').split(' ').map(w => w[0]).join('').slice(0, 2);
    b.setAttribute('aria-pressed', String(name === source));
    b.onclick = () => { source = name; index = 0; render(); };
    return b;
  }));
  const n = new Set(items.map(i => i.source)).size;
  $('top-h').textContent = `Signal Garden's Top ${n}`;
  $('list').replaceChildren(...visible().slice(0, 18).map(s => {
    const li = el('li'), h = el('h3'), a = el('a', '', s.title);
    a.href = s.link; a.target = '_blank'; a.rel = 'noopener noreferrer';
    h.append(a);
    li.append(el('p', 'meta', `${s.source} · ${ago(s.published)}`), h);
    return li;
  }));
  showFeatured();
}

async function load() {
  try {
    const res = await fetch('news.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status);
    const data = await res.json();
    items = data.items;
    $('updated').textContent = 'Feed checked ' + ago(data.generated);
  } catch { /* keep what is already loaded; the age filter below still applies */ }
  // Anything too old is removed outright. No stories means no news section.
  const cutoff = Date.now() - MAX_AGE_DAYS * 864e5;
  items = items.filter(i => Date.parse(i.published) >= cutoff && i.link.startsWith('https://'));
  document.querySelectorAll('.newsbox').forEach(n => { n.hidden = !items.length; });
  $('nav-news').hidden = !items.length;
  if (source !== 'All' && !items.some(i => i.source === source)) source = 'All';
  render();
}

$('prev').onclick = () => { index--; showFeatured(); };
$('next').onclick = () => { index++; showFeatured(); };
$('pause').onclick = () => { paused = !paused; showFeatured(); };
$('featured').onmouseenter = () => { hover = true; };
$('featured').onmouseleave = () => { hover = false; };
setInterval(() => {
  if (!paused && !hover && !document.hidden && !$('featured').contains(document.activeElement)) { index++; showFeatured(); }
}, ROTATE_MS);
setInterval(load, 10 * 60 * 1000);
load();
