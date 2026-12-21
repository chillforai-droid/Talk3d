import type { CharacterConfig } from '../types/talk3d';

export interface RemoteModelsCatalogResponse {
  configured: boolean;
  repo: string;
  branch: string;
  models: CharacterConfig[];
  syncedAt: string | null;
  error?: string;
}

function isSafeHttpsCdnUrl(url: unknown): url is string {
  if (typeof url !== 'string' || !url.startsWith('https://')) return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === 'cdn.jsdelivr.net' ||
      parsed.hostname === 'raw.githubusercontent.com'
    );
  } catch {
    return false;
  }
}

export async function fetchRemoteModelsCatalog(
  forceRefresh = false
): Promise<RemoteModelsCatalogResponse> {
  const endpoint = forceRefresh ? '/api/models/catalog?refresh=1' : '/api/models/catalog';
  try {
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return { configured: false, repo: '', branch: '', models: [], syncedAt: null };
    }
    const data = (await res.json()) as Partial<RemoteModelsCatalogResponse>;
    const rawModels = Array.isArray(data.models) ? data.models : [];
    const safeModels: CharacterConfig[] = rawModels
      .filter(
        (m): m is CharacterConfig =>
          Boolean(m) &&
          typeof m.id === 'string' &&
          typeof m.name === 'string' &&
          isSafeHttpsCdnUrl(m.glbUrl)
      )
      .map((m) => ({
        ...m,
        thumbnailUrl: isSafeHttpsCdnUrl(m.thumbnailUrl) ? m.thumbnailUrl : undefined,
        source: 'github',
      }));

    return {
      configured: Boolean(data.configured),
      repo: typeof data.repo === 'string' ? data.repo : '',
      branch: typeof data.branch === 'string' ? data.branch : 'main',
      models: safeModels,
      syncedAt: typeof data.syncedAt === 'string' ? data.syncedAt : null,
      ...(typeof data.error === 'string' ? { error: data.error } : {}),
    };
  } catch {
    return { configured: false, repo: '', branch: '', models: [], syncedAt: null };
  }
}
