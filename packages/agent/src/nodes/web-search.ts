import type { InserirDocumentosWeb } from '../db/inserir-documentos-web.js';
import type { NovoDocumentoWeb } from '../db/schema.js';
import type { ClienteEmbeddings } from '../embeddings/client.js';
import type { SearchProvider, SearchResult } from '../search/types.js';
import { dividirEmChunks } from '../web/dividir-em-chunks.js';
import { extrairTexto } from '../web/extrair-texto.js';

export const TTL_DIAS_PADRAO = 7;
export const RESULTADOS_POR_QUERY = 3;
export const TIMEOUT_FETCH_MS = 10_000;
const MS_POR_DIA = 24 * 60 * 60 * 1000;

export interface WebSearchDeps {
  searchProvider: SearchProvider;
  embeddings: Pick<ClienteEmbeddings, 'embedDocuments'>;
  inserir: InserirDocumentosWeb;
  /** Dias até o chunk expirar. Default: 7. */
  ttlDias?: number;
  /** Relógio injetável, para fetchedAt/expiresAt determinísticos nos testes. */
  agora?: () => Date;
  /** `fetch` injetável, para os testes não tocarem a rede. */
  fetchFn?: typeof fetch;
}

export interface WebSearchEstado {
  question: string;
  missingAspects: string[];
}

/** Uma query por aspecto faltante; sem aspectos, só a pergunta. */
export function montarQueries(question: string, missingAspects: string[]): string[] {
  const aspectos = missingAspects.map((a) => a.trim()).filter(Boolean);
  if (aspectos.length === 0) return [question];
  return aspectos.map((aspecto) => `${question} ${aspecto}`);
}

/**
 * Factory do nó `webSearch`: busca na web, grava os chunks em `documentos_web` e não devolve
 * nada ao estado — o `retrieve` seguinte encontra o enriquecimento direto no banco.
 */
export function criarWebSearch({
  searchProvider,
  embeddings,
  inserir,
  ttlDias = TTL_DIAS_PADRAO,
  agora = () => new Date(),
  fetchFn = fetch,
}: WebSearchDeps) {
  async function baixarTexto(url: string): Promise<string> {
    const resposta = await fetchFn(url, { signal: AbortSignal.timeout(TIMEOUT_FETCH_MS) });
    if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
    return extrairTexto(await resposta.text());
  }

  async function processarResultado(query: string, resultado: SearchResult): Promise<void> {
    const texto = await baixarTexto(resultado.url);
    const chunks = dividirEmChunks(texto);
    if (chunks.length === 0) return;

    const vetores = await embeddings.embedDocuments(chunks);
    if (vetores.length !== chunks.length) {
      throw new Error(`${chunks.length} chunks, mas ${vetores.length} embeddings`);
    }

    const fetchedAt = agora();
    const expiresAt = new Date(fetchedAt.getTime() + ttlDias * MS_POR_DIA);
    await inserir(
      chunks.map((content, i): NovoDocumentoWeb => ({
        query,
        title: resultado.title,
        content,
        sourceUrl: resultado.url,
        fetchedAt,
        expiresAt,
        embedding: vetores[i],
      })),
    );
  }

  return async function webSearch(estado: WebSearchEstado): Promise<Record<string, never>> {
    const question = estado.question.trim();
    if (!question) throw new Error('webSearch: a pergunta está vazia');

    const urlsVistas = new Set<string>();
    for (const query of montarQueries(question, estado.missingAspects)) {
      const resultados = (await searchProvider.search(query)).slice(0, RESULTADOS_POR_QUERY);
      for (const resultado of resultados) {
        // Mesma página achada por duas queries: não paga embedding duas vezes.
        if (urlsVistas.has(resultado.url)) continue;
        urlsVistas.add(resultado.url);
        try {
          await processarResultado(query, resultado);
        } catch {
          // Página fora do ar, timeout ou HTML inútil: ignora e segue com os outros resultados.
        }
      }
    }
    return {};
  };
}
