import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import type { DocumentoRecuperado } from './db/retrieve-similar.js';
import { criarGrade, type GradeDeps } from './nodes/grade.js';
import { criarRetrieve, type RetrieveDeps } from './nodes/retrieve.js';
import { criarWebSearch, type WebSearchDeps } from './nodes/web-search.js';

/** Quantas passadas por `grade` o grafo tolera antes de responder com o contexto que tem. */
export const MAX_ITERATIONS = 2;

/** Estado compartilhado entre os nós: só entram campos que mais de um nó usa. */
export const ResearchState = Annotation.Root({
  question: Annotation<string>,
  documents: Annotation<DocumentoRecuperado[]>({
    reducer: (_anterior, novo) => novo,
    default: () => [],
  }),
  sufficient: Annotation<boolean>({
    reducer: (_anterior, novo) => novo,
    default: () => false,
  }),
  missingAspects: Annotation<string[]>({
    reducer: (_anterior, novo) => novo,
    default: () => [],
  }),
  /** Cada passada por `grade` devolve 1; o reducer soma. Não há contador fora do estado. */
  iterations: Annotation<number>({
    reducer: (anterior, novo) => anterior + novo,
    default: () => 0,
  }),
});

export type ResearchStateType = typeof ResearchState.State;

/** Dependências dos nós, todas por função/objeto injetável: nenhuma é o cliente de banco. */
export type GraphDeps = RetrieveDeps & GradeDeps & WebSearchDeps;

/** A decisão vive na aresta: lê o que `grade` produziu e escolhe o próximo nó. */
export function decidirAposGrade(estado: ResearchStateType): 'webSearch' | typeof END {
  if (estado.sufficient) return END;
  if (estado.iterations >= MAX_ITERATIONS) return END;
  return 'webSearch';
}

/** retrieve → grade → [suficiente ou limite: fim | insuficiente: webSearch → retrieve] */
export function buildGraph(deps: GraphDeps) {
  const retrieve = criarRetrieve(deps);
  const grade = criarGrade(deps);
  const webSearch = criarWebSearch(deps);

  return new StateGraph(ResearchState)
    .addNode('retrieve', retrieve)
    .addNode('grade', async (estado) => ({ ...(await grade(estado)), iterations: 1 }))
    .addNode('webSearch', webSearch)
    .addEdge(START, 'retrieve')
    .addEdge('retrieve', 'grade')
    .addConditionalEdges('grade', decidirAposGrade, ['webSearch', END])
    .addEdge('webSearch', 'retrieve')
    .compile();
}
