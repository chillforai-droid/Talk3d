import seoManifest from '../../seo-routes.json';

export type AppPage =
  | 'home'
  | 'ai-talking-avatar'
  | 'text-to-talking-avatar'
  | '3d-character-studio'
  | 'talking-animal-characters'
  | 'ai-lip-sync'
  | 'image-to-3d'
  | 'motion-mimic'
  | 'studio'
  | 'story'
  | 'comparisons'
  | 'guide'
  | 'feedback'
  | 'dashboard'
  | 'plans'
  | 'contact'
  | 'about'
  | 'faq'
  | 'privacy'
  | 'terms'
  | 'refund-policy'
  | 'shipping-policy'
  | 'not-found';

export interface SeoSection {
  heading: string;
  body: string;
}

export interface SeoFaqItem {
  q: string;
  a: string;
}

export interface SeoRouteDefinition {
  page: AppPage;
  path: string;
  title: string;
  description: string;
  robots: string;
  includeInSitemap: boolean;
  changefreq?: string;
  priority?: string;
  breadcrumbLabel: string;
  ogType: string;
  h1: string;
  lead: string;
  sections?: SeoSection[];
}

export const SITE_ORIGIN = seoManifest.canonicalOrigin;
export const SITE_NAME = seoManifest.siteName;
export const SITE_SUPPORT_EMAIL = seoManifest.supportEmail;
export const SITE_SUPPORT_PHONE = seoManifest.supportPhone || '+91 9835410429';
export const FAQ_SEO_ITEMS: SeoFaqItem[] = seoManifest.faqItems;
export const AI_LIP_SYNC_FAQ_ITEMS: SeoFaqItem[] =
  (seoManifest as { aiLipSyncFaqItems?: SeoFaqItem[] }).aiLipSyncFaqItems ?? [];

export const SEO_ROUTES: SeoRouteDefinition[] = seoManifest.routes as SeoRouteDefinition[];
export const NOT_FOUND_SEO_ROUTE: SeoRouteDefinition = seoManifest.notFound as SeoRouteDefinition;

const ROUTE_BY_PAGE = new Map<AppPage, SeoRouteDefinition>(
  SEO_ROUTES.map((route) => [route.page, route])
);

const ROUTE_BY_PATH = new Map<string, SeoRouteDefinition>(
  SEO_ROUTES.map((route) => [route.path, route])
);

export function normalizeAppPath(pathname: string): string {
  const cleaned = (pathname || '/').split('?')[0].split('#')[0].replace(/\/+$/, '');
  return cleaned === '' ? '/' : cleaned;
}

export function resolvePageFromPath(pathname: string): AppPage {
  const normalized = normalizeAppPath(pathname);
  const found = ROUTE_BY_PATH.get(normalized);
  return found ? found.page : 'not-found';
}

export function getSeoRouteByPage(page: AppPage): SeoRouteDefinition {
  if (page === 'not-found') return NOT_FOUND_SEO_ROUTE;
  return ROUTE_BY_PAGE.get(page) ?? NOT_FOUND_SEO_ROUTE;
}

export function getPathForPage(page: AppPage): string {
  if (page === 'not-found') return '/404';
  return ROUTE_BY_PAGE.get(page)?.path ?? '/';
}

export function getCanonicalUrlForPage(page: AppPage): string | null {
  if (page === 'not-found') return null;
  const route = getSeoRouteByPage(page);
  const origin = SITE_ORIGIN.replace(/\/+$/, '');
  return route.path === '/' ? `${origin}/` : `${origin}${route.path}`;
}

export function buildClientJsonLdGraph(page: AppPage): Record<string, unknown> | null {
  if (page === 'not-found') return null;

  const route = getSeoRouteByPage(page);
  const origin = SITE_ORIGIN.replace(/\/+$/, '');
  const canonicalUrl = getCanonicalUrlForPage(page);

  const ogImageUrl = `${origin}/og-image.jpg`;
  const logoUrl = `${origin}/favicon-192x192.png`;

  const graph: Record<string, unknown>[] = [
    {
      '@type': 'Organization',
      '@id': `${origin}/#organization`,
      name: SITE_NAME,
      url: `${origin}/`,
      logo: logoUrl,
      email: SITE_SUPPORT_EMAIL,
      telephone: SITE_SUPPORT_PHONE,
      contactPoint: [
        {
          '@type': 'ContactPoint',
          contactType: 'customer support',
          email: SITE_SUPPORT_EMAIL,
          telephone: SITE_SUPPORT_PHONE,
          availableLanguage: ['English', 'Hindi'],
        },
      ],
    },
    {
      '@type': 'WebSite',
      '@id': `${origin}/#website`,
      name: SITE_NAME,
      url: `${origin}/`,
      description: SEO_ROUTES[0]?.description ?? '',
      publisher: { '@id': `${origin}/#organization` },
      inLanguage: ['en', 'hi'],
    },
  ];

  const softwarePages: ReadonlySet<AppPage> = new Set([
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

  if (softwarePages.has(page)) {
    graph.push({
      '@type': 'SoftwareApplication',
      '@id': `${origin}/#software`,
      name: SITE_NAME,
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

  if (route.includeInSitemap && route.path !== '/' && canonicalUrl) {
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
          name: route.breadcrumbLabel,
          item: canonicalUrl,
        },
      ],
    });
  }

  if (page === 'guide' && canonicalUrl) {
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
          text: 'Choose from 32 built-in 3D Style Guide heroes, animals, cartoon stars, or humans (or upload a photo with Image-to-3D) and dress them in 10 layered 3D outfits.',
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

  if (page === 'faq' && canonicalUrl) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${canonicalUrl}#faq`,
      mainEntity: FAQ_SEO_ITEMS.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.a,
        },
      })),
    });
  }

  if (page === 'ai-lip-sync' && canonicalUrl && AI_LIP_SYNC_FAQ_ITEMS.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${canonicalUrl}#faq`,
      mainEntity: AI_LIP_SYNC_FAQ_ITEMS.map((item) => ({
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
