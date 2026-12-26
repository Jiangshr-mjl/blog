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
    const headings = Array.from(toc.querySelectorAll('a'), link => ({
      link, target: document.getElementById(decodeURIComponent(link.hash.slice(1)))
    })).filter(item => item.target);
    for (const {link, target} of headings) {
      target.tabIndex = -1;
      link.addEventListener('click', () => {
        if (!window.matchMedia('(min-width: 1200px)').matches) toc.open = false;
      });
    }
    let active, pending;
    function highlight() {
      pending = false;
      const threshold = Math.min(172, innerHeight * .22);
      let current = headings[0];
      for (const heading of headings) {
        if (heading.target.getBoundingClientRect().top > threshold) break;
        current = heading;
      }
      if (active === current) return;
      if (active) active.link.removeAttribute('aria-current');
      active = current;
      active.link.setAttribute('aria-current', 'location');
    }
    function schedule() {
      if (pending) return;
      pending = true;
      requestAnimationFrame(highlight);
    }
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    window.addEventListener('load', schedule);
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
