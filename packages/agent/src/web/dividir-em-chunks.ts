export const TAMANHO_CHUNK_PADRAO = 1000;
export const SOBREPOSICAO_PADRAO = 100;

/** Divide o texto em janelas de `tamanho` caracteres; cada janela repete os últimos `sobreposicao` da anterior. */
export function dividirEmChunks(
  texto: string,
  tamanho: number = TAMANHO_CHUNK_PADRAO,
  sobreposicao: number = SOBREPOSICAO_PADRAO,
): string[] {
  if (sobreposicao >= tamanho) {
    throw new Error('dividirEmChunks: a sobreposição deve ser menor que o tamanho do chunk');
  }
  const passo = tamanho - sobreposicao;
  const chunks: string[] = [];
  for (let inicio = 0; inicio < texto.length; inicio += passo) {
    chunks.push(texto.slice(inicio, inicio + tamanho));
    if (inicio + tamanho >= texto.length) break;
  }
  return chunks;
}
