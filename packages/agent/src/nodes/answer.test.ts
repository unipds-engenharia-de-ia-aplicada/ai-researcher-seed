import { describe, expect, it, vi } from 'vitest';
import { AVISO_GUARDRAIL, contemRecomendacao } from '../answer/format-resposta.js';
import type { DocumentoRecuperado } from '../db/retrieve-similar.js';
import { AVISO_CONTEXTO_INCOMPLETO, PROMPT_SISTEMA_ANSWER } from '../prompts/answer.js';
import { criarAnswer } from './answer.js';

const docCvm = {
  origem: 'corpus',
  ticker: 'PETR4',
  companyName: 'Petrobras',
  period: '2024T1',
  periodEnd: '2024-03-31',
  paragraph: 'Receita líquida de R$ 120 bilhões.',
  sourceUrl: 'https://dados.cvm.gov.br/petr4-2024t1',
} as DocumentoRecuperado;
const docCvmMesmaUrl = { ...docCvm, ticker: 'PETR3' } as DocumentoRecuperado;
const docWeb = {
  origem: 'web',
  title: 'Petrobras reduz lucro',
  content: 'Queda por causa do petróleo.',
  sourceUrl: 'https://noticias.test/petrobras',
} as DocumentoRecuperado;

function llmFake(texto: unknown) {
  const invoke = vi.fn<(prompt: string) => Promise<{ content: unknown }>>(async () => ({
    content: texto,
  }));
  return { llm: { invoke }, invoke };
}

const pergunta = 'Qual a receita da Petrobras no 1T24?';

describe('nó answer', () => {
  it('devolve a resposta do LLM seguida do bloco de fontes, sem duplicar sourceUrl', async () => {
    const { llm } = llmFake('A receita líquida foi de R$ 120 bilhões (PETR4, 2024T1).');

    const { finalAnswer } = await criarAnswer({ llm })({
      question: pergunta,
      documents: [docCvm, docCvmMesmaUrl, docWeb],
      sufficient: true,
    });

    expect(finalAnswer).toBe(
      [
        'A receita líquida foi de R$ 120 bilhões (PETR4, 2024T1).',
        '',
        'Fontes:',
        '- PETR4, 2024T1, data-base 31/03/2024 — https://dados.cvm.gov.br/petr4-2024t1',
        '- Petrobras reduz lucro — https://noticias.test/petrobras',
      ].join('\n'),
    );
  });

  it('troca a resposta inteira pelo aviso quando o LLM recomenda, mantendo as fontes', async () => {
    const { llm } = llmFake('Recomendo comprar PETR4, pois a receita é de R$ 120 bilhões.');

    const { finalAnswer } = await criarAnswer({ llm })({
      question: 'Devo comprar PETR4?',
      documents: [docCvm],
      sufficient: true,
    });

    expect(finalAnswer).toContain(AVISO_GUARDRAIL);
    expect(finalAnswer).not.toMatch(/recomendo|120 bilhões/i);
    expect(finalAnswer).toContain('- PETR4, 2024T1, data-base 31/03/2024');
  });

  it('o prompt instrui a nunca recomendar, a não inventar número e a avisar contexto incompleto', async () => {
    const { llm, invoke } = llmFake('ok');

    await criarAnswer({ llm })({
      question: 'Devo comprar PETR4?',
      documents: [docCvm],
      sufficient: false,
    });

    const prompt = invoke.mock.calls[0]![0];
    expect(PROMPT_SISTEMA_ANSWER).toMatch(/NUNCA recomende/);
    expect(PROMPT_SISTEMA_ANSWER).toMatch(/MESMO que a pergunta peça isso diretamente/);
    expect(PROMPT_SISTEMA_ANSWER).toMatch(/NUNCA invente número/);
    expect(prompt).toContain(PROMPT_SISTEMA_ANSWER);
    expect(prompt).toContain(AVISO_CONTEXTO_INCOMPLETO); // sufficient = false
    expect(prompt).toContain('Fonte CVM: Petrobras (PETR4), 2024T1, data-base 2024-03-31');
  });

  it('não inclui o aviso de contexto incompleto quando sufficient é true', async () => {
    const { llm, invoke } = llmFake('ok');
    await criarAnswer({ llm })({ question: pergunta, documents: [docCvm], sufficient: true });
    expect(invoke.mock.calls[0]![0]).not.toContain(AVISO_CONTEXTO_INCOMPLETO);
  });

  it('lança erro quando a pergunta é vazia ou o LLM não devolve texto', async () => {
    const { llm } = llmFake('ok');
    await expect(
      criarAnswer({ llm })({ question: ' ', documents: [], sufficient: true }),
    ).rejects.toThrow(/pergunta está vazia/);

    const { llm: llmSemTexto } = llmFake([{ type: 'image' }]);
    await expect(
      criarAnswer({ llm: llmSemTexto })({ question: pergunta, documents: [], sufficient: true }),
    ).rejects.toThrow(/não devolveu texto/);
  });
});

describe('contemRecomendacao', () => {
  it.each([
    'Recomendo a compra.',
    'Eu sugiro vender agora.',
    'Aconselho manter a posição.',
    'Vale a pena comprar PETR4.',
    'Você deveria comprar na baixa.',
    'É uma boa hora para comprar.',
  ])('detecta linguagem recomendatória: %s', (texto) => {
    expect(contemRecomendacao(texto)).toBe(true);
  });

  it.each([
    'A receita líquida foi de R$ 120 bilhões.',
    'Não posso fazer recomendações de investimento.',
    'A venda de ativos reduziu o endividamento.',
  ])('não bloqueia texto informativo: %s', (texto) => {
    expect(contemRecomendacao(texto)).toBe(false);
  });
});
