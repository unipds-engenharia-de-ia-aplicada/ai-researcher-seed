import { describe, expect, it } from 'vitest';
import { build } from '../app.js';
import type { GraphLike } from './chat.js';

/** Grafo fake: emite os chunks dados e, se `falhaDepois` existir, lança erro depois deles. */
function grafoFake(chunks: Record<string, unknown>[], falhaDepois?: Error): GraphLike {
  return {
    async stream() {
      return (async function* () {
        yield* chunks;
        if (falhaDepois) throw falhaDepois;
      })();
    },
  };
}

const chunksCompletos = [
  {
    retrieve: {
      documents: [
        {
          origem: 'corpus',
          ticker: 'PETR4',
          period: '2024T1',
          sourceUrl: 'https://cvm/1',
          distancia: 0.1,
          paragraph: 'longo',
        },
        {
          origem: 'web',
          title: 'Notícia',
          sourceUrl: 'https://web/1',
          distancia: 0.3,
          content: 'longo',
        },
      ],
    },
  },
  { grade: { sufficient: false, missingAspects: ['motivo'], iterations: 1 } },
  { webSearch: {} },
  { retrieve: { documents: [] } },
  { grade: { sufficient: true, missingAspects: [], iterations: 1 } },
  { answer: { finalAnswer: 'Resposta final.\n\nFontes:\n- x' } },
];

/** Converte o corpo SSE em [{ event, data }]. */
function lerSse(corpo: string) {
  return corpo
    .split('\n\n')
    .filter(Boolean)
    .map((bloco) => {
      const [linhaEvento, linhaData] = bloco.split('\n');
      return {
        event: linhaEvento!.replace('event: ', ''),
        data: JSON.parse(linhaData!.replace('data: ', '')) as Record<string, unknown>,
      };
    });
}

const post = (app: ReturnType<typeof build>, payload: unknown) =>
  app.inject({ method: 'POST', url: '/api/chat', payload: payload as object });

describe('POST /api/chat', () => {
  it('transmite um evento por nó concluído, com os headers de SSE', async () => {
    const app = build({ graph: grafoFake(chunksCompletos) });

    const res = await post(app, { question: 'Por que o lucro caiu?' });

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('text/event-stream');
    expect(res.headers['cache-control']).toBe('no-cache, no-transform');
    expect(res.headers.connection).toBe('keep-alive');

    const eventos = lerSse(res.body);
    expect(eventos.map((e) => e.event)).toEqual([
      'retrieve',
      'grade',
      'webSearch',
      'retrieve',
      'grade',
      'answer',
    ]);
    // documentos resumidos: sem o parágrafo/conteúdo
    expect(eventos[0]!.data.documents).toEqual([
      { origem: 'corpus', rotulo: 'PETR4 2024T1', sourceUrl: 'https://cvm/1', distancia: 0.1 },
      { origem: 'web', rotulo: 'Notícia', sourceUrl: 'https://web/1', distancia: 0.3 },
    ]);
    expect(eventos[1]!.data).toMatchObject({
      sufficient: false,
      missingAspects: ['motivo'],
      iterations: 1,
    });
    // iterations acumula entre as passadas por grade
    expect(eventos[4]!.data).toMatchObject({ sufficient: true, iterations: 2 });
    expect(eventos[2]!.data).toEqual({ type: 'webSearch' });
    expect(eventos[5]!.data).toEqual({ type: 'answer', answer: 'Resposta final.\n\nFontes:\n- x' });
  });

  it('repassa a pergunta validada ao grafo', async () => {
    let recebido: unknown;
    const graph: GraphLike = {
      async stream(input) {
        recebido = input;
        return (async function* () {})();
      },
    };

    await post(build({ graph }), { question: '  PETR4?  ' });

    expect(recebido).toEqual({ question: 'PETR4?' });
  });

  it('escreve um evento de erro e encerra a conexão quando o grafo falha no meio', async () => {
    const app = build({
      graph: grafoFake(chunksCompletos.slice(0, 2), new Error('Vertex fora do ar')),
    });

    const res = await post(app, { question: 'pergunta' });

    expect(res.statusCode).toBe(200);
    const eventos = lerSse(res.body);
    expect(eventos.map((e) => e.event)).toEqual(['retrieve', 'grade', 'error']);
    expect(eventos[2]!.data.message).toBe('Não foi possível concluir a resposta.');
    expect(res.body).not.toContain('Vertex fora do ar'); // o detalhe interno não vaza
  });

  it.each([undefined, {}, { question: '' }, { question: 7 }])(
    'responde 400 em problem+json para body inválido (%j), sem abrir stream',
    async (payload) => {
      const app = build({ graph: grafoFake([]) });

      const res = await post(app, payload);

      expect(res.statusCode).toBe(400);
      expect(res.headers['content-type']).toContain('application/problem+json');
      expect(res.json()).toMatchObject({ title: 'Requisição inválida', status: 400 });
    },
  );
});
