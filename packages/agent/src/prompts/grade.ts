import type { DocumentoRecuperado } from '../db/retrieve-similar.js';

export const PROMPT_SISTEMA_GRADE = `Você é um avaliador de contexto de um assistente de pesquisa financeira.
O contexto disponível contém APENAS indicadores financeiros numéricos (receita líquida, lucro bruto, lucro líquido, ativo total, patrimônio líquido, caixa operacional) por empresa e por trimestre.

Decida se o contexto fornecido é suficiente para responder à pergunta.

Regras:
- "sufficient" só é true se a pergunta puder ser respondida integralmente com os números do contexto (empresa e período corretos presentes, cálculos simples a partir deles incluídos).
- Perguntas qualitativas são SEMPRE insuficientes (sufficient = false), mesmo que o documento seja da empresa certa: motivo ou causa por trás de um número, notícias, fatos relevantes, guidance, projeções e previsão de preço ou de resultados.
- Se faltar empresa, trimestre ou indicador pedido, é insuficiente.
- Em "missingAspects" liste, de forma curta, cada aspecto que falta (ex.: "motivo da queda do lucro", "dados de 2024T3"). Se for suficiente, devolva uma lista vazia.
- Responda somente no formato estruturado solicitado.`;

function formatarDocumento(d: DocumentoRecuperado, i: number): string {
  if (d.origem === 'web') {
    return `[${i + 1}] ${d.title} (${d.sourceUrl})\n${d.content}`;
  }
  return `[${i + 1}] ${d.companyName} (${d.ticker}) — ${d.period}\n${d.paragraph}`;
}

export function montarPromptGrade(question: string, documents: DocumentoRecuperado[]): string {
  const contexto = documents.length
    ? documents.map(formatarDocumento).join('\n\n')
    : '(nenhum documento recuperado)';
  return `${PROMPT_SISTEMA_GRADE}\n\nPergunta:\n${question}\n\nContexto:\n${contexto}`;
}
