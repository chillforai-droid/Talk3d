import { useEffect } from 'react';
import {
  buildClientJsonLdGraph,
  getCanonicalUrlForPage,
  getSeoRouteByPage,
  SITE_NAME,
  type AppPage,
} from '../config/seoConfig';

function upsertMeta(attrName: 'name' | 'property', attrValue: string, content: string): void {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[${attrName}="${attrValue}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attrName, attrValue);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

function removeMeta(attrName: 'name' | 'property', attrValue: string): void {
  const tags = document.head.querySelectorAll(`meta[${attrName}="${attrValue}"]`);
  tags.forEach((node) => node.remove());
}

function upsertSingleCanonical(href: string | null): void {
  const existing = Array.from(document.head.querySelectorAll<HTMLLinkElement>('link[rel="canonical"]'));
  if (!href) {
    existing.forEach((el) => el.remove());
    return;
  }
  if (existing.length === 0) {
    const link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    link.setAttribute('href', href);
    document.head.appendChild(link);
    return;
  }
  existing[0].setAttribute('href', href);
  // Guarantee zero duplicate canonical tags
  for (let i = 1; i < existing.length; i += 1) {
    existing[i].remove();
  }
}

function upsertJsonLd(data: Record<string, unknown> | null): void {
  const existing = document.getElementById('talk3d-jsonld');
  if (!data) {
    existing?.remove();
    return;
  }
  let script = existing as HTMLScriptElement | null;
  if (!script) {
    script = document.createElement('script');
    script.id = 'talk3d-jsonld';
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(data);
}

export function useRouteSeo(page: AppPage): void {
  useEffect(() => {
    const route = getSeoRouteByPage(page);
    const canonicalUrl = getCanonicalUrlForPage(page);

    document.title = route.title;

    upsertMeta('name', 'description', route.description);
    upsertMeta('name', 'robots', route.robots);

    upsertSingleCanonical(canonicalUrl);

    upsertMeta('property', 'og:title', route.title);
    upsertMeta('property', 'og:description', route.description);
    upsertMeta('property', 'og:site_name', SITE_NAME);
    upsertMeta('property', 'og:locale', 'en_IN');
    upsertMeta('property', 'og:type', route.ogType || 'website');
    if (canonicalUrl) {
      const origin = new URL(canonicalUrl).origin;
      const ogImg = `${origin}/og-image.jpg`;
      upsertMeta('property', 'og:url', canonicalUrl);
      upsertMeta('property', 'og:image', ogImg);
      upsertMeta('property', 'og:image:width', '1200');
      upsertMeta('property', 'og:image:height', '675');
      upsertMeta('name', 'twitter:image', ogImg);
    } else {
      removeMeta('property', 'og:url');
    }

    upsertMeta('name', 'twitter:card', 'summary_large_image');
    upsertMeta('name', 'twitter:title', route.title);
    upsertMeta('name', 'twitter:description', route.description);

    upsertJsonLd(buildClientJsonLdGraph(page));
  }, [page]);
}
