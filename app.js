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
  act.forEach((p, i) => {         // "Next: <chapter>" link at the end of each chapter (text only, built from the chapter's own name)
    if (!p.dataset.no) return;
    const nx = act[i + 1];
    let a = p.querySelector(':scope > .next');
    if (!nx || !nx.dataset.name || !nx.id) { if (a) a.remove(); return; }
    if (!a) { a = el('a', 'next'); p.append(a); }
    a.href = '#' + nx.id; a.textContent = 'Next: ' + nx.dataset.name + ' \u2193';
  });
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
    all.forEach(q => q.classList.toggle('cur', q === p));   // only the chapter on screen shows its Next link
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

/* ---------- hero: outline echo behind the headline (the style is dark mode only) ---------- */
(() => {
  const h1 = document.querySelector('.hero-panel h1');
  if (!h1) return;
  const g = document.createElement('span');
  g.className = 'gh'; g.setAttribute('aria-hidden', 'true'); g.textContent = h1.textContent;   // text only, copied from the real headline
  h1.append(g);
})();

/* ---------- hero: signal field (WebGL2, dark mode only) ----------
   Drifting signal lines with a ring for each recent story in the feed (placed by hashing its CVE ID or title).
   Everything is drawn from text and numbers in this file. No libraries, no network, no HTML from the feed. */
(() => {
  const cv = $('field'), hero = document.querySelector('.hero-panel');
  if (!cv || !hero) return;
  const gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) { cv.classList.add('off'); return; }                       // no WebGL2: the normal hero background stays
  const mq = matchMedia('(prefers-color-scheme: dark)'), root = document.documentElement;
  const VS = '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}';
  const FS = `#version 300 es
  precision highp float; out vec4 o;
  uniform vec2 uRes, uMouse; uniform float uT, uNear; uniform vec3 uBg, uA, uB; uniform vec4 uPulse[6];
  float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
  void main(){
    vec2 uv=gl_FragCoord.xy/uRes; float asp=uRes.x/uRes.y; vec2 p=vec2(uv.x*asp,uv.y);
    float dm=distance(p,vec2(uMouse.x*asp,uMouse.y)); float near=exp(-(dm*dm)/.06)*uNear;
    float zone=1.-.65*exp(-pow((uv.y-.48)/.24,2.));   // lines are dimmer where the headline and the Start here card sit
    vec3 col=uBg*(.85+.3*uv.y);
    col+=uA*.07*exp(-5.*dot(uv-vec2(.06,.92),uv-vec2(.06,.92)));
    col+=uB*.10*exp(-4.*dot(uv-vec2(.96,.2),uv-vec2(.96,.2)));
    float acc=0.;
    for(int i=0;i<26;i++){
      float fi=float(i)/25.,ph=fi*10.7,base=.1+fi*.8;
      float y=base+sin(uv.x*5.+1.3+ph)*.045+sin(uv.x*11.+ph*1.7)*.018+sin(uv.x*2.3+ph*.5)*.07;   // the lines are still...
      y+=(uMouse.y-y)*near*.22+sin(uv.x*22.-uT*2.2+ph)*.011*near;                                  // ...and only move near the cursor
      float line=smoothstep(.0026,.0,abs(uv.y-y));
      acc+=line*(.35+.65*smoothstep(.25,.85,uv.x))*(.2*zone+near*.5*(.45+.55*zone));
    }
    col+=mix(uB,uA,clamp(uv.x*.9,0.,1.))*acc*.7;
    for(int k=0;k<6;k++){
      vec4 q=uPulse[k]; vec2 c=vec2(q.x*asp,q.y); float d=abs(distance(p,c)-q.z*.13);
      col+=uA*smoothstep(.0045,.0,d)*(1.-q.z)*q.w*.6*(.5+.5*zone);
      col+=uA*smoothstep(.011,.0,distance(p,c))*(1.-q.z*.5)*q.w*.6*(.5+.5*zone);
    }
    col+=(h(gl_FragCoord.xy)-.5)*.03;
    col*=1.-.38*distance(uv,vec2(.5));
    o=vec4(col,1.);
  }`;
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return gl.getShaderParameter(x, gl.COMPILE_STATUS) ? x : null; };
  const vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS), pr = gl.createProgram();
  if (!vs || !fs) { cv.classList.add('off'); return; }
  gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { cv.classList.add('off'); return; }
  gl.useProgram(pr);
  const U = n => gl.getUniformLocation(pr, n);
  const u = { res: U('uRes'), mouse: U('uMouse'), t: U('uT'), near: U('uNear'), bg: U('uBg'), a: U('uA'), b: U('uB'), pulse: U('uPulse[0]') };
  const fnv = s => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return (x >>> 0) / 4294967295; };
  const dark = () => (root.dataset.theme || (mq.matches ? 'dark' : 'light')) === 'dark';

  let pulses = [], seen = -1, scale = Math.min(devicePixelRatio || 1, 1.5), running = false, visible = true, last = 0, slow = 0, frames = 0;
  let mx = .7, my = .5, tx = .7, ty = .5, near = 0, tnear = 0;
  const readFeed = () => {          // one ring per recent story, positioned by a hash of its CVE ID (or title)
    if (items.length === seen) return;
    seen = items.length;
    const wide = hero.clientWidth > 700;
    pulses = items.slice(0, wide ? 6 : 3).map(i => {
      const t = String(i.title || ''), id = (t.match(/CVE-\d{4}-\d{4,}/) || [t])[0];
      return { x: (wide ? .55 : .15) + (wide ? .4 : .8) * fnv(id), y: .14 + .72 * fnv(id + '#'), ph: fnv('~' + id) };
    });
  };
  function size() {
    const w = Math.max(2, Math.round(hero.clientWidth * scale)), h = Math.max(2, Math.round(hero.clientHeight * scale));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    gl.viewport(0, 0, w, h);
  }
  function draw(t) {
    size(); readFeed();
    gl.uniform2f(u.res, cv.width, cv.height); gl.uniform2f(u.mouse, mx, my); gl.uniform1f(u.t, t); gl.uniform1f(u.near, near);
    gl.uniform3f(u.bg, .047, .067, .188); gl.uniform3f(u.a, 1, .70, .58); gl.uniform3f(u.b, .52, .47, 1);
    const P = new Float32Array(24);
    pulses.forEach((p, i) => { P[i * 4] = p.x; P[i * 4 + 1] = p.y; P[i * 4 + 2] = calm ? .25 + .5 * p.ph : (t * .07 + p.ph) % 1; P[i * 4 + 3] = 1; });
    gl.uniform4fv(u.pulse, P);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    if (now - last < 33) return;                                        // 30 fps cap
    // if the device struggles, quietly draw at lower resolution
    if (++frames % 60 === 0) { if (slow > 40 && scale > .5) scale *= .7; slow = 0; } else if (now - last > 45) slow++;
    last = now;
    mx += (tx - mx) * .12; my += (ty - my) * .12; near += (tnear - near) * .08;
    draw(now / 1000);
  }
  function sync() {
    const want = dark() && visible && !document.hidden;
    if (want && !calm && !running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
    else if ((!want || calm) && running) running = false;
    if (calm && dark() && visible) draw(3.2);                           // reduced motion: one still frame, no animation
  }
  hero.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    const r = hero.getBoundingClientRect();
    tx = (e.clientX - r.left) / r.width; ty = 1 - (e.clientY - r.top) / r.height; tnear = 1;
  });
  hero.addEventListener('pointerleave', () => { tnear = 0; });
  new IntersectionObserver(es => { visible = es[0].isIntersecting; sync(); }).observe(hero);
  new ResizeObserver(() => { if (calm && dark() && visible) draw(3.2); }).observe(hero);
  document.addEventListener('visibilitychange', sync);
  mq.addEventListener('change', sync);
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); running = false; cv.classList.add('off'); });
  sync();
})();

/* ---------- hide the scroll cue and the next-chapter sliver once the visitor has started scrolling ---------- */
(() => {
  const r = document.documentElement, f = () => r.classList.toggle('scrolled', scrollY > 24);
  addEventListener('scroll', f, { passive: true }); f();
})();
