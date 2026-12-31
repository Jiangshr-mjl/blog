"""Validate a Jekyll build without third-party Python packages.

Run: python scripts/verify_site.py [path-to-built-site] [--pageviews enabled|disabled]
"""
import argparse
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit
import xml.etree.ElementTree as ET

BLOG_URL = 'https://jiangshr-mjl.github.io/blog/'
BLOG = urlsplit(BLOG_URL)
FEED_URL = BLOG_URL + 'feed.xml'


class Page(HTMLParser):
    def __init__(self, text):
        super().__init__(convert_charrefs=True)
        self.ids = set()
        self.references = []
        self.h1_count = 0
        self.canonical = ''
        self.is_post = False
        self.pageviews_scripts = []
        self.counter_containers = {}
        self.feed(text)

    def handle_starttag(self, tag, pairs):
        attrs = dict(pairs)
        if 'id' in attrs:
            assert attrs['id'] not in self.ids, f"Duplicate ID: {attrs['id']}"
            self.ids.add(attrs['id'])
        self.h1_count += tag == 'h1'
        if tag in ('a', 'link', 'use') and 'href' in attrs:
            self.references.append(attrs['href'])
        if tag in ('img', 'script') and 'src' in attrs:
            self.references.append(attrs['src'])
        if tag in ('img', 'source') and 'srcset' in attrs:
            for candidate in attrs['srcset'].split(','):
                if candidate.strip():
                    self.references.append(candidate.split()[0])
        if tag == 'link' and attrs.get('rel') == 'canonical':
            self.canonical = attrs.get('href', '')
        if tag == 'input' and attrs.get('id') == 'feed-address':
            assert attrs.get('value') == FEED_URL, 'Incorrect subscription URL'
        if 'post-shell' in attrs.get('class', '').split():
            self.is_post = True
        if tag == 'script' and urlsplit(attrs.get('src', '')).path.endswith('/assets/js/pageviews.js'):
            self.pageviews_scripts.append(attrs)
        if attrs.get('id', '').startswith('busuanzi_container_'):
            self.counter_containers[attrs['id']] = attrs


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('site', nargs='?', default='_site')
parser.add_argument('--pageviews', choices=('enabled', 'disabled'))
args = parser.parse_args()
root = Path(args.site).resolve()
assert root.is_dir(), f'Build output not found: {root}'
pages = {}
for path in root.rglob('*.html'):
    text = path.read_text(encoding='utf-8')
    page = Page(text)
    if r'\[' in text:
        assert page.is_post, f'{path}: math article must use the post layout'
        assert '<article class="prose reading-width">' in text, f'{path}: missing prose container'
        assert '/assets/js/math.js' in text and 'mathjax@3.2.2' in text, f'{path}: missing math renderer'
        assert text.index('/assets/js/math.js') < text.index('mathjax@3.2.2'), f'{path}: math config must load first'
        assert text.count(r'\[') == text.count(r'\]'), f'{path}: unbalanced display math'
    assert page.h1_count == 1, f'{path}: expected one H1, got {page.h1_count}'
    relative = path.relative_to(root).as_posix()
    if path.name == 'index.html':
        relative = relative.removesuffix('index.html')
    assert unquote(page.canonical) == BLOG_URL + relative, f'{path}: invalid canonical URL {page.canonical}'
    enabled = bool(page.pageviews_scripts)
    if args.pageviews:
        assert enabled == (args.pageviews == 'enabled'), f'{path}: unexpected pageviews state'
    expected_counters = set()
    if enabled:
        assert len(page.pageviews_scripts) == 1, f'{path}: duplicate pageviews loader'
        loader = page.pageviews_scripts[0]
        assert 'defer' in loader, f'{path}: pageviews loader must defer'
        site = urlsplit(loader.get('data-site-url', ''))
        assert site.scheme == 'https' and site.netloc, f'{path}: invalid production site URL'
        expected_counters.add('busuanzi_container_site_pv')
        if page.is_post:
            expected_counters.add('busuanzi_container_page_pv')
    assert set(page.counter_containers) == expected_counters, f'{path}: unexpected counters'
    for counter_id, attrs in page.counter_containers.items():
        assert 'display:none' in attrs.get('style', '').replace(' ', ''), f'{path}: counter must start hidden'
        assert counter_id.replace('_container_', '_value_') in page.ids, f'{path}: missing counter value'
    if not enabled:
        assert not any(id_.startswith('busuanzi_') for id_ in page.ids), f'{path}: disabled counters leaked'
    pages[path.resolve()] = page

for path, page in pages.items():
    for href in page.references:
        url = urlsplit(urljoin(page.canonical, href))
        if url.netloc != BLOG.netloc:
            continue
        assert url.path.startswith(BLOG.path), f'{path}: reference outside {BLOG.path}: {href}'
        target = root / unquote(url.path.removeprefix(BLOG.path))
        if target.is_dir():
            target /= 'index.html'
        target = target.resolve()
        assert target.is_relative_to(root) and target.is_file(), f'{path}: broken reference {href}'
        if url.fragment and target in pages:
            assert unquote(url.fragment) in pages[target].ids, f'{path}: missing anchor {href}'

for legacy in (
    'others/2026/09/24/my-first-post.html',
    'recording/2026/09/27/Recording1-26年9月回顾.html',
):
    assert (root / legacy).is_file(), f'Legacy URL lost: {legacy}'

for excluded in ('Undone', 'Backup', 'scripts', 'Gemfile', 'Gemfile.lock'):
    assert not (root / excluded).exists(), f'Excluded content leaked: {excluded}'

feed = ET.parse(root / 'feed.xml').getroot()
assert feed.findtext('./channel/link') == BLOG_URL, 'Invalid RSS homepage'
self_link = feed.find('./channel/{http://www.w3.org/2005/Atom}link[@rel="self"]')
assert self_link is not None and self_link.get('href') == FEED_URL, 'Invalid RSS self link'
items = feed.findall('./channel/item')
assert items, 'RSS contains no published articles'
posts = {page.canonical for page in pages.values() if page.is_post}
for item in items:
    link = item.findtext('link')
    assert link in posts, f'Unknown or duplicate RSS article: {link}'
    posts.remove(link)
    assert item.findtext('guid') == link, f'Invalid RSS permalink: {link}'
    assert item.findtext('title'), 'RSS title missing'
assert not posts, f'Articles missing from RSS: {posts}'

print(f'PASS: {len(pages)} HTML pages, local links and anchors, one H1 per page, legacy URLs, draft exclusion, pageviews markup, {len(items)} RSS items.')
