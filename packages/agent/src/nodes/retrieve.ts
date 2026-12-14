import type { ClienteEmbeddings } from '../embeddings/client.js';
import {
  TOP_K_PADRAO,
  type BuscarSimilares,
  type DocumentoRecuperado,
} from '../db/retrieve-similar.js';

export interface RetrieveDeps {
  embeddings: Pick<ClienteEmbeddings, 'embedQuery'>;
  buscarSimilares: BuscarSimilares;
  /** Quantidade de documentos recuperados. Default: 5. */
  topK?: number;
}

export interface RetrieveEstado {
  question: string;
}

export interface RetrieveAtualizacao {
  documents: DocumentoRecuperado[];
}

/** Factory do nó `retrieve`: sem imports globais de rede/banco, tudo chega por parâmetro. */
export function criarRetrieve({ embeddings, buscarSimilares, topK = TOP_K_PADRAO }: RetrieveDeps) {
  return async function retrieve(estado: RetrieveEstado): Promise<RetrieveAtualizacao> {
    const question = estado.question.trim();
    if (!question) throw new Error('retrieve: a pergunta está vazia');
    const vetor = await embeddings.embedQuery(question);
    return { documents: await buscarSimilares(vetor, topK) };
  };
}
