'use strict';
(function () {
  var root = document.documentElement, saved;
  root.classList.add('js');
  try { saved = localStorage.getItem('theme'); } catch (e) {}
  if (saved === 'light' || saved === 'dark') root.dataset.theme = saved;
  document.addEventListener('DOMContentLoaded', function () {
    var b = document.getElementById('theme');
    var current = function () {
      return root.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    };
    var label = function () {
      var dark = current() === 'dark';
      b.textContent = dark ? 'Light mode' : 'Dark mode';
      b.setAttribute('aria-label', 'Switch to ' + (dark ? 'light' : 'dark') + ' mode');
    };
    b.onclick = function () {
      var next = current() === 'dark' ? 'light' : 'dark';
      root.dataset.theme = next;
      try { localStorage.setItem('theme', next); } catch (e) {}
      label();
    };
    label();
  });
})();
