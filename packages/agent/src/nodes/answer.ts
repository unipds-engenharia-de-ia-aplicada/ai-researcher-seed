import { formatarResposta } from '../answer/format-resposta.js';
import type { DocumentoRecuperado } from '../db/retrieve-similar.js';
import { montarPromptAnswer } from '../prompts/answer.js';

/** Contrato mínimo do LLM de resposta: texto livre (a decisão de rota não depende dele). */
export interface ClienteLlmResposta {
  invoke(prompt: string): Promise<{ content: unknown }>;
}

export interface AnswerDeps {
  llm: ClienteLlmResposta;
}

export interface AnswerEstado {
  question: string;
  documents: DocumentoRecuperado[];
  sufficient: boolean;
}

export interface AnswerAtualizacao {
  finalAnswer: string;
}

/** Factory do nó `answer`: o LLM chega por parâmetro e a saída passa pelo filtro de guardrail. */
export function criarAnswer({ llm }: AnswerDeps) {
  return async function answer(estado: AnswerEstado): Promise<AnswerAtualizacao> {
    const question = estado.question.trim();
    if (!question) throw new Error('answer: a pergunta está vazia');

    const prompt = montarPromptAnswer(question, estado.documents, estado.sufficient);
    const { content } = await llm.invoke(prompt);
    if (typeof content !== 'string') throw new Error('answer: o LLM não devolveu texto');

    return { finalAnswer: formatarResposta(content, estado.documents) };
  };
}
