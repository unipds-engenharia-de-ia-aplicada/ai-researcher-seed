import { describe, expect, it } from 'vitest';
import { dividirEmChunks } from './dividir-em-chunks.js';
import { extrairTexto } from './extrair-texto.js';

describe('extrairTexto', () => {
  it('remove tags, scripts, estilos, comentários e decodifica entidades', () => {
    const html = `<html><head><title>x</title><style>p{}</style></head>
      <body><!-- c --><script>alert(1)</script><h1>Lucro &amp; receita</h1><p>Subiu&nbsp;10%</p></body></html>`;
    expect(extrairTexto(html)).toBe('Lucro & receita Subiu 10%');
  });
});

describe('dividirEmChunks', () => {
  it('devolve um chunk só quando o texto cabe na janela', () => {
    expect(dividirEmChunks('abc', 10, 2)).toEqual(['abc']);
  });

  it('repete a sobreposição entre chunks consecutivos', () => {
    expect(dividirEmChunks('abcdefghij', 4, 1)).toEqual(['abcd', 'defg', 'ghij']);
  });

  it('usa 1000/100 por padrão', () => {
    const chunks = dividirEmChunks('a'.repeat(2500));
    expect(chunks.map((c) => c.length)).toEqual([1000, 1000, 700]);
  });

  it('devolve lista vazia para texto vazio', () => {
    expect(dividirEmChunks('')).toEqual([]);
  });

  it('rejeita sobreposição maior ou igual ao tamanho', () => {
    expect(() => dividirEmChunks('abc', 5, 5)).toThrow(/sobreposição/);
  });
});
