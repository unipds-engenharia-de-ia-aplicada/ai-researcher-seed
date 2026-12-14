import type { SearchProvider, SearchResult } from './types.js';

interface SerperResponse {
  organic?: { title?: string; snippet?: string; link?: string }[];
}

export function makeSerperProvider(apiKey: string): SearchProvider {
  return {
    async search(query: string): Promise<SearchResult[]> {
      const res = await fetch('https://google.serper.dev/search', {
        method: 'POST',
        headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: query }),
      });
      if (!res.ok) {
        throw new Error(`Serper falhou: HTTP ${res.status}`);
      }
      const data = (await res.json()) as SerperResponse;
      return (data.organic ?? []).map((o) => ({
        title: o.title ?? '',
        snippet: o.snippet ?? '',
        url: o.link ?? '',
      }));
    },
  };
}
