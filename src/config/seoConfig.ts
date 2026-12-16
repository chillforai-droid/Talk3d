import seoManifest from '../../seo-routes.json';

export type AppPage =
  | 'home'
  | 'ai-talking-avatar'
  | '3d-character-studio'
  | 'talking-animal-characters'
  | 'ai-lip-sync'
  | 'image-to-3d'
  | 'studio'
  | 'guide'
  | 'feedback'
  | 'dashboard'
  | 'plans'
  | 'contact'
  | 'about'
  | 'faq'
  | 'privacy'
  | 'terms'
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
export const FAQ_SEO_ITEMS: SeoFaqItem[] = seoManifest.faqItems;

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

  const graph: Record<string, unknown>[] = [
    {
      '@type': 'Organization',
      '@id': `${origin}/#organization`,
      name: SITE_NAME,
      url: `${origin}/`,
      email: SITE_SUPPORT_EMAIL,
      contactPoint: [
        {
          '@type': 'ContactPoint',
          contactType: 'customer support',
          email: SITE_SUPPORT_EMAIL,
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
    'plans',
    'ai-talking-avatar',
    '3d-character-studio',
    'talking-animal-characters',
    'ai-lip-sync',
    'image-to-3d',
  ]);

  if (softwarePages.has(page)) {
    graph.push({
      '@type': 'SoftwareApplication',
      '@id': `${origin}/#software`,
      name: SITE_NAME,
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

  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}
