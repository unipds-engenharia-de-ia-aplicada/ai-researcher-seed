import { describe, expect, it } from 'vitest';
import { chatRequestSchema } from './chat.js';

describe('chatRequestSchema', () => {
  it('aceita uma pergunta e remove espaços nas pontas', () => {
    expect(chatRequestSchema.parse({ question: '  Qual a receita da PETR4?  ' })).toEqual({
      question: 'Qual a receita da PETR4?',
    });
  });

  it.each([
    {},
    { question: '' },
    { question: '   ' },
    { question: 42 },
    { question: 'a'.repeat(501) },
  ])('rejeita payload inválido %j', (payload) => {
    expect(chatRequestSchema.safeParse(payload).success).toBe(false);
  });
});
