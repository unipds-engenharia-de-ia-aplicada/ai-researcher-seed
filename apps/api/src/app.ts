import Fastify from 'fastify';
import chatRoute, { type GraphLike } from './routes/chat.js';
import healthRoute from './routes/health.js';
import { checkDatabase as defaultCheckDatabase } from './db.js';

export interface BuildOptions {
  checkDatabase?: () => Promise<boolean>;
  /** Sem grafo (ainda não montado no bootstrap), a rota /api/chat não é registrada. */
  graph?: GraphLike;
}

export function build({ checkDatabase = defaultCheckDatabase, graph }: BuildOptions = {}) {
  const app = Fastify({ logger: true });

  app.register(
    async (api) => {
      api.register(healthRoute, { checkDatabase });
      if (graph) api.register(chatRoute, { graph });
    },
    { prefix: '/api' },
  );

  return app;
}
