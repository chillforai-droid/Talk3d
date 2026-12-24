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
  const ogImageUrl = `${origin}/og-image.jpg`;
  const logoUrl = `${origin}/favicon-192x192.png`;

  const graph = [
    {
      '@type': 'Organization',
      '@id': `${origin}/#organization`,
      name: manifest.siteName,
      url: `${origin}/`,
      logo: logoUrl,
      email: manifest.supportEmail,
      ...(manifest.supportPhone ? { telephone: manifest.supportPhone } : {}),
      contactPoint: [
        {
          '@type': 'ContactPoint',
          contactType: 'customer support',
          email: manifest.supportEmail,
          ...(manifest.supportPhone ? { telephone: manifest.supportPhone } : {}),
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

  // SoftwareApplication on homepage, studio, story, plans, and core SEO landing pages
  const softwarePages = new Set([
    'home',
    'studio',
    'story',
    'plans',
    'ai-talking-avatar',
    'text-to-talking-avatar',
    '3d-character-studio',
    'talking-animal-characters',
    'ai-lip-sync',
    'image-to-3d',
    'motion-mimic',
  ]);
  if (softwarePages.has(route.page)) {
    graph.push({
      '@type': 'SoftwareApplication',
      '@id': `${origin}/#software`,
      name: manifest.siteName,
      applicationCategory: 'MultimediaApplication',
      operatingSystem: 'Web Browser (Android, iOS, Windows, macOS)',
      url: `${origin}/`,
      image: ogImageUrl,
      description:
        'Browser-based 3D talking avatar, AI voice, and multi-scene Story Mode video creator featuring 32 3D characters, 10 real layered 3D outfits, 10 scenic 3D worlds, 6 drivable vehicles, 14 home & village objects, 12 hand-held tools, 60fps lip sync, and HD MP4 export.',
      publisher: { '@id': `${origin}/#organization` },
      featureList: [
        '32 3D characters (6 Style Guide stars, 12 animals, 5 cartoon stars, and 9 everyday humans)',
        '10 real layered 3D outfits and 10 scenic 3D worlds with grounded furniture',
        'Multi-scene Story Mode with 6 drivable vehicles and 14 drag-and-drop objects',
        '12 hand-held 3D work tools paired with 14 body & work actions',
        'Hindi & English Text-to-Talking 3D Avatar AI Voice & 60fps lip synchronization',
        'Smart Image-to-3D auto-rigging for humans, animals & objects',
      ],
      offers: [
        {
          '@type': 'Offer',
          name: 'Monthly Plan',
          price: '299',
          priceCurrency: 'INR',
          description:
            '30-day Creator Subscription with 1,000 credits, full Studio, Story Mode, 10 3D outfits, 10 scenic worlds, hand tools, Image-to-3D, AI Text-to-Speech, and HD MP4 export.',
        },
        {
          '@type': 'Offer',
          name: 'Yearly Plan',
          price: '2999',
          priceCurrency: 'INR',
          description:
            '365-day Creator Subscription with 1,000 credits every 30 days and full access to all Pro 3D Studio, Story Mode, Outfits, Environments, Tools, Image-to-3D, and AI Voice TTS features.',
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

  // HowTo schema on /how-to-use matching the step-by-step creator workflow
  if (route.page === 'guide' && canonicalUrl) {
    graph.push({
      '@type': 'HowTo',
      '@id': `${canonicalUrl}#howto`,
      name: 'How to Create a 3D Talking Avatar Video With TALK3D',
      description: route.description,
      image: ogImageUrl,
      step: [
        {
          '@type': 'HowToStep',
          position: 1,
          name: 'Pick a 3D Character & Real Outfit',
          text: 'Choose from 26 built-in 3D animals, cartoon stars, or humans (or upload a photo with Image-to-3D) and dress them in 10 layered 3D outfits.',
        },
        {
          '@type': 'HowToStep',
          position: 2,
          name: 'Set 3D Scene, Tools or Story Mode Vehicles',
          text: 'Select a scenic 3D world (Village Chabutra, Farm, Charpai, Palang) or open Story Mode to drag and drop vehicles and home objects.',
        },
        {
          '@type': 'HowToStep',
          position: 3,
          name: 'Add Hindi/English AI Voice or Record Audio',
          text: 'Type your dialogue for AI Text-to-Speech, record directly from your mic, or upload an MP3/WAV/M4A clip for 60fps lip sync.',
        },
        {
          '@type': 'HowToStep',
          position: 4,
          name: 'Export HD MP4 Video for Reels or YouTube',
          text: 'Pick 9:16, 1:1, or 16:9 aspect ratio in 720p or 1080p and export your watermark-free video directly to your device.',
        },
      ],
    });
  }

  // FAQPage on /faq and /ai-lip-sync (strictly matching visible FAQ items)
  const pageFaqItems =
    route.page === 'faq'
      ? manifest.faqItems
      : route.page === 'ai-lip-sync'
        ? manifest.aiLipSyncFaqItems
        : null;
  if (Array.isArray(pageFaqItems) && pageFaqItems.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${canonicalUrl}#faq`,
      mainEntity: pageFaqItems.map((item) => ({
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
    { href: '/story', label: 'Story Mode' },
    { href: '/image-to-3d', label: 'Image to 3D' },
    { href: '/video-to-3d-motion', label: 'Video to 3D Motion' },
    { href: '/ai-talking-avatar', label: 'AI Talking Avatar' },
    { href: '/text-to-talking-avatar', label: 'Text to Talking Avatar' },
    { href: '/3d-character-studio', label: '3D Character Studio' },
    { href: '/talking-animal-characters', label: 'Talking Animals' },
    { href: '/ai-lip-sync', label: 'AI Lip Sync' },
    { href: '/comparisons', label: 'Comparisons' },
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

  const activeFaqItems =
    route.page === 'faq'
      ? manifest.faqItems
      : route.page === 'ai-lip-sync'
        ? manifest.aiLipSyncFaqItems
        : null;
  const faqHeading = route.page === 'ai-lip-sync' ? 'Frequently Asked Questions' : 'Questions &amp; Answers';
  const faqHtml =
    Array.isArray(activeFaqItems) && activeFaqItems.length > 0
      ? `<section><h2>${faqHeading}</h2>${activeFaqItems
          .map(
            (item) =>
              `<article><h3>${escapeHtml(item.q)}</h3><p>${escapeHtml(item.a)}</p></article>`
          )
          .join('')}</section>`
      : '';

  const navHtml = navLinks
    .map(
      (l) =>
        `<a href="${escapeHtml(l.href)}" style="color:#475569;text-decoration:none;font-size:13px;font-weight:500;">${escapeHtml(l.label)}</a>`
    )
    .join(' · ');

  return [
    '<div data-prerendered-route="' + escapeHtml(route.page) + '" style="min-height:100vh;background:#f8f9fb;color:#0f172a;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.6;">',
    `<header style="background:#ffffff;border-bottom:1px solid #e2e8f0;padding:12px 20px;"><div style="max-width:960px;margin:0 auto;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;"><p style="margin:0;font-size:16px;"><strong style="color:#111827;">${escapeHtml(manifest.siteName)}</strong> <span style="color:#64748b;font-size:13px;">— ${escapeHtml(manifest.siteTagline)}</span></p><span style="display:inline-block;background:#fff1ef;color:#ff4d3d;border:1px solid #ffd4cf;border-radius:999px;padding:3px 10px;font-size:12px;font-weight:700;">Loading 3D Studio...</span></div><nav aria-label="Primary navigation" style="max-width:960px;margin:8px auto 0;color:#cbd5e1;font-size:12px;">${navHtml}</nav></header>`,
    `<main style="max-width:960px;margin:0 auto;padding:28px 20px;"><div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:24px;"><h1 style="margin:0 0 10px;font-size:26px;line-height:1.2;color:#0f172a;">${escapeHtml(route.h1 || route.title)}</h1><p style="margin:0 0 18px;font-size:15px;color:#475569;">${escapeHtml(route.lead || route.description)}</p>${sectionsHtml}${faqHtml}<p style="margin:20px 0 0;"><a href="/studio" style="display:inline-block;background:#ff4d3d;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:10px 18px;border-radius:10px;">Open TALK3D Voice &amp; Duet Studio</a></p></div></main>`,
    `<footer style="max-width:960px;margin:0 auto;padding:0 20px 28px;font-size:12px;color:#64748b;"><p style="margin:0;">Contact: <a href="mailto:${escapeHtml(manifest.supportEmail)}" style="color:#ff4d3d;text-decoration:none;">${escapeHtml(manifest.supportEmail)}</a>${manifest.supportPhone ? ` · <a href="tel:${escapeHtml(String(manifest.supportPhone).replace(/\s+/g, ''))}" style="color:#475569;text-decoration:none;">${escapeHtml(manifest.supportPhone)}</a>` : ''} · <a href="/privacy" style="color:#475569;">Privacy Policy</a> · <a href="/terms" style="color:#475569;">Terms of Service</a> · <a href="/refund-policy" style="color:#475569;">Refund Policy</a> · <a href="/shipping-policy" style="color:#475569;">Digital Delivery</a></p></footer>`,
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

  const origin = String(manifest.canonicalOrigin || 'https://www.talk3d.online').replace(/\/+$/, '');
  const ogImageUrl = `${origin}/og-image.jpg`;

  const seoHeadBlock = [
    '<!-- TALK3D-SEO-START -->',
    `    <title>${escapeHtml(route.title)}</title>`,
    `    <meta name="description" content="${escapeHtml(route.description)}" />`,
    `    <meta name="robots" content="${escapeHtml(route.robots || 'index, follow')}" />`,
    '    <meta name="theme-color" content="#111827" />',
    '    <link rel="icon" href="/favicon.ico" sizes="48x48" />',
    '    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />',
    '    <link rel="icon" type="image/png" sizes="96x96" href="/favicon-96x96.png" />',
    '    <link rel="icon" type="image/png" sizes="48x48" href="/favicon-48x48.png" />',
    '    <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />',
    '    <link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png" />',
    '    <link rel="icon" type="image/png" sizes="192x192" href="/favicon-192x192.png" />',
    '    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />',
    '    <link rel="shortcut icon" href="/favicon.ico" />',
    canonicalUrl ? `    <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />` : null,
    `    <meta property="og:title" content="${escapeHtml(route.title)}" />`,
    `    <meta property="og:description" content="${escapeHtml(route.description)}" />`,
    `    <meta property="og:site_name" content="${escapeHtml(manifest.siteName)}" />`,
    '    <meta property="og:locale" content="en_IN" />',
    canonicalUrl ? `    <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />` : null,
    `    <meta property="og:type" content="${escapeHtml(route.ogType || 'website')}" />`,
    `    <meta property="og:image" content="${escapeHtml(ogImageUrl)}" />`,
    '    <meta property="og:image:width" content="1200" />',
    '    <meta property="og:image:height" content="675" />',
    '    <meta name="twitter:card" content="summary_large_image" />',
    `    <meta name="twitter:title" content="${escapeHtml(route.title)}" />`,
    `    <meta name="twitter:description" content="${escapeHtml(route.description)}" />`,
    `    <meta name="twitter:image" content="${escapeHtml(ogImageUrl)}" />`,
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
