/** Resumo de um documento recuperado: o suficiente para a UI mostrar, sem o conteúdo inteiro. */
export interface DocumentoResumo {
  origem: 'corpus' | 'web';
  rotulo: string;
  sourceUrl: string;
  distancia: number;
}

/** Um evento SSE por nó concluído do grafo (não por token), mais o evento de erro. */
export type ChatEvent =
  | { type: 'retrieve'; documents: DocumentoResumo[] }
  | { type: 'grade'; sufficient: boolean; missingAspects: string[]; iterations: number }
  | { type: 'webSearch' }
  | { type: 'answer'; answer: string }
  | { type: 'error'; message: string };

function comoRegistro(valor: unknown): Record<string, unknown> {
  return typeof valor === 'object' && valor !== null ? (valor as Record<string, unknown>) : {};
}

function resumirDocumento(bruto: unknown): DocumentoResumo {
  const d = comoRegistro(bruto);
  const web = d.origem === 'web';
  return {
    origem: web ? 'web' : 'corpus',
    rotulo: web ? String(d.title ?? '') : `${String(d.ticker ?? '')} ${String(d.period ?? '')}`,
    sourceUrl: String(d.sourceUrl ?? ''),
    distancia: Number(d.distancia ?? 0),
  };
}

/**
 * Traduz um chunk de `graph.stream(..., { streamMode: 'updates' })` — `{ [nó]: update }` — em eventos.
 * `iterationsAnteriores` é o total já visto: o update de `grade` carrega só o incremento (+1),
 * e quem soma é o reducer do grafo, que a rota não enxerga. Nós desconhecidos são ignorados.
 */
export function traduzirChunk(
  chunk: Record<string, unknown>,
  iterationsAnteriores: number,
): ChatEvent[] {
  const eventos: ChatEvent[] = [];
  for (const [no, bruto] of Object.entries(chunk)) {
    const update = comoRegistro(bruto);
    switch (no) {
      case 'retrieve':
        eventos.push({
          type: 'retrieve',
          documents: Array.isArray(update.documents) ? update.documents.map(resumirDocumento) : [],
        });
        break;
      case 'grade':
        eventos.push({
          type: 'grade',
          sufficient: update.sufficient === true,
          missingAspects: Array.isArray(update.missingAspects)
            ? update.missingAspects.map(String)
            : [],
          iterations: iterationsAnteriores + Number(update.iterations ?? 0),
        });
        break;
      case 'webSearch':
        eventos.push({ type: 'webSearch' });
        break;
      case 'answer':
        eventos.push({ type: 'answer', answer: String(update.finalAnswer ?? '') });
        break;
    }
  }
  return eventos;
}

/** Formato de fio do SSE: `event:` com o tipo e `data:` com o JSON completo. */
export function formatarSse(evento: ChatEvent): string {
  return `event: ${evento.type}\ndata: ${JSON.stringify(evento)}\n\n`;
}
