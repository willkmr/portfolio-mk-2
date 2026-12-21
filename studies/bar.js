// Small bar on every study: back to the list, and jump between studies 1-5.
(function () {
  const cur = +document.documentElement.dataset.study;
  const q = location.search;
  const nav = document.createElement('nav'); nav.className = 'sbar'; nav.setAttribute('aria-label', 'Studies');
  nav.innerHTML = `<a class="all" href="../${q}">All studies</a>` +
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(i => `<a href="../${i}/${q}"${i === cur ? ' aria-current="page"' : ''}>${i}</a>`).join('');
  document.body.appendChild(nav);
})();
