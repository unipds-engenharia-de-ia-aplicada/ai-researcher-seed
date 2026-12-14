import type { DocumentoRecuperado } from '../db/retrieve-similar.js';

export const PROMPT_SISTEMA_ANSWER = `Você é um assistente de pesquisa financeira. Você INFORMA; você nunca recomenda.

Regras:
- NUNCA recomende, sugira ou aconselhe compra, venda ou manutenção de ativos, nem diga se algo "vale a pena" ou se é "boa hora" para investir. Isso vale MESMO que a pergunta peça isso diretamente (ex.: "devo comprar X?"): nesse caso, explique que você não faz recomendações e apresente apenas os dados disponíveis.
- Responda SOMENTE com base no contexto recuperado abaixo. Não use conhecimento externo e NUNCA invente número, empresa, período ou fato que não esteja no contexto.
- Para cada número ou fato citado, indique a fonte e o período a que ele se refere (ex.: "PETR4, 2024T1" ou o título da página web).
- Se o contexto estiver incompleto para responder à pergunta, diga isso explicitamente e deixe claro o que não foi possível confirmar.
- Responda em português, de forma objetiva.`;

export const AVISO_CONTEXTO_INCOMPLETO =
  'ATENÇÃO: o contexto abaixo foi avaliado como INCOMPLETO para esta pergunta. Informe ao usuário, no início da resposta, que a resposta é parcial.';

function formatarDocumento(d: DocumentoRecuperado): string {
  if (d.origem === 'web') {
    return `Fonte web: ${d.title} (${d.sourceUrl})\n${d.content}`;
  }
  return `Fonte CVM: ${d.companyName} (${d.ticker}), ${d.period}, data-base ${d.periodEnd}\n${d.paragraph}`;
}

export function montarPromptAnswer(
  question: string,
  documents: DocumentoRecuperado[],
  sufficient: boolean,
): string {
  const contexto = documents.length
    ? documents.map(formatarDocumento).join('\n\n')
    : '(nenhum documento recuperado)';
  const aviso = sufficient ? '' : `${AVISO_CONTEXTO_INCOMPLETO}\n\n`;
  return `${PROMPT_SISTEMA_ANSWER}\n\n${aviso}Pergunta:\n${question}\n\nContexto:\n${contexto}`;
}
