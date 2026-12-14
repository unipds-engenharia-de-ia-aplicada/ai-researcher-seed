import { describe, expect, it, vi } from 'vitest';
import type { DocumentoRecuperado } from './db/retrieve-similar.js';
import { MAX_ITERATIONS, buildGraph, type GraphDeps } from './graph.js';
import type { GradeResultado } from './nodes/grade.js';

const insuficiente: GradeResultado = { sufficient: false, missingAspects: ['motivo da queda'] };
const suficiente: GradeResultado = { sufficient: true, missingAspects: [] };

/** Monta o grafo só com fakes: nenhum banco, rede ou LLM. `respostas` são consumidas na ordem; a última se repete. */
function montar(respostas: GradeResultado[]) {
  let chamadas = 0;
  const documento = { origem: 'corpus', id: 1, distancia: 0.1 } as DocumentoRecuperado;
  const deps: GraphDeps = {
    embeddings: {
      embedQuery: async () => [0.1],
      embedDocuments: async (textos) => textos.map(() => [0.1]),
    },
    buscarSimilares: async () => [documento],
    llm: {
      withStructuredOutput: () => ({
        invoke: async () => respostas[Math.min(chamadas++, respostas.length - 1)],
      }),
    } as unknown as GraphDeps['llm'],
    searchProvider: { search: vi.fn(async () => []) },
    inserir: async () => {},
  };
  return buildGraph(deps);
}

/** Roda o grafo com `stream` e devolve a sequência de nós visitados. */
async function nosVisitados(app: ReturnType<typeof montar>): Promise<string[]> {
  const visitados: string[] = [];
  const fluxo = await app.stream({ question: 'Por que o lucro da Petrobras caiu?' });
  for await (const atualizacao of fluxo) visitados.push(...Object.keys(atualizacao));
  return visitados;
}

describe('grafo', () => {
  it('vai direto de grade ao fim quando o contexto é suficiente', async () => {
    expect(await nosVisitados(montar([suficiente]))).toEqual(['retrieve', 'grade']);
  });

  it('faz o loop retrieve → grade → webSearch → retrieve → grade até ficar suficiente', async () => {
    expect(await nosVisitados(montar([insuficiente, suficiente]))).toEqual([
      'retrieve',
      'grade',
      'webSearch',
      'retrieve',
      'grade',
    ]);
  });

  it('corta em MAX_ITERATIONS rodadas de grade mesmo com o LLM sempre insuficiente', async () => {
    const visitados = await nosVisitados(montar([insuficiente]));

    expect(visitados.filter((no) => no === 'grade')).toHaveLength(MAX_ITERATIONS);
    expect(visitados).toEqual(['retrieve', 'grade', 'webSearch', 'retrieve', 'grade']);
  });
});
