import { asc, cosineDistance, getTableColumns, gt, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { documentos, documentosWeb, type Documento, type DocumentoWeb } from './schema.js';

export const TOP_K_PADRAO = 5;

/** Trimestre de uma empresa, vindo do corpus CVM, sem o vetor, com a distância de cosseno até a consulta. */
export type DocumentoCorpusRecuperado = Omit<Documento, 'embedding'> & {
  origem: 'corpus';
  distancia: number;
};

/** Chunk de página web, sem o vetor, com a distância de cosseno até a consulta. */
export type DocumentoWebRecuperado = Omit<DocumentoWeb, 'embedding'> & {
  origem: 'web';
  distancia: number;
};

/** Documento recuperado de qualquer fonte. A distância é comparável entre as fontes (menor = mais próximo). */
export type DocumentoRecuperado = DocumentoCorpusRecuperado | DocumentoWebRecuperado;

/** Função de busca por similaridade: injetada no nó `retrieve` para permitir fakes nos testes. */
export type BuscarSimilares = (
  embedding: number[],
  topK?: number,
) => Promise<DocumentoRecuperado[]>;

/** Busca os `topK` trimestres do corpus CVM mais próximos do embedding, usando a distância de cosseno (`<=>`). */
export async function retrieveCorpus(
  db: NodePgDatabase,
  embedding: number[],
  topK: number = TOP_K_PADRAO,
): Promise<DocumentoCorpusRecuperado[]> {
  const colunas: Record<string, unknown> = getTableColumns(documentos);
  delete colunas.embedding;
  const distancia = cosineDistance(documentos.embedding, embedding);

  const linhas = await db
    .select({
      ...(colunas as Omit<ReturnType<typeof getTableColumns<typeof documentos>>, 'embedding'>),
      distancia: sql<number>`${distancia}`.mapWith(Number),
    })
    .from(documentos)
    .orderBy(asc(distancia))
    .limit(topK);

  return linhas.map((linha) => ({ ...linha, origem: 'corpus' as const }));
}

/**
 * Monta (sem executar) a consulta aos chunks web ainda válidos em `agora`.
 * Separada da execução para o filtro de expirados poder ser inspecionado em teste, sem banco.
 */
export function consultaWebValidos(
  db: NodePgDatabase,
  embedding: number[],
  topK: number,
  agora: Date,
) {
  const colunas: Record<string, unknown> = getTableColumns(documentosWeb);
  delete colunas.embedding;
  const distancia = cosineDistance(documentosWeb.embedding, embedding);

  return db
    .select({
      ...(colunas as Omit<ReturnType<typeof getTableColumns<typeof documentosWeb>>, 'embedding'>),
      distancia: sql<number>`${distancia}`.mapWith(Number),
    })
    .from(documentosWeb)
    .where(gt(documentosWeb.expiresAt, agora))
    .orderBy(asc(distancia))
    .limit(topK);
}

/** Busca os `topK` chunks web mais próximos do embedding, ignorando os expirados. */
export async function retrieveWeb(
  db: NodePgDatabase,
  embedding: number[],
  topK: number = TOP_K_PADRAO,
  agora: Date = new Date(),
): Promise<DocumentoWebRecuperado[]> {
  const linhas = await consultaWebValidos(db, embedding, topK, agora);
  return linhas.map((linha) => ({ ...linha, origem: 'web' as const }));
}

/** Junta resultados de várias fontes, ordena só pela distância e devolve os `topK` mais próximos. */
export function combinarPorDistancia(
  fontes: DocumentoRecuperado[][],
  topK: number,
): DocumentoRecuperado[] {
  return fontes
    .flat()
    .sort((a, b) => a.distancia - b.distancia)
    .slice(0, topK);
}

/** Busca no corpus CVM e nos chunks web válidos, e combina os dois pela distância. */
export async function retrieveSimilar(
  db: NodePgDatabase,
  embedding: number[],
  topK: number = TOP_K_PADRAO,
): Promise<DocumentoRecuperado[]> {
  const [corpus, web] = await Promise.all([
    retrieveCorpus(db, embedding, topK),
    retrieveWeb(db, embedding, topK),
  ]);
  return combinarPorDistancia([corpus, web], topK);
}

/** Liga a busca a um banco, produzindo a função que o nó recebe. */
export function criarBuscarSimilares(db: NodePgDatabase): BuscarSimilares {
  return (embedding, topK) => retrieveSimilar(db, embedding, topK);
}
