// Progressive presentation only. The post, its figures and its TOC are static HTML.
(function () {
  'use strict';
  const article = document.querySelector('article.prose');
  const toc = document.querySelector('.post-toc details');
  const viewer = document.querySelector('.photo-viewer');

  // Scale only display equations that overflow. Keep very long expressions scrollable.
  if (window.MathJax?.startup?.promise && 'ResizeObserver' in window) {
    window.MathJax.startup.promise.then(() => {
      const fit = new ResizeObserver(entries => {
        for (const {target, contentRect} of entries) {
          const math = target.querySelector('mjx-math');
          if (!math || !contentRect.width) continue;
          math.style.removeProperty('font-size');
          const width = math.getBoundingClientRect().width;
          if (width > contentRect.width) {
            math.style.fontSize = Math.max(.72, (contentRect.width - 1) / width) + 'em';
          }
        }
      });
      for (const equation of article.querySelectorAll('mjx-container[display="true"]')) fit.observe(equation);
    });
  }

  if (toc) {
    const wide = window.matchMedia('(min-width: 1200px)');
    const list = toc.querySelector('.toc-list');
    const summary = toc.querySelector('summary');
    const label = summary.querySelector('.toc-current');
    const headings = [];
    const ancestors = [];

    // Nest the static links under the nearest lower heading, even if a level was skipped.
    for (const link of list.querySelectorAll('a')) {
      const target = document.getElementById(link.getAttribute('href').slice(1));
      if (!target || !article.contains(target)) continue;
      const item = link.parentElement;
      const level = Number(item.dataset.level);
      while (ancestors.length && ancestors.at(-1).level >= level) ancestors.pop();
      const parent = ancestors.at(-1);
      if (parent) {
        if (!parent.children) {
          const children = document.createElement('ol');
          children.id = 'toc-children-' + headings.length;
          while (document.getElementById(children.id)) children.id += '-';
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'toc-toggle';
          button.setAttribute('aria-label', parent.link.textContent);
          button.setAttribute('aria-controls', children.id);
          button.setAttribute('aria-expanded', 'true');
          button.addEventListener('click', () => {
            children.hidden = !children.hidden;
            button.setAttribute('aria-expanded', String(!children.hidden));
          });
          parent.link.after(button, children);
          parent.children = children;
        }
        parent.children.append(item);
      }
      item.dataset.level = ancestors.length + 2;
      const heading = {link, target, level};
      headings.push(heading);
      ancestors.push(heading);
      target.tabIndex = -1;
    }
    toc.parentElement.classList.add('is-ready');

    // Keep the current entry in view without moving the article or stealing focus.
    let active, pending;
    function reveal() {
      if (!toc.open || !active || list.scrollHeight <= list.clientHeight) return;
      let link = active.link;
      while (link.closest('ol[hidden]')) link = link.closest('ol[hidden]').parentElement.firstElementChild;
      const entry = link.getBoundingClientRect();
      const box = list.getBoundingClientRect();
      if (entry.top < box.top) list.scrollTop += entry.top - box.top;
      else if (entry.bottom > box.bottom) list.scrollTop += entry.bottom - box.bottom;
    }
    function highlight() {
      pending = false;
      const threshold = (wide.matches ? 0 : summary.offsetHeight) + 64;
      let current;
      for (const heading of headings) {
        const top = heading.target.getBoundingClientRect().top;
        if (top > threshold && (current || top >= innerHeight)) break;
        current = heading;
      }
      // Near the end several anchors can share a scroll position. Respect the selected one.
      const remaining = document.documentElement.scrollHeight - innerHeight - window.scrollY;
      if (remaining <= 32) {
        const target = article.querySelector(':target');
        const selected = target && headings.find(heading => heading.target === target);
        if (selected && target.getBoundingClientRect().top >= 0) current = selected;
        else if (window.scrollY > 0 && remaining <= 1) current = headings.at(-1);
      }
      if (active === current) return;
      active?.link.removeAttribute('aria-current');
      active = current;
      active?.link.setAttribute('aria-current', 'location');
      label.textContent = active?.link.textContent || '';
      reveal();
    }
    function schedule() {
      if (pending) return;
      pending = true;
      requestAnimationFrame(highlight);
    }
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('hashchange', schedule);
    window.addEventListener('resize', schedule);
    window.addEventListener('load', schedule);
    if ('ResizeObserver' in window) new ResizeObserver(schedule).observe(article);
    toc.addEventListener('toggle', () => {
      if (!toc.open) return;
      if (!wide.matches && list.getBoundingClientRect().bottom > innerHeight) {
        summary.scrollIntoView({block: 'start'});
      }
      reveal();
    });
    toc.addEventListener('click', event => {
      if (!wide.matches && event.target.closest('a') && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
        toc.open = false;
      }
    });
    toc.addEventListener('keydown', event => {
      if (event.key === 'Escape' && toc.open) {
        toc.open = false;
        summary.focus({preventScroll: true});
      }
    });
    function dismiss(event) {
      if (!wide.matches && toc.open && !toc.contains(event.target)) toc.open = false;
    }
    document.addEventListener('click', dismiss);
    document.addEventListener('focusin', dismiss);
    highlight();
  }

  // Move the existing bracketed numbers into links, without regenerating prose or HTML.
  const bibliography = article.querySelector('h2#参考文献');
  if (bibliography) {
    const references = new Map();
    for (const entry of article.querySelectorAll('h2#参考文献 ~ p')) {
      const match = entry.firstChild?.nodeValue?.match(/^\[(\d+)\]\s/);
      if (!match || entry.id || references.has(match[1])) continue;
      entry.id = 'ref-' + match[1];
      entry.tabIndex = -1;
      entry.classList.add('reference');
      references.set(match[1], entry);
    }
    function linkNumber(text, length, target) {
      const link = document.createElement('a');
      link.href = '#' + target.id;
      text.splitText(length);
      text.before(link);
      link.append(text);
      return link;
    }
    for (const block of article.children) {
      if (block === bibliography) break;
      if (block.tagName !== 'P') continue;
      for (const text of Array.from(block.childNodes)) {
        if (text.nodeType !== Node.TEXT_NODE) continue;
        const matches = Array.from(text.data.matchAll(/\[(\d+)\]/g));
        for (const match of matches.reverse()) {
          const entry = references.get(match[1]);
          if (!entry) continue;
          const number = text.splitText(match.index);
          const link = linkNumber(number, match[0].length, entry);
          const cite = document.createElement('sup');
          link.before(cite);
          cite.append(link);
          const id = 'cite-' + match[1];
          if (!document.getElementById(id)) {
            cite.id = id;
            cite.tabIndex = -1;
            linkNumber(entry.firstChild, match[0].length, cite);
          }
        }
      }
    }
  }

  if (!viewer || !viewer.showModal) return;
  const frame = viewer.querySelector('.zoom-frame');
  const fit = viewer.querySelector('.fit');
  const photo = new Image();
  function setSize(size) {
    photo.className = size;
    fit.setAttribute('aria-pressed', String(!!size));
    frame.scrollLeft = (frame.scrollWidth - frame.clientWidth) / 2;
    frame.scrollTop = (frame.scrollHeight - frame.clientHeight) / 2;
  }
  function toggle() { setSize(photo.className ? '' : 'original'); }
  fit.addEventListener('click', toggle);
  photo.addEventListener('click', toggle);
  viewer.querySelector('.close').addEventListener('click', () => viewer.close());
  viewer.addEventListener('click', event => { if (event.target === viewer) viewer.close(); });
  viewer.addEventListener('close', () => {
    photo.remove();
    photo.removeAttribute('src');
  });

  for (const image of article.querySelectorAll('p > img:only-child')) {
    const block = image.parentElement;
    if (block.textContent.trim() || !image.alt) continue;
    const next = block.nextElementSibling;
    const caption = next?.matches('p') && /^图\s*\d/.test(next.textContent) ? next : null;
    const open = () => {
      photo.src = image.currentSrc || image.src;
      photo.alt = image.alt;
      frame.replaceChildren(photo);
      viewer.querySelector('.photo-bar span').textContent = caption?.textContent || image.alt;
      viewer.showModal();
      setSize(window.matchMedia('(max-width: 690px)').matches ? 'detail' : '');
    };
    const inspect = document.createElement('button');
    inspect.type = 'button';
    inspect.className = 'inspect';
    inspect.addEventListener('click', open);
    image.before(inspect);
    inspect.append(image);
    if (caption) {
      block.classList.add('figure-image');
      caption.classList.add('figure-caption');
      const expand = fit.cloneNode(false);
      expand.append(fit.querySelector('.icon').cloneNode(true));
      expand.className = 'expand';
      expand.addEventListener('click', open);
      caption.append(expand);
    }
  }
}());
