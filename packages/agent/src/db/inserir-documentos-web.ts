import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { documentosWeb, type NovoDocumentoWeb } from './schema.js';

/** Função de persistência: injetada no nó `webSearch` para permitir fakes nos testes. */
export type InserirDocumentosWeb = (linhas: NovoDocumentoWeb[]) => Promise<void>;

/** Liga a persistência a um banco, produzindo a função que o nó recebe. */
export function criarInserirDocumentosWeb(db: NodePgDatabase): InserirDocumentosWeb {
  return async (linhas) => {
    if (linhas.length === 0) return;
    await db.insert(documentosWeb).values(linhas);
  };
}
