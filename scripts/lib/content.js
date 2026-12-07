const fs = require('fs');
const path = require('path');
const { marked } = require('marked');
const matter = require('gray-matter');
const { readFile } = require('./assets');
const seo = require('./seo');

// Cache for partials to avoid reading the same file multiple times
const partialsCache = {};

// Image manifest written by scripts/optimize-images.py: maps an original image
// (e.g. /images/foo.jpg) to its lighter WebP copies and its pixel size.
// Images missing from the manifest are used as-is.
const IMAGE_MANIFEST_PATH = path.join(__dirname, '../../src/image-manifest.json');
let imageManifest = {};
try {
  imageManifest = JSON.parse(fs.readFileSync(IMAGE_MANIFEST_PATH, 'utf8'));
} catch (e) {
  imageManifest = {};
}

function imageInfo(src) {
  if (!src) return null;
  try { src = decodeURI(src); } catch (e) { /* keep as-is */ }
  return imageManifest[src] || null;
}

// Normalize the tags field ("a, b, c." or a YAML list) into a clean array
function tagList(tags) {
  if (!tags) return [];
  const list = Array.isArray(tags) ? tags : String(tags).split(',');
  return list.map(t => String(t).trim().replace(/[.\s]+$/, '')).filter(Boolean);
}

// Extract metadata from HTML comments or YAML frontmatter
function extractMetadata(content, isMarkdown = false) {
  if (isMarkdown) {
    // Parse YAML frontmatter for Markdown files
    const { data } = matter(content);
    
    // Support both Hebrew and English field names
    const normalizedData = {};
    
    // Title: support 'title' or 'כותרת'
    normalizedData.title = data.title || data['כותרת'];
    
    // Date: support 'date' or 'תאריך'
    normalizedData.date = data.date || data['תאריך'];
    
    // Excerpt: support 'excerpt' or 'תקציר'
    normalizedData.excerpt = data.excerpt || data['תקציר'];
    
    // Description: support 'description' or 'תיאור'
    normalizedData.description = data.description || data['תיאור'];
    
    // Tags: support 'tags' or 'תגיות'
    normalizedData.tags = data.tags || data['תגיות'];
    
    // Thumbnail: support 'thumbnail' or 'מזעורית'
    normalizedData.thumbnail = data.thumbnail || data['מזעורית'];
    
    // Copy any other fields as-is
    Object.keys(data).forEach(key => {
      if (!normalizedData[key] && !['כותרת', 'תאריך', 'תקציר', 'תיאור', 'תגיות', 'מזעורית'].includes(key)) {
        normalizedData[key] = data[key];
      }
    });
    
    return normalizedData;
  }

  // Parse HTML comments for HTML files
  const metadata = {};

  const titleMatch = content.match(/<!--\s*title:\s*(.+?)\s*-->/);
  if (titleMatch) metadata.title = titleMatch[1];

  const dateMatch = content.match(/<!--\s*date:\s*(.+?)\s*-->/);
  if (dateMatch) metadata.date = dateMatch[1];

  const excerptMatch = content.match(/<!--\s*excerpt:\s*(.+?)\s*-->/);
  if (excerptMatch) metadata.excerpt = excerptMatch[1];

  const descMatch = content.match(/<!--\s*description:\s*(.+?)\s*-->/);
  if (descMatch) metadata.description = descMatch[1];

  return metadata;
}

// Format date for display (Hebrew format)
function formatDate(dateStr) {
  if (!dateStr) return '';

  // Expecting dd-mm-yyyy
  const [day, month, year] = dateStr.split('-').map(Number);
  if (!day || !month || !year) return dateStr; // fallback if format is wrong

  const months = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני',
    'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

  const monthName = months[month - 1];
  return `${day} ב${monthName} ${year}`;
}

// Escape attribute values so quotes inside titles don't break HTML
function escapeAttr(str) {
  return String(str).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

// Recursively find all posts in directory and subdirectories
function findPostsRecursively(dir, baseDir, prefix = '') {
  const results = [];
  
  if (!fs.existsSync(dir)) {
    return results;
  }

  const items = fs.readdirSync(dir, { withFileTypes: true });

  for (const item of items) {
    const fullPath = path.join(dir, item.name);
    
    if (item.isDirectory()) {
      // Recursively scan subdirectories
      const newPrefix = prefix ? `${prefix}-${item.name}` : item.name;
      results.push(...findPostsRecursively(fullPath, baseDir, newPrefix));
    } else if (item.name.endsWith('.html') || item.name.endsWith('.md')) {
      // Get relative path from baseDir for reference
      const relativePath = path.relative(baseDir, fullPath);
      
      // Generate output filename with folder prefix
      const baseFilename = item.name.replace(/\.(html|md)$/, '');
      const outputFilename = prefix 
        ? `${prefix}-${baseFilename}.html`
        : `${baseFilename}.html`;
      
      results.push({
        sourcePath: fullPath,
        relativePath,
        filename: item.name,
        outputFilename,
        prefix
      });
    }
  }

  return results;
}

// Scan posts directory and get all posts with metadata
function scanPosts(srcDir) {
  const postsDir = path.join(srcDir, 'posts');

  if (!fs.existsSync(postsDir)) {
    return [];
  }

  // Find all posts recursively
  const postFiles = findPostsRecursively(postsDir, postsDir);

  const posts = postFiles.map(postFile => {
    const content = readFile(postFile.sourcePath);
    const isMarkdown = postFile.filename.endsWith('.md');
    const metadata = extractMetadata(content, isMarkdown);

    return {
      filename: postFile.filename,
      sourcePath: postFile.sourcePath,
      relativePath: postFile.relativePath,
      outputFilename: postFile.outputFilename,
      isMarkdown,
      slug: postFile.filename.replace(/\.(html|md)$/, ''),
      // Public address without .html (the host serves clean URLs)
      url: `/posts/${postFile.outputFilename.replace(/\.html$/, '')}`,
      title: metadata.title || postFile.filename.replace(/\.(html|md)$/, ''),
      date: metadata.date || '',
      excerpt: metadata.excerpt || '',
      ...metadata
    };
  })
  // Drafts (טיוטה: true / draft: true) show only on the local dev server
  .filter(post => !(post['טיוטה'] || post.draft) || process.env.SHOW_DRAFTS === '1')
  .sort((a, b) => {
    // Sort by date descending (newest first)
    if (!a.date || !b.date) return 0;
    
    // Parse dd-mm-yyyy format
    const parseDate = (dateStr) => {
      const [day, month, year] = dateStr.split('-').map(Number);
      return new Date(year, month - 1, day);
    };
    
    return parseDate(b.date) - parseDate(a.date);
  });

  return posts;
}

// Generate HTML for post list (simple list for blog page)
function generatePostList(posts, limit = null) {
  const postsToShow = limit ? posts.slice(0, limit) : posts;

  return `<ul class="post-list">
${postsToShow.map(post => `  <li>
    <a href="${post.url}">
      <span class="post-title">${post.title}</span>
      <span class="post-date">${formatDate(post.date)}</span>
    </a>
  </li>`).join('\n')}
</ul>`;
}

// Generate HTML for post grid (modern vertical card layout)
function generatePostGrid(posts, limit = null) {
  const postsToShow = limit ? posts.slice(0, limit) : posts;

  return `<ul class="post-grid">
${postsToShow.map(post => `  <li class="post-card">
    <a href="${post.url}">
      <div class="post-card-image">
        ${post.thumbnail ? `<img src="${(imageInfo(post.thumbnail) || {}).thumb || post.thumbnail}" alt="${escapeAttr(post.title)}" loading="lazy" width="400" height="250">` : `<div class="post-card-image-placeholder"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2z"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg></div>`}
      </div>
      <div class="post-card-content">
        <h3 class="post-card-title">${post.title}</h3>
        ${post.excerpt ? `<p class="post-card-excerpt">${post.excerpt}</p>` : ''}
        <div class="post-card-footer">
          <span class="post-card-date">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
            <span>${formatDate(post.date)}</span>
          </span>
          <span class="post-card-read-more" aria-hidden="true">
            <span>קרא עוד</span>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
          </span>
        </div>
      </div>
    </a>
  </li>`).join('\n')}
</ul>`;
}

// Load a partial from the partials directory
function loadPartial(partialsDir, name) {
  // Check cache first
  if (partialsCache[name]) {
    return partialsCache[name];
  }

  const partialPath = path.join(partialsDir, `${name}.html`);

  if (!fs.existsSync(partialPath)) {
    console.warn(`⚠️  Partial not found: ${name}.html`);
    return `<!-- Partial not found: ${name} -->`;
  }

  const content = readFile(partialPath);
  partialsCache[name] = content;
  return content;
}

// Process partials in content
function processPartials(content, partialsDir) {
  // Match {{partial:name}} patterns
  const partialRegex = /\{\{partial:([a-zA-Z0-9-_]+)\}\}/g;

  return content.replace(partialRegex, (match, partialName) => {
    return loadPartial(partialsDir, partialName);
  });
}

// Process post lists in content
function processPostLists(content, posts, useGrid = false, currentPostUrl = null) {
  // Match {{posts}} or {{posts:N}} patterns
  content = content.replace(/\{\{posts(?::(\d+))?\}\}/g, (match, limit) => {
    const maxPosts = limit ? parseInt(limit) : null;
    // Use grid layout if specified (for homepage), otherwise use list
    return useGrid ? generatePostGrid(posts, maxPosts) : generatePostList(posts, maxPosts);
  });

  // {{latest-post-url}} / {{latest-post-title}}: newest post (for "start reading" buttons)
  if (posts.length) {
    content = content.replace(/\{\{latest-post-url\}\}/g, () => posts[0].url);
    content = content.replace(/\{\{latest-post-title\}\}/g, () => posts[0].title);
  }

  // Match {{related-posts:N}} pattern for related posts on article pages
  content = content.replace(/\{\{related-posts(?::(\d+))?\}\}/g, (match, limit) => {
    const maxPosts = limit ? parseInt(limit) : 3;
    // Filter out current post and get random related posts
    const otherPosts = currentPostUrl 
      ? posts.filter(p => p.url !== currentPostUrl)
      : posts;
    
    // Pick the posts that share the most tags with this one
    // (ties go to the newer post; posts are already sorted newest first)
    const current = currentPostUrl ? posts.find(p => p.url === currentPostUrl) : null;
    const currentTags = new Set(tagList(current && current.tags));
    const relatedPosts = otherPosts
      .map((p, index) => ({ p, index, score: tagList(p.tags).filter(t => currentTags.has(t)).length }))
      .sort((a, b) => (b.score - a.score) || (a.index - b.index))
      .slice(0, maxPosts)
      .map(item => item.p);
    
    return generatePostGrid(relatedPosts, null);
  });

  return content;
}

// Simple template engine
function renderTemplate(content, layout, partialsDir, posts = [], data = {}) {
  // First, process partials in the content
  content = processPartials(content, partialsDir);
  
  // Process post lists and related posts in partials
  const currentPostUrl = data.currentPostUrl || null;
  const useGrid = data.useGrid || false;
  content = processPostLists(content, posts, useGrid, currentPostUrl);

  // Replace {{content}} in layout with page content
  let output = layout.replace('{{content}}', content);

  // Process partials in the layout too
  output = processPartials(output, partialsDir);
  
  // Process post lists in layout partials too
  output = processPostLists(output, posts, useGrid, currentPostUrl);

  // Replace all {{key}} with data values
  // (function replacement so "$" in values is inserted literally)
  Object.keys(data).forEach(key => {
    const regex = new RegExp(`{{${key}}}`, 'g');
    output = output.replace(regex, () => String(data[key]));
  });

  return output;
}

// Plain share URLs, so the buttons work before (or without) JavaScript
function shareLinks(url, title) {
  const u = encodeURIComponent(url);
  return {
    shareWhatsapp: `https://wa.me/?text=${encodeURIComponent(title + '\n' + url)}`,
    shareFacebook: `https://www.facebook.com/sharer/sharer.php?u=${u}`,
    shareTelegram: `https://t.me/share/url?url=${u}&text=${encodeURIComponent(title)}`
  };
}

// Process a single page
function processPage(pagePath, layoutPath, partialsDir, posts = [], postData = null) {
  const pageContent = readFile(pagePath);
  const isMarkdown = postData && postData.isMarkdown;
  
  // Detect if this is the homepage (index.html) or blog page
  const isHomepage = pagePath.endsWith('index.html') && !postData;
  const isBlogPage = pagePath.endsWith('blog.html') && !postData;
  const useGrid = isHomepage || isBlogPage;
  
  let processedContent;
  let metadata;

  if (isMarkdown) {
    // Parse Markdown with frontmatter
    const { data, content } = matter(pageContent);
    metadata = data;
    
    // Convert Markdown to HTML
    let htmlContent = marked(content);

    // Let {{partial:name}} on its own line in Markdown render as a block (not wrapped in <p>)
    htmlContent = htmlContent.replace(/<p>\s*(\{\{partial:[a-zA-Z0-9-_]+\}\})\s*<\/p>/g, '$1');
    
// Optimize images AND wrap image-only blocks in figure/figcaption
    let imageIndex = 0;
    htmlContent = htmlContent.replace(/<img\s+([^>]*?)>/g, (match, attrs) => {
      let newAttrs = attrs;
      const isFirstImage = imageIndex++ === 0;

      // 1. Swap in the WebP copy and add the real width/height (prevents layout jumps)
      const srcMatch = newAttrs.match(/src=["']([^"']+)["']/);
      const info = srcMatch && imageInfo(srcMatch[1]);
      if (info) {
        newAttrs = newAttrs.replace(srcMatch[0], `src="${info.webp}"`);
        if (!/\bwidth=/.test(newAttrs)) newAttrs += ` width="${info.width}" height="${info.height}"`;
      }

      // 2. The first image is the one readers see straight away, so load it at once;
      //    the rest load lazily as the reader scrolls
      if (!newAttrs.includes('loading=')) {
        newAttrs += isFirstImage ? ' loading="eager" fetchpriority="high"' : ' loading="lazy"';
      }

      // 3. Extract the alt text
      const altMatch = newAttrs.match(/alt=(["'])(.*?)\1/);
      const altText = altMatch ? altMatch[2] : '';

      const imgTag = `<img ${newAttrs.replace(/alt=(["'])(.*?)\1/, (m, q, a) => `alt="${escapeAttr(a)}"`)}>`;

      // 4. If alt text exists, wrap in figure with caption (kept inside <p> — <figure> in <p> is invalid HTML)
      if (altText) {
        return `<span class="post-figure">
          ${imgTag}
          <span class="post-figcaption"><span>${altText}</span></span>
        </span>`;
      }

      return imgTag;
    });

    // Promote image-only blocks out of <p> into valid <figure> elements
    // (matches either raw <img> or the wrapped <span class="post-figure"> form)
    htmlContent = htmlContent.replace(/<p>\s*((?:\s*(?:<span class="post-figure">[\s\S]*?<\/span>|<img\s[^>]*>))+\s*)<\/p>\s*/g, (m, inner) => {
      const imgTags = inner.match(/<img\s[^>]*>/g) || [];
      if (!imgTags.length) return m;
      const withoutImgs = inner.replace(/<img\s[^>]*>/g, '');
      const stripped = withoutImgs.replace(/<\/?span[^>]*>/g, '').trim();
      if (stripped) return m;
      const caption = (inner.match(/alt="([^"]+)"/) || [])[1] || '';
      return `\n\n<figure>\n  ${imgTags.join('\n  ')}\n  ${caption ? `<figcaption>${caption}</figcaption>` : ''}\n</figure>\n`;
    });
    let leadingImage = '';
    const imgMatch = htmlContent.match(/^<p>(<img[^>]+>)<\/p>\s*/);
    if (imgMatch) {
      leadingImage = '    ' + imgMatch[1] + '\n\n';
      htmlContent = htmlContent.replace(imgMatch[0], '');
    }
    
    // Add proper indentation to HTML content for better readability
    const indentedContent = htmlContent
      .split('\n')
      .map(line => line.trim() ? '        ' + line : '')
      .join('\n');
    
    // Wrap in article structure if it's a post
    if (postData) {
      processedContent = `<article>
    <header>
        <h1>${postData.title}</h1>
        <p class="meta"><a class="byline" href="/about" rel="author">${seo.AUTHOR}</a> · <time datetime="${(seo.isoDate(postData.date) || '').slice(0, 10)}">${formatDate(postData.date)}</time></p>
    </header>

${leadingImage}    <div class="prose">
${indentedContent}
    </div>

    {{partial:back-to-blog}}
</article>`;
    } else {
      processedContent = htmlContent;
    }
  } else {
    // HTML file processing
    processedContent = pageContent;
    metadata = extractMetadata(processedContent, false);
    
    // Check if page specifies no layout (<!-- layout: none -->)
    const layoutMatch = processedContent.match(/<!--\s*layout:\s*(.+?)\s*-->/);
    const useLayout = !layoutMatch || layoutMatch[1].trim().toLowerCase() !== 'none';
    
    // Process post lists - use grid layout for homepage and blog page
    // Pass current post URL for related posts filtering
    const currentPostUrl = postData ? postData.url : null;
    processedContent = processPostLists(processedContent, posts, useGrid, currentPostUrl);

    // If this is a post, inject post variables
    if (postData) {
      processedContent = processedContent.replace(/\{\{post\.title\}\}/g, postData.title);
      processedContent = processedContent.replace(/\{\{post\.date\}\}/g, formatDate(postData.date));
      processedContent = processedContent.replace(/\{\{post\.excerpt\}\}/g, postData.excerpt || '');
    }

    // If no layout, still process partials
    if (!useLayout) {
      return processPartials(processedContent, partialsDir);
    }
  }

  const layout = readFile(layoutPath);
  const title = [metadata.title || (postData && postData.title), 'בשבילי המקרא'].filter(seg => seg).join(' | ');
  // Page description for search engines and link previews:
  // description / תיאור if given, otherwise the post excerpt (תקציר), otherwise the site-wide default
  const plainDescription =
    metadata.description || metadata['תיאור'] || (postData && postData.excerpt) || seo.SITE_DESCRIPTION;
  const description = escapeAttr(plainDescription);
  
  // Determine OG image: use post thumbnail if available, otherwise fallback
  const image = (postData && postData.thumbnail) || '/bg-extended.png';
  
  // Determine current URL
  const fileUrl = postData ? postData.url : (pagePath.endsWith('index.html') ? '/' : '/' + path.basename(pagePath));
  // Public address without the .html extension (the host serves pages at clean URLs)
  const url = fileUrl.replace(/\.html$/, '');
  const canonical = seo.absolute(url);

  // Post pages are articles; everything else is the website
  const ogType = postData ? 'article' : 'website';
  const headExtra = postData
    ? [seo.postMetaTags(postData), seo.postJsonLd(postData, plainDescription)].join('\n  ')
    : (isHomepage ? seo.websiteJsonLd() : '');

  // Render the page
  return renderTemplate(processedContent, layout, partialsDir, posts, {
    title,
    description,
    image,
    url,
    canonical,
    ogType,
    headExtra,
    year: new Date().getFullYear(),
    currentPostUrl: postData ? postData.url : null,
    useGrid,
    ...shareLinks(canonical, postData ? postData.title : '')
  });
}

// Generate posts JSON for client-side search
function generatePostsJson(posts, publicDir) {
  const searchData = posts.map(post => {
    // Read the post content using sourcePath (which includes the full path)
    const content = readFile(post.sourcePath);
    
    let plainText;
    if (post.isMarkdown) {
      // For Markdown, extract content without frontmatter
      const { content: mdContent } = matter(content);
      plainText = mdContent.replace(/[#*_`\[\]()]/g, ' ').replace(/\s+/g, ' ').trim();
    } else {
      // Strip HTML tags for plain text search
      plainText = content
        .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
        .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    return {
      title: post.title,
      url: post.url,
      date: post.date,
      excerpt: post.excerpt,
      content: plainText.substring(0, 1000) // Limit content length
    };
  });

  const jsonPath = path.join(publicDir, 'posts.json');
  fs.writeFileSync(jsonPath, JSON.stringify(searchData, null, 2));
  console.log('✅ Generated posts.json');
}

// Render a post's body as standalone HTML (for the RSS feed)
function renderPostBody(post) {
  const raw = readFile(post.sourcePath);
  let html;
  if (post.isMarkdown) {
    html = marked(matter(raw).content);
  } else {
    html = raw.replace(/<!--[\s\S]*?-->/g, '');
  }
  return html
    // use the lighter WebP copies, same as on the web pages
    .replace(/(<img\s[^>]*?src=")([^"]+)(")/g, (m, pre, src, post) => {
      const info = imageInfo(src);
      return info ? pre + info.webp + post : m;
    })
    .replace(/\{\{[^}]+\}\}/g, '')
    .replace(/(src|href)="\/(?!\/)/g, `$1="${seo.SITE_URL}/`);
}

// Clear partials cache
function clearPartialsCache() {
  Object.keys(partialsCache).forEach(key => delete partialsCache[key]);
}

module.exports = {
  extractMetadata,
  formatDate,
  findPostsRecursively,
  scanPosts,
  generatePostList,
  generatePostGrid,
  loadPartial,
  processPartials,
  processPostLists,
  renderTemplate,
  processPage,
  generatePostsJson,
  renderPostBody,
  clearPartialsCache
};
