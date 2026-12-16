import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_MANIFEST_PATH = path.resolve(__dirname, 'seo-routes.json');

let cachedManifest = null;

export function loadSeoManifest(manifestPath = DEFAULT_MANIFEST_PATH) {
  if (cachedManifest && manifestPath === DEFAULT_MANIFEST_PATH) {
    return cachedManifest;
  }
  const raw = fs.readFileSync(manifestPath, 'utf8');
  const parsed = JSON.parse(raw);
  if (manifestPath === DEFAULT_MANIFEST_PATH) {
    cachedManifest = parsed;
  }
  return parsed;
}

export function normalizePathname(pathname) {
  if (!pathname || typeof pathname !== 'string') return '/';
  const cleaned = pathname.split('?')[0].split('#')[0].replace(/\/+$/, '');
  return cleaned === '' ? '/' : cleaned;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function resolveRouteRecord(pathname, manifest = loadSeoManifest()) {
  const normalized = normalizePathname(pathname);
  const found = manifest.routes.find((r) => r.path === normalized);
  if (found) {
    return { route: found, status: 200, isNotFound: false };
  }
  return { route: manifest.notFound, status: 404, isNotFound: true };
}

export function buildCanonicalUrl(route, manifest = loadSeoManifest()) {
  const origin = String(manifest.canonicalOrigin || 'https://www.talk3d.online').replace(/\/+$/, '');
  if (!route || route.page === 'not-found') return null;
  return route.path === '/' ? `${origin}/` : `${origin}${route.path}`;
}

export function buildJsonLdGraph(route, manifest = loadSeoManifest()) {
  const origin = String(manifest.canonicalOrigin || 'https://www.talk3d.online').replace(/\/+$/, '');
  if (!route || route.page === 'not-found') {
    return null;
  }

  const canonicalUrl = buildCanonicalUrl(route, manifest);
  const graph = [
    {
      '@type': 'Organization',
      '@id': `${origin}/#organization`,
      name: manifest.siteName,
      url: `${origin}/`,
      email: manifest.supportEmail,
      contactPoint: [
        {
          '@type': 'ContactPoint',
          contactType: 'customer support',
          email: manifest.supportEmail,
          availableLanguage: ['English', 'Hindi'],
        },
      ],
    },
    {
      '@type': 'WebSite',
      '@id': `${origin}/#website`,
      name: manifest.siteName,
      url: `${origin}/`,
      description: manifest.routes[0]?.description || manifest.siteTagline,
      publisher: { '@id': `${origin}/#organization` },
      inLanguage: ['en', 'hi'],
    },
  ];

  // SoftwareApplication on homepage, studio, plans, and core SEO landing pages
  const softwarePages = new Set([
    'home',
    'studio',
    'plans',
    'ai-talking-avatar',
    '3d-character-studio',
    'talking-animal-characters',
    'ai-lip-sync',
    'image-to-3d',
  ]);
  if (softwarePages.has(route.page)) {
    graph.push({
      '@type': 'SoftwareApplication',
      '@id': `${origin}/#software`,
      name: manifest.siteName,
      applicationCategory: 'MultimediaApplication',
      operatingSystem: 'Web Browser (Android, iOS, Windows, macOS)',
      url: `${origin}/`,
      description:
        'Browser-based 3D talking avatar and 2-model duet video creator featuring 20 procedural 3D characters, 60fps real-time formant lip sync, 10 reactions, 8 actions, custom backgrounds, and on-device MP4/WebM export.',
      publisher: { '@id': `${origin}/#organization` },
      featureList: [
        '20 procedural 3D characters (12 animals and 8 humans)',
        'Real-time 60fps audio-to-3D formant lip synchronization',
        '2-model duet mode with separate Left and Right dialogue recording',
        '10 live facial reactions and 8 full-body character actions',
        'Custom image background upload and preset 3D studio scenes',
        '9:16, 1:1, and 16:9 video export directly in the browser',
      ],
      offers: [
        {
          '@type': 'Offer',
          name: 'Free Creator',
          price: '0',
          priceCurrency: 'USD',
          description:
            'Includes all 20 3D characters, 10 reactions, 60-second voice recordings, and up to 1080p browser video exports.',
        },
        {
          '@type': 'Offer',
          name: 'Studio Pro (Architecture Ready)',
          price: '9',
          priceCurrency: 'USD',
          description:
            'Planned monthly tier designed for extended 3-minute recordings, unlimited daily exports, and custom GLB library sync.',
        },
      ],
    });
  }

  // BreadcrumbList on all indexed public subpages
  if (route.includeInSitemap && route.path !== '/') {
    graph.push({
      '@type': 'BreadcrumbList',
      '@id': `${canonicalUrl}#breadcrumb`,
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: `${origin}/`,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: route.breadcrumbLabel || route.title,
          item: canonicalUrl,
        },
      ],
    });
  }

  // FAQPage ONLY on /faq (strictly matching visible FAQ items)
  if (route.page === 'faq' && Array.isArray(manifest.faqItems) && manifest.faqItems.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${canonicalUrl}#faq`,
      mainEntity: manifest.faqItems.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.a,
        },
      })),
    });
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}

function buildPrerenderedBodyHtml(route, manifest) {
  const navLinks = [
    { href: '/', label: 'Characters' },
    { href: '/studio', label: 'Studio' },
    { href: '/image-to-3d', label: 'Image to 3D' },
    { href: '/ai-talking-avatar', label: 'AI Talking Avatar' },
    { href: '/3d-character-studio', label: '3D Character Studio' },
    { href: '/talking-animal-characters', label: 'Talking Animals' },
    { href: '/ai-lip-sync', label: 'AI Lip Sync' },
    { href: '/how-to-use', label: 'How to Use' },
    { href: '/plans', label: 'Plans' },
    { href: '/faq', label: 'FAQ' },
    { href: '/about', label: 'About' },
    { href: '/contact', label: 'Contact' },
  ];

  const sectionsHtml = (route.sections || [])
    .map(
      (sec) =>
        `<section><h2>${escapeHtml(sec.heading)}</h2><p>${escapeHtml(sec.body)}</p></section>`
    )
    .join('');

  const faqHtml =
    route.page === 'faq' && Array.isArray(manifest.faqItems)
      ? `<section><h2>Questions &amp; Answers</h2>${manifest.faqItems
          .map(
            (item) =>
              `<article><h3>${escapeHtml(item.q)}</h3><p>${escapeHtml(item.a)}</p></article>`
          )
          .join('')}</section>`
      : '';

  const navHtml = navLinks
    .map((l) => `<a href="${escapeHtml(l.href)}">${escapeHtml(l.label)}</a>`)
    .join(' · ');

  return [
    '<div data-prerendered-route="' + escapeHtml(route.page) + '" style="max-width:960px;margin:0 auto;padding:32px 20px;font-family:system-ui,-apple-system,sans-serif;color:#0f172a;line-height:1.6;">',
    `<header><p><strong>${escapeHtml(manifest.siteName)}</strong> — ${escapeHtml(manifest.siteTagline)}</p><nav aria-label="Primary navigation">${navHtml}</nav></header>`,
    `<main><h1>${escapeHtml(route.h1 || route.title)}</h1><p>${escapeHtml(route.lead || route.description)}</p>${sectionsHtml}${faqHtml}<p><a href="/studio">Open TALK3D Voice &amp; Duet Studio</a></p></main>`,
    `<footer><p>Contact: <a href="mailto:${escapeHtml(manifest.supportEmail)}">${escapeHtml(manifest.supportEmail)}</a> · <a href="/privacy">Privacy Policy</a> · <a href="/terms">Terms of Service</a></p></footer>`,
    '</div>',
  ].join('');
}

/**
 * Injects route-specific <head> metadata, JSON-LD, and crawler-friendly semantic
 * HTML inside <div id="root"> into an index.html template without duplicating tags.
 */
export function renderRouteHtml(templateHtml, pathname, manifest = loadSeoManifest()) {
  const { route, status, isNotFound } = resolveRouteRecord(pathname, manifest);
  const canonicalUrl = buildCanonicalUrl(route, manifest);
  const jsonLd = buildJsonLdGraph(route, manifest);

  const seoHeadBlock = [
    '<!-- TALK3D-SEO-START -->',
    `    <title>${escapeHtml(route.title)}</title>`,
    `    <meta name="description" content="${escapeHtml(route.description)}" />`,
    `    <meta name="robots" content="${escapeHtml(route.robots || 'index, follow')}" />`,
    canonicalUrl ? `    <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />` : null,
    `    <meta property="og:title" content="${escapeHtml(route.title)}" />`,
    `    <meta property="og:description" content="${escapeHtml(route.description)}" />`,
    `    <meta property="og:site_name" content="${escapeHtml(manifest.siteName)}" />`,
    canonicalUrl ? `    <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />` : null,
    `    <meta property="og:type" content="${escapeHtml(route.ogType || 'website')}" />`,
    '    <meta name="twitter:card" content="summary_large_image" />',
    `    <meta name="twitter:title" content="${escapeHtml(route.title)}" />`,
    `    <meta name="twitter:description" content="${escapeHtml(route.description)}" />`,
    '    <link rel="sitemap" type="application/xml" title="Sitemap" href="/sitemap.xml" />',
    jsonLd
      ? `    <script type="application/ld+json" id="talk3d-jsonld">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>`
      : null,
    '    <!-- TALK3D-SEO-END -->',
  ]
    .filter(Boolean)
    .join('\n');

  let html = templateHtml;
  const markerRegex = /<!-- TALK3D-SEO-START -->[\s\S]*?<!-- TALK3D-SEO-END -->/;
  if (markerRegex.test(html)) {
    html = html.replace(markerRegex, seoHeadBlock);
  } else {
    html = html.replace('</head>', `${seoHeadBlock}\n  </head>`);
  }

  const prerenderedBody = buildPrerenderedBodyHtml(route, manifest);
  html = html.replace('<div id="root"></div>', `<div id="root">${prerenderedBody}</div>`);

  return { html, status, isNotFound, route };
}

/**
 * Generates canonical production XML sitemap (strictly using canonicalOrigin,
 * never exposing dev, preview, or IP addresses, and excluding private/noindex routes).
 */
export function buildCanonicalSitemapXml(manifest = loadSeoManifest()) {
  const origin = String(manifest.canonicalOrigin || 'https://www.talk3d.online').replace(/\/+$/, '');
  const lastmod = manifest.lastmod || new Date().toISOString().split('T')[0];

  const entries = manifest.routes
    .filter((r) => r.includeInSitemap === true)
    .map((entry) => {
      const loc = escapeXml(entry.path === '/' ? `${origin}/` : `${origin}${entry.path}`);
      return [
        '  <url>',
        `    <loc>${loc}</loc>`,
        `    <lastmod>${escapeXml(lastmod)}</lastmod>`,
        `    <changefreq>${escapeXml(entry.changefreq || 'weekly')}</changefreq>`,
        `    <priority>${escapeXml(entry.priority || '0.7')}</priority>`,
        '  </url>',
      ].join('\n');
    })
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    entries,
    '</urlset>',
    '',
  ].join('\n');
}

export function buildCanonicalRobotsTxt(manifest = loadSeoManifest()) {
  const origin = String(manifest.canonicalOrigin || 'https://www.talk3d.online').replace(/\/+$/, '');
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
}

/**
 * Writes prerendered route HTML files (dist/<route>/index.html, dist/404.html),
 * dist/sitemap.xml, and dist/robots.txt after Vite build completes.
 */
export function prerenderDistOutput(distDir, manifest = loadSeoManifest()) {
  const baseIndexPath = path.join(distDir, 'index.html');
  if (!fs.existsSync(baseIndexPath)) {
    return;
  }

  const baseTemplate = fs.readFileSync(baseIndexPath, 'utf8');

  // Prerender all configured routes (public indexed + noindex utility pages)
  for (const route of manifest.routes) {
    const { html } = renderRouteHtml(baseTemplate, route.path, manifest);
    if (route.path === '/') {
      fs.writeFileSync(baseIndexPath, html, 'utf8');
    } else {
      const cleanRel = route.path.replace(/^\/+/, '');
      const routeDir = path.join(distDir, cleanRel);
      fs.mkdirSync(routeDir, { recursive: true });
      fs.writeFileSync(path.join(routeDir, 'index.html'), html, 'utf8');
    }
  }

  // Prerender real 404.html for static hosts & fallback
  const { html: notFoundHtml } = renderRouteHtml(baseTemplate, '/__404__', manifest);
  fs.writeFileSync(path.join(distDir, '404.html'), notFoundHtml, 'utf8');

  // Ensure canonical sitemap.xml and robots.txt in dist/
  fs.writeFileSync(path.join(distDir, 'sitemap.xml'), buildCanonicalSitemapXml(manifest), 'utf8');
  fs.writeFileSync(path.join(distDir, 'robots.txt'), buildCanonicalRobotsTxt(manifest), 'utf8');
}
