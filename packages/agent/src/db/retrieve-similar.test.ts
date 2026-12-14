import { drizzle } from 'drizzle-orm/node-postgres';
import { describe, expect, it } from 'vitest';
import {
  combinarPorDistancia,
  consultaWebValidos,
  type DocumentoRecuperado,
} from './retrieve-similar.js';

const corpus = (id: number, distancia: number) =>
  ({ origem: 'corpus', id, distancia }) as DocumentoRecuperado;
const web = (id: number, distancia: number) =>
  ({ origem: 'web', id, distancia }) as DocumentoRecuperado;

describe('combinarPorDistancia', () => {
  it('mistura corpus e web ordenando só pela distância e corta no topK', () => {
    const r = combinarPorDistancia(
      [
        [corpus(1, 0.3), corpus(2, 0.5)],
        [web(1, 0.1), web(2, 0.4)],
      ],
      3,
    );
    expect(r.map((d) => `${d.origem}${d.id}`)).toEqual(['web1', 'corpus1', 'web2']);
  });
});

describe('consultaWebValidos', () => {
  it('filtra chunks expirados pela data atual e não seleciona o vetor', () => {
    const db = drizzle.mock();
    const { sql, params } = consultaWebValidos(
      db,
      [0.1, 0.2],
      5,
      new Date('2026-01-10T00:00:00Z'),
    ).toSQL();

    expect(sql).toContain('"documentos_web"."expires_at" >');
    expect(params).toContain('2026-01-10T00:00:00.000Z');
    // o vetor só aparece dentro da expressão de distância, nunca como coluna devolvida
    expect(sql).not.toContain('"embedding",');
  });
});
