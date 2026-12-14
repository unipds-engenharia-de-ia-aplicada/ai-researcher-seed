import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  criarSearchProvider,
  makeGoogleCustomSearchProvider,
  makeSerperProvider,
} from './index.js';

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

afterEach(() => vi.unstubAllGlobals());

describe('makeSerperProvider', () => {
  it('faz POST com X-API-KEY e mapeia organic', async () => {
    const fetchFake = vi
      .fn()
      .mockResolvedValue(
        jsonResponse({ organic: [{ title: 'T', snippet: 'S', link: 'https://a.com' }] }),
      );
    vi.stubGlobal('fetch', fetchFake);
    const r = await makeSerperProvider('k1').search('petr4');
    expect(r).toEqual([{ title: 'T', snippet: 'S', url: 'https://a.com' }]);
    const [url, init] = fetchFake.mock.calls[0]!;
    expect(url).toBe('https://google.serper.dev/search');
    expect(init.method).toBe('POST');
    expect(init.headers['X-API-KEY']).toBe('k1');
    expect(JSON.parse(init.body)).toEqual({ q: 'petr4' });
  });

  it('retorna [] sem organic e lança em HTTP de erro', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(jsonResponse({})));
    expect(await makeSerperProvider('k').search('x')).toEqual([]);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({}, 403)));
    await expect(makeSerperProvider('k').search('x')).rejects.toThrow('403');
  });
});

describe('makeGoogleCustomSearchProvider', () => {
  it('faz GET com key, cx e q e mapeia items', async () => {
    const fetchFake = vi
      .fn()
      .mockResolvedValue(
        jsonResponse({ items: [{ title: 'T', snippet: 'S', link: 'https://b.com' }] }),
      );
    vi.stubGlobal('fetch', fetchFake);
    const r = await makeGoogleCustomSearchProvider('k2', 'cx1').search('vale 3');
    expect(r).toEqual([{ title: 'T', snippet: 'S', url: 'https://b.com' }]);
    const url = new URL(fetchFake.mock.calls[0]![0] as string);
    expect(url.origin + url.pathname).toBe('https://www.googleapis.com/customsearch/v1');
    expect(url.searchParams.get('key')).toBe('k2');
    expect(url.searchParams.get('cx')).toBe('cx1');
    expect(url.searchParams.get('q')).toBe('vale 3');
  });

  it('retorna [] sem items e lança em HTTP de erro', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(jsonResponse({})));
    expect(await makeGoogleCustomSearchProvider('k', 'c').search('x')).toEqual([]);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({}, 500)));
    await expect(makeGoogleCustomSearchProvider('k', 'c').search('x')).rejects.toThrow('500');
  });
});

describe('criarSearchProvider', () => {
  it('usa serper por padrão', async () => {
    const fetchFake = vi.fn().mockResolvedValue(jsonResponse({ organic: [] }));
    vi.stubGlobal('fetch', fetchFake);
    await criarSearchProvider({ SERPER_API_KEY: 'abc' }).search('q');
    expect(fetchFake.mock.calls[0]![0]).toBe('https://google.serper.dev/search');
  });

  it('seleciona google com as duas variáveis', async () => {
    const fetchFake = vi.fn().mockResolvedValue(jsonResponse({ items: [] }));
    vi.stubGlobal('fetch', fetchFake);
    await criarSearchProvider({
      SEARCH_PROVIDER: 'google',
      GOOGLE_API_KEY: 'a',
      GOOGLE_CX: 'b',
    }).search('q');
    expect(String(fetchFake.mock.calls[0]![0])).toContain('googleapis.com/customsearch/v1');
  });

  it('erra se faltar SERPER_API_KEY', () => {
    expect(() => criarSearchProvider({})).toThrow('SERPER_API_KEY');
  });

  it('erra se faltar GOOGLE_CX ou GOOGLE_API_KEY', () => {
    expect(() => criarSearchProvider({ SEARCH_PROVIDER: 'google', GOOGLE_API_KEY: 'a' })).toThrow(
      'GOOGLE_CX',
    );
    expect(() => criarSearchProvider({ SEARCH_PROVIDER: 'google', GOOGLE_CX: 'b' })).toThrow(
      'GOOGLE_API_KEY',
    );
  });

  it('erra para provider desconhecido', () => {
    expect(() => criarSearchProvider({ SEARCH_PROVIDER: 'bing' })).toThrow('desconhecido');
  });
});
