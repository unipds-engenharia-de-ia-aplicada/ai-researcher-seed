import type { SearchProvider, SearchResult } from './types.js';

interface GoogleResponse {
  items?: { title?: string; snippet?: string; link?: string }[];
}

export function makeGoogleCustomSearchProvider(apiKey: string, cx: string): SearchProvider {
  return {
    async search(query: string): Promise<SearchResult[]> {
      const params = new URLSearchParams({ key: apiKey, cx, q: query });
      const res = await fetch(`https://www.googleapis.com/customsearch/v1?${params}`);
      if (!res.ok) {
        throw new Error(`Google Custom Search falhou: HTTP ${res.status}`);
      }
      const data = (await res.json()) as GoogleResponse;
      return (data.items ?? []).map((i) => ({
        title: i.title ?? '',
        snippet: i.snippet ?? '',
        url: i.link ?? '',
      }));
    },
  };
}
