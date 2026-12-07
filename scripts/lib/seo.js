const fs = require('fs');
const path = require('path');

const SITE_URL = 'https://yeshuablog.me';
const SITE_NAME = 'בשבילי המקרא';
const SITE_DESCRIPTION = 'יומן מסע על החיפוש אחר אמת בעולם רועש. בלי תשובות מוכנות מראש, אלא עם רצון פשוט להבין איך הדרך של ישוע פוגשת אותנו בלב, בשכל ובחיים עצמם.';
const AUTHOR = 'אופיר';
const LOGO_URL = SITE_URL + '/apple-touch-icon.png';
const SOCIAL_PROFILES = [
  'https://www.facebook.com/profile.php?id=61584947383864',
  'https://www.instagram.com/yeshua.blog/'
];

function publisherJsonLd() {
  return {
    '@type': 'Organization',
    name: SITE_NAME,
    url: SITE_URL + '/',
    logo: LOGO_URL,
    sameAs: SOCIAL_PROFILES
  };
}

// Posts use dd-mm-yyyy dates. Returns a Date at noon Israel time (UTC+2) or null.
function parsePostDate(dateStr) {
  if (!dateStr) return null;
  const [day, month, year] = String(dateStr).split('-').map(Number);
  if (!day || !month || !year) return null;
  return new Date(Date.UTC(year, month - 1, day, 10, 0, 0));
}

function isoDate(dateStr) {
  const d = parsePostDate(dateStr);
  return d ? d.toISOString() : null;
}

function escapeXml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function absolute(url) {
  if (!url) return SITE_URL + '/';
  if (/^https?:\/\//.test(url)) return url;
  return SITE_URL + (url.startsWith('/') ? url : '/' + url);
}

// JSON-LD for search engines. Safe to embed in <script>: "<" is escaped.
function jsonLd(obj) {
  return '<script type="application/ld+json">' +
    JSON.stringify(obj).replace(/</g, '\\u003c') +
    '</script>';
}

function websiteJsonLd() {
  return jsonLd({
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE_NAME,
    url: SITE_URL + '/',
    inLanguage: 'he-IL',
    description: SITE_DESCRIPTION,
    publisher: publisherJsonLd()
  });
}

function postJsonLd(post, description) {
  const published = isoDate(post.date);
  const data = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description,
    inLanguage: 'he-IL',
    mainEntityOfPage: absolute(post.url),
    url: absolute(post.url),
    author: { '@type': 'Person', name: AUTHOR, url: SITE_URL + '/about' },
    publisher: publisherJsonLd()
  };
  if (published) {
    data.datePublished = published;
    data.dateModified = published;
  }
  if (post.thumbnail) data.image = absolute(post.thumbnail);
  const tags = normalizeTags(post.tags);
  if (tags.length) data.keywords = tags.join(', ');
  return jsonLd(data);
}

function normalizeTags(tags) {
  if (!tags) return [];
  if (Array.isArray(tags)) return tags.map(t => String(t).trim()).filter(Boolean);
  return String(tags).split(',').map(t => t.trim()).filter(Boolean);
}

// Extra <head> tags for a post page (published time, tags)
function postMetaTags(post) {
  const tags = [];
  const published = isoDate(post.date);
  if (published) tags.push(`<meta property="article:published_time" content="${published}" />`);
  tags.push(`<meta property="article:author" content="${escapeXml(AUTHOR)}" />`);
  normalizeTags(post.tags).forEach(t => tags.push(`<meta property="article:tag" content="${escapeXml(t)}" />`));
  return tags.join('\n  ');
}

function generateSitemap(posts, pageUrls, publicDir) {
  const latest = posts.map(p => parsePostDate(p.date)).filter(Boolean).sort((a, b) => b - a)[0];
  const today = new Date().toISOString().slice(0, 10);
  const entries = [];

  pageUrls.forEach(url => {
    const lastmod = (url === '/' || url === '/blog') && latest ? latest.toISOString().slice(0, 10) : null;
    entries.push({ loc: absolute(url), lastmod });
  });
  posts.forEach(post => {
    const d = parsePostDate(post.date);
    entries.push({ loc: absolute(post.url), lastmod: d ? d.toISOString().slice(0, 10) : today });
  });

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.map(e => `  <url>
    <loc>${escapeXml(e.loc)}</loc>${e.lastmod ? `
    <lastmod>${e.lastmod}</lastmod>` : ''}
  </url>`).join('\n')}
</urlset>
`;
  fs.writeFileSync(path.join(publicDir, 'sitemap.xml'), xml);
  console.log(`✅ Generated sitemap.xml (${entries.length} URLs)`);
}

function generateRobots(publicDir) {
  const txt = `User-agent: *
Allow: /

Sitemap: ${SITE_URL}/sitemap.xml
`;
  fs.writeFileSync(path.join(publicDir, 'robots.txt'), txt);
  console.log('✅ Generated robots.txt');
}

// RSS 2.0 feed of the newest posts. `renderBody(post)` returns the post's HTML.
function generateRss(posts, publicDir, renderBody, limit = 20) {
  const items = posts.slice(0, limit);
  const lastBuild = items.length && parsePostDate(items[0].date) ? parsePostDate(items[0].date) : new Date();
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>${escapeXml(SITE_NAME)}</title>
    <link>${SITE_URL}/</link>
    <description>${escapeXml(SITE_DESCRIPTION)}</description>
    <language>he</language>
    <lastBuildDate>${lastBuild.toUTCString()}</lastBuildDate>
    <atom:link href="${SITE_URL}/rss.xml" rel="self" type="application/rss+xml" />
${items.map(post => {
    const d = parsePostDate(post.date);
    const body = renderBody ? renderBody(post) : '';
    return `    <item>
      <title>${escapeXml(post.title)}</title>
      <link>${escapeXml(absolute(post.url))}</link>
      <guid isPermaLink="true">${escapeXml(absolute(post.url))}</guid>${d ? `
      <pubDate>${d.toUTCString()}</pubDate>` : ''}
      <description>${escapeXml(post.excerpt || '')}</description>${body ? `
      <content:encoded><![CDATA[${body.replace(/]]>/g, ']]]]><![CDATA[>')}]]></content:encoded>` : ''}
    </item>`;
  }).join('\n')}
  </channel>
</rss>
`;
  fs.writeFileSync(path.join(publicDir, 'rss.xml'), xml);
  console.log(`✅ Generated rss.xml (${items.length} posts)`);
}

module.exports = {
  SITE_URL,
  SITE_NAME,
  SITE_DESCRIPTION,
  AUTHOR,
  parsePostDate,
  isoDate,
  absolute,
  websiteJsonLd,
  postJsonLd,
  postMetaTags,
  generateSitemap,
  generateRobots,
  generateRss
};
