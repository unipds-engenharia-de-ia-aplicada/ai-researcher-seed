import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseCsvCvm } from './parse-csv.js';

// Fixture em bytes ISO-8859-1 reais (í = 0xED, ô = 0xF4, Ú = 0xDA), igual ao que a CVM publica.
const caminho = fileURLToPath(new URL('./fixtures/dre-latin1.csv', import.meta.url));

describe('parseCsvCvm', () => {
  it('a fixture é mesmo latin1 e não UTF-8 (senão o teste não prova nada)', () => {
    const bytes = readFileSync(caminho);
    expect(bytes.includes(0xed)).toBe(true);
    expect(() => new TextDecoder('utf-8', { fatal: true }).decode(bytes)).toThrow();
  });

  it('decodifica acentos de ISO-8859-1', () => {
    const linhas = parseCsvCvm(caminho);
    expect(linhas[0].DS_CONTA).toBe('Lucro/Prejuízo Consolidado do Período');
    expect(linhas[0].ORDEM_EXERC).toBe('ÚLTIMO');
    expect(linhas[1].DS_CONTA).toBe('Patrimônio Líquido Consolidado');
    expect(linhas[1].ORDEM_EXERC).toBe('PENÚLTIMO');
  });

  it('usa o header como chave e ignora linhas vazias e CRLF', () => {
    const linhas = parseCsvCvm(caminho);
    expect(linhas).toHaveLength(3);
    expect(linhas[0]).toMatchObject({ CD_CVM: '004170', CD_CONTA: '3.11', VL_CONTA: '1234' });
    // CRLF não pode vazar para o último campo.
    expect(linhas[0].ST_CONTA_FIXA).toBe('S');
  });

  it('preenche com string vazia os campos ausentes de uma linha curta', () => {
    const linhas = parseCsvCvm(caminho);
    expect(linhas[2].DS_CONTA).toBe('Linha curta');
    expect(linhas[2].ORDEM_EXERC).toBe('');
    expect(linhas[2].ST_CONTA_FIXA).toBe('');
  });
});
