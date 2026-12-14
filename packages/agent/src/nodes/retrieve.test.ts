import { describe, expect, it, vi } from 'vitest';
import type { DocumentoRecuperado } from '../db/retrieve-similar.js';
import { criarRetrieve } from './retrieve.js';

const doc = (id: number): DocumentoRecuperado =>
  ({
    id,
    ticker: 'PETR4',
    period: '2024Q1',
    paragraph: `doc ${id}`,
    distancia: id / 10,
  }) as DocumentoRecuperado;

function montar(topK?: number) {
  const vetor = [0.1, 0.2, 0.3];
  const docs = [doc(1), doc(2)];
  const embeddings = { embedQuery: vi.fn(async () => vetor) };
  const buscarSimilares = vi.fn(async () => docs);
  const retrieve = criarRetrieve({ embeddings, buscarSimilares, topK });
  return { vetor, docs, embeddings, buscarSimilares, retrieve };
}

describe('nó retrieve', () => {
  it('embeda a pergunta e devolve os documentos encontrados (top-k padrão 5)', async () => {
    const { vetor, docs, embeddings, buscarSimilares, retrieve } = montar();

    const resultado = await retrieve({ question: 'Qual a receita da Petrobras?' });

    expect(embeddings.embedQuery).toHaveBeenCalledWith('Qual a receita da Petrobras?');
    expect(buscarSimilares).toHaveBeenCalledWith(vetor, 5);
    expect(resultado).toEqual({ documents: docs });
  });

  it('respeita topK customizado', async () => {
    const { vetor, buscarSimilares, retrieve } = montar(3);
    await retrieve({ question: 'lucro?' });
    expect(buscarSimilares).toHaveBeenCalledWith(vetor, 3);
  });

  it.each(['', '   '])('lança erro quando a pergunta é vazia (%j)', async (question) => {
    const { embeddings, buscarSimilares, retrieve } = montar();

    await expect(retrieve({ question })).rejects.toThrow(/pergunta está vazia/);
    expect(embeddings.embedQuery).not.toHaveBeenCalled();
    expect(buscarSimilares).not.toHaveBeenCalled();
  });
});
