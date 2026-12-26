// Keep the archive anchors usable as regular links when scripting is disabled.
(function () {
  'use strict';
  const nav = document.querySelector('.filters');
  const archive = document.querySelector('.archive-all');
  const groups = document.querySelectorAll('.archive-group');
  const years = document.querySelectorAll('.archive-year');
  const rows = Array.from(document.querySelectorAll('.note-preview, .archive-all .archive-row'));
  const includes = (row, category) => row.dataset.categories.split('|').includes(category);
  // Categories outside the latest five still lead to the complete archive.
  const links = Array.from(nav.querySelectorAll('a')).filter(link => {
    const category = link.dataset.category;
    return archive || !category || rows.some(row => includes(row, category));
  });

  if (archive) document.querySelector('.archive-divider').hidden = true;
  for (const link of links) {
    const category = link.dataset.category;
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.button !== 0) return;
      event.preventDefault();
      const hash = category ? link.hash : '';
      if (location.hash !== hash) history.pushState(null, '', location.pathname + location.search + hash);
      filter();
    });
  }

  function filter() {
    const selected = links.find(link => link.hash === location.hash) || links[0];
    const category = selected.dataset.category;
    const empty = selected.hasAttribute('data-empty');
    for (const link of links) {
      if (link === selected) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
    for (const row of rows) row.hidden = !!category && !includes(row, category);
    for (const year of years) year.hidden = !year.querySelector('.archive-row:not([hidden])');
    for (const group of groups) group.hidden = !empty || '#' + group.id !== selected.hash;
    if (archive) archive.hidden = empty;
  }

  window.addEventListener('popstate', filter);
  window.addEventListener('hashchange', filter);
  filter();
}());
