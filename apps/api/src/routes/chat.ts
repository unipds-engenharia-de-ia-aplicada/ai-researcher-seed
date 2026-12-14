import type { FastifyPluginAsync } from 'fastify';
import { chatRequestSchema } from '@hero/contracts';
import { formatarSse, traduzirChunk, type ChatEvent } from './chat-event.js';

/** Só o que a rota usa do grafo compilado: a API não conhece o tipo concreto do LangGraph. */
export interface GraphLike {
  stream(
    input: { question: string },
    options: { streamMode: 'updates'; signal?: AbortSignal },
  ): Promise<AsyncIterable<Record<string, unknown>>>;
}

export interface ChatRouteOptions {
  graph: GraphLike;
}

const chatRoute: FastifyPluginAsync<ChatRouteOptions> = async (app, { graph }) => {
  app.post('/chat', async (request, reply) => {
    const body = chatRequestSchema.safeParse(request.body);
    if (!body.success) {
      return reply
        .code(400)
        .type('application/problem+json')
        .send({
          type: 'about:blank',
          title: 'Requisição inválida',
          status: 400,
          detail: body.error.issues
            .map((i) => `${i.path.join('.') || 'body'}: ${i.message}`)
            .join('; '),
        });
    }

    // A partir daqui a resposta é escrita à mão: o Fastify não deve tocar nela.
    reply.hijack();
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      // no-transform: sem ele o Cloud Run bufferiza a resposta inteira em vez de transmitir.
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });

    // Cliente desconectou no meio: cancela o grafo em vez de gastar LLM à toa.
    const abort = new AbortController();
    reply.raw.on('close', () => {
      if (!reply.raw.writableEnded) abort.abort();
    });

    const escrever = (evento: ChatEvent) => reply.raw.write(formatarSse(evento));

    try {
      let iterations = 0;
      const chunks = await graph.stream(
        { question: body.data.question },
        { streamMode: 'updates', signal: abort.signal },
      );
      for await (const chunk of chunks) {
        for (const evento of traduzirChunk(chunk, iterations)) {
          if (evento.type === 'grade') iterations = evento.iterations;
          escrever(evento);
        }
      }
    } catch (erro) {
      request.log.error({ err: erro }, 'falha na execução do grafo');
      // O detalhe fica no log; o cliente recebe só uma mensagem genérica.
      if (!abort.signal.aborted) {
        escrever({ type: 'error', message: 'Não foi possível concluir a resposta.' });
      }
    } finally {
      reply.raw.end();
    }
  });
};

export default chatRoute;
