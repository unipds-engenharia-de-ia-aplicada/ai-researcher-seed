import type { DocumentoRecuperado } from '../db/retrieve-similar.js';

export const AVISO_GUARDRAIL =
  'Não posso recomendar, sugerir ou aconselhar compra, venda ou manutenção de ativos. ' +
  'Este sistema apenas informa dados públicos; a decisão de investimento é sua e, se precisar de orientação, ' +
  'procure um profissional habilitado pela CVM. As fontes consultadas estão listadas abaixo.';

/**
 * Linguagem recomendatória: verbo em primeira pessoa ou construção que indica o que fazer com o ativo.
 * Conservador de propósito: até "não recomendo comprar" é bloqueado — melhor o aviso fixo que um falso negativo.
 */
const PADROES_RECOMENDATORIOS: RegExp[] = [
  /\b(recomendo|recomendaria|sugiro|sugeriria|aconselho|aconselharia)\b/,
  /\bvale a pena (comprar|vender|manter|investir|aportar)\b/,
  /\bdeve(ria)? (comprar|vender|manter)\b/,
  /\b(boa|melhor) (hora|momento|oportunidade) (para|de) (comprar|vender|investir)\b/,
];

export function contemRecomendacao(texto: string): boolean {
  const minusculo = texto.toLowerCase();
  return PADROES_RECOMENDATORIOS.some((padrao) => padrao.test(minusculo));
}

/** '2024-03-31' → '31/03/2024' */
function formatarData(iso: string): string {
  const [ano, mes, dia] = iso.split('-');
  return `${dia}/${mes}/${ano}`;
}

/** Um item por documento, deduplicado por sourceUrl (vale o primeiro, o mais próximo da pergunta). */
export function montarFontes(documents: DocumentoRecuperado[]): string {
  const vistas = new Set<string>();
  const itens: string[] = [];
  for (const d of documents) {
    if (vistas.has(d.sourceUrl)) continue;
    vistas.add(d.sourceUrl);
    itens.push(
      d.origem === 'web'
        ? `- ${d.title} — ${d.sourceUrl}`
        : `- ${d.ticker}, ${d.period}, data-base ${formatarData(d.periodEnd)} — ${d.sourceUrl}`,
    );
  }
  return itens.length ? `Fontes:\n${itens.join('\n')}` : 'Fontes: nenhuma fonte recuperada.';
}

/** Filtro determinístico pós-LLM: troca respostas recomendatórias pelo aviso fixo e sempre anexa as fontes. */
export function formatarResposta(textoLlm: string, documents: DocumentoRecuperado[]): string {
  const corpo = contemRecomendacao(textoLlm) ? AVISO_GUARDRAIL : textoLlm.trim();
  return `${corpo}\n\n${montarFontes(documents)}`;
}
