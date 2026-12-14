import { describe, expect, it, vi } from 'vitest';
import type { NovoDocumentoWeb } from '../db/schema.js';
import type { SearchResult } from '../search/types.js';
import { criarWebSearch, montarQueries } from './web-search.js';

const AGORA = new Date('2026-01-10T12:00:00Z');
const resultado = (n: number): SearchResult => ({
  title: `Título ${n}`,
  snippet: '',
  url: `https://site${n}.test/pagina`,
});

function montar(opcoes: {
  resultados?: SearchResult[];
  paginas?: Record<string, string | Error>;
  ttlDias?: number;
}) {
  const { resultados = [], paginas = {}, ttlDias } = opcoes;
  const search = vi.fn<(query: string) => Promise<SearchResult[]>>(async () => resultados);
  const embedDocuments = vi.fn(async (textos: string[]) => textos.map(() => [0.1, 0.2]));
  const linhas: NovoDocumentoWeb[] = [];
  const inserir = vi.fn(async (novas: NovoDocumentoWeb[]) => {
    linhas.push(...novas);
  });
  const fetchFn = vi.fn(async (url: string | URL | Request) => {
    const pagina = paginas[String(url)];
    if (pagina instanceof Error) throw pagina;
    if (pagina === undefined) return new Response('não achei', { status: 404 });
    return new Response(pagina, { status: 200 });
  }) as unknown as typeof fetch;

  const webSearch = criarWebSearch({
    searchProvider: { search },
    embeddings: { embedDocuments },
    inserir,
    fetchFn,
    agora: () => AGORA,
    ttlDias,
  });
  return { webSearch, search, embedDocuments, inserir, linhas, fetchFn };
}

describe('montarQueries', () => {
  it('uma query por aspecto faltante', () => {
    expect(montarQueries('Por que o lucro caiu?', ['motivo', 'guidance'])).toEqual([
      'Por que o lucro caiu? motivo',
      'Por que o lucro caiu? guidance',
    ]);
  });

  it('só a pergunta quando não há aspectos', () => {
    expect(montarQueries('Por que o lucro caiu?', [])).toEqual(['Por que o lucro caiu?']);
  });
});

describe('nó webSearch', () => {
  it('busca só os 3 primeiros resultados, gera chunks com embedding e metadados', async () => {
    const resultados = [1, 2, 3, 4].map(resultado);
    const paginas = Object.fromEntries(
      resultados.map((r, i) => [r.url, `<p>${'x'.repeat(1500)}${i}</p>`]),
    );
    const { webSearch, search, fetchFn, linhas } = montar({ resultados, paginas });

    await webSearch({ question: 'pergunta', missingAspects: ['aspecto'] });

    expect(search).toHaveBeenCalledWith('pergunta aspecto');
    expect(fetchFn).toHaveBeenCalledTimes(3);
    // 1501 caracteres => 2 chunks (1000 + 601) por página, 3 páginas
    expect(linhas).toHaveLength(6);
    expect(linhas[0]).toMatchObject({
      query: 'pergunta aspecto',
      title: 'Título 1',
      sourceUrl: resultados[0]!.url,
      fetchedAt: AGORA,
      expiresAt: new Date('2026-01-17T12:00:00Z'),
      embedding: [0.1, 0.2],
    });
  });

  it('calcula expiresAt a partir do TTL configurado', async () => {
    const r = resultado(1);
    const { webSearch, linhas } = montar({
      resultados: [r],
      paginas: { [r.url]: '<p>texto</p>' },
      ttlDias: 1,
    });

    await webSearch({ question: 'pergunta', missingAspects: [] });

    expect(linhas[0]!.expiresAt).toEqual(new Date('2026-01-11T12:00:00Z'));
  });

  it('sem aspectos faltantes, faz uma única busca com a pergunta', async () => {
    const { webSearch, search } = montar({});
    await webSearch({ question: 'pergunta', missingAspects: [] });
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith('pergunta');
  });

  it.each([
    ['erro de conexão', new Error('ECONNREFUSED')],
    ['timeout', new DOMException('timeout', 'TimeoutError')],
    ['HTTP 404', undefined], // fora de `paginas`: o fake devolve 404
  ])('ignora a página que falha (%s) e segue com as outras', async (_caso, falha) => {
    const [ruim, boa] = [resultado(1), resultado(2)];
    const { webSearch, linhas } = montar({
      resultados: [ruim!, boa!],
      paginas: {
        ...(falha ? { [ruim!.url]: falha } : {}),
        [boa!.url]: '<p>conteúdo bom</p>',
      },
    });

    await webSearch({ question: 'pergunta', missingAspects: [] });

    expect(linhas.map((l) => l.sourceUrl)).toEqual([boa!.url]);
  });

  it('não baixa duas vezes a mesma URL achada por queries diferentes', async () => {
    const r = resultado(1);
    const { webSearch, fetchFn } = montar({
      resultados: [r],
      paginas: { [r.url]: '<p>texto</p>' },
    });

    await webSearch({ question: 'pergunta', missingAspects: ['a', 'b'] });

    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('lança erro quando a pergunta é vazia', async () => {
    const { webSearch, search } = montar({});
    await expect(webSearch({ question: '  ', missingAspects: [] })).rejects.toThrow(
      /pergunta está vazia/,
    );
    expect(search).not.toHaveBeenCalled();
  });
});
