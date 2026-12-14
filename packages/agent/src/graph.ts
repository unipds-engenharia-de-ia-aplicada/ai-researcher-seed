import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import type { DocumentoRecuperado } from './db/retrieve-similar.js';
import { criarAnswer, type AnswerDeps } from './nodes/answer.js';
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
  /** Resposta final. Não pode se chamar `answer`: o LangGraph proíbe campo de estado com nome de nó. */
  finalAnswer: Annotation<string>({
    reducer: (_anterior, novo) => novo,
    default: () => '',
  }),
  /** Cada passada por `grade` devolve 1; o reducer soma. Não há contador fora do estado. */
  iterations: Annotation<number>({
    reducer: (anterior, novo) => anterior + novo,
    default: () => 0,
  }),
});

export type ResearchStateType = typeof ResearchState.State;

/**
 * Dependências dos nós, todas por função/objeto injetável: nenhuma é o cliente de banco.
 * `grade` e `answer` usam modelos diferentes (MODEL_GRADE, MODEL_ANSWER), então cada um tem o seu LLM.
 */
export type GraphDeps = RetrieveDeps &
  WebSearchDeps & {
    llmGrade: GradeDeps['llm'];
    llmAnswer: AnswerDeps['llm'];
  };

/** A decisão vive na aresta: lê o que `grade` produziu e escolhe o próximo nó. */
export function decidirAposGrade(estado: ResearchStateType): 'webSearch' | 'answer' {
  if (estado.sufficient) return 'answer';
  if (estado.iterations >= MAX_ITERATIONS) return 'answer';
  return 'webSearch';
}

/** retrieve → grade → [suficiente ou limite: answer → fim | insuficiente: webSearch → retrieve] */
export function buildGraph(deps: GraphDeps) {
  const retrieve = criarRetrieve(deps);
  const grade = criarGrade({ llm: deps.llmGrade });
  const webSearch = criarWebSearch(deps);
  const answer = criarAnswer({ llm: deps.llmAnswer });

  return new StateGraph(ResearchState)
    .addNode('retrieve', retrieve)
    .addNode('grade', async (estado) => ({ ...(await grade(estado)), iterations: 1 }))
    .addNode('webSearch', webSearch)
    .addNode('answer', answer)
    .addEdge(START, 'retrieve')
    .addEdge('retrieve', 'grade')
    .addConditionalEdges('grade', decidirAposGrade, ['webSearch', 'answer'])
    .addEdge('webSearch', 'retrieve')
    .addEdge('answer', END)
    .compile();
}
