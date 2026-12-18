import { describe, expect, it } from 'vitest';
import {
  buscarConta,
  buscarContaPorDescricao,
  candidatosTrimestres,
  demonstrativosDaEmpresa,
  demonstrativosVazios,
  inicioTrimestreIso,
  periodEndIso,
  periodoLabel,
  subtrairValorConta,
  valorConta,
} from './select-quarters.js';
import type { LinhaCvm } from '../types.js';

function linha(sobrescritas: Partial<LinhaCvm>): LinhaCvm {
  return {
    CD_CVM: '004170',
    DT_REFER: '2025-09-30',
    DT_INI_EXERC: '2025-07-01',
    ORDEM_EXERC: 'ÚLTIMO',
    VERSAO: '1',
    CD_CONTA: '3.01',
    DS_CONTA: 'Receita',
    ST_CONTA_FIXA: 'S',
    ESCALA_MOEDA: 'MIL',
    VL_CONTA: '100',
    ...sobrescritas,
  };
}

describe('buscarConta', () => {
  it('filtra por conta, data de referência, ordem do exercício e início do exercício', () => {
    const linhas = [
      linha({ VL_CONTA: '1' }),
      linha({ DT_REFER: '2025-06-30', VL_CONTA: '2' }),
      linha({ ORDEM_EXERC: 'PENÚLTIMO', VL_CONTA: '3' }),
      linha({ DT_INI_EXERC: '2025-01-01', VL_CONTA: '4' }),
      linha({ CD_CONTA: '3.03', VL_CONTA: '5' }),
    ];
    const achada = buscarConta(linhas, '3.01', '2025-09-30', 'ÚLTIMO', '2025-07-01');
    expect(achada?.VL_CONTA).toBe('1');
  });

  it('sem dtIniExerc, não filtra pelo início (balanço patrimonial)', () => {
    const linhas = [linha({ DT_INI_EXERC: '', CD_CONTA: '1', VL_CONTA: '7' })];
    expect(buscarConta(linhas, '1', '2025-09-30', 'ÚLTIMO')?.VL_CONTA).toBe('7');
  });

  it('seleciona a versão retificada (maior VERSAO), mesmo se vier antes na lista', () => {
    const linhas = [
      linha({ VERSAO: '3', VL_CONTA: '30' }),
      linha({ VERSAO: '1', VL_CONTA: '10' }),
      linha({ VERSAO: '10', VL_CONTA: '100' }), // comparação numérica, não lexicográfica
      linha({ VERSAO: '2', VL_CONTA: '20' }),
    ];
    expect(buscarConta(linhas, '3.01', '2025-09-30', 'ÚLTIMO', '2025-07-01')?.VL_CONTA).toBe('100');
  });

  it('devolve undefined quando nada casa', () => {
    expect(buscarConta([], '3.01', '2025-09-30', 'ÚLTIMO')).toBeUndefined();
  });
});

describe('buscarContaPorDescricao (posição da conta varia por setor)', () => {
  const descricoes = ['Lucro/Prejuízo Consolidado do Período', 'Lucro ou Prejuízo do Período'];

  it('acha o lucro líquido na posição industrial (3.11)', () => {
    const linhas = [
      linha({
        CD_CONTA: '3.11',
        DS_CONTA: 'Lucro/Prejuízo Consolidado do Período',
        VL_CONTA: '11',
      }),
    ];
    expect(
      buscarContaPorDescricao(linhas, descricoes, '2025-09-30', 'ÚLTIMO', '2025-07-01')?.CD_CONTA,
    ).toBe('3.11');
  });

  it('acha o lucro líquido na posição de outro banco (3.09) com outra descrição', () => {
    const linhas = [
      linha({ CD_CONTA: '3.09', DS_CONTA: 'Lucro ou Prejuízo do Período', VL_CONTA: '9' }),
    ];
    expect(
      buscarContaPorDescricao(linhas, descricoes, '2025-09-30', 'ÚLTIMO', '2025-07-01')?.CD_CONTA,
    ).toBe('3.09');
  });

  it('ignora linha que não é conta fixa da taxonomia', () => {
    const linhas = [
      linha({ CD_CONTA: '3.11.01', DS_CONTA: 'Lucro ou Prejuízo do Período', ST_CONTA_FIXA: 'N' }),
    ];
    expect(
      buscarContaPorDescricao(linhas, descricoes, '2025-09-30', 'ÚLTIMO', '2025-07-01'),
    ).toBeUndefined();
  });

  it('com sub-linha de mesmo nome, fica com a de menor profundidade', () => {
    const linhas = [
      linha({ CD_CONTA: '3.11.01', DS_CONTA: 'Lucro ou Prejuízo do Período', VL_CONTA: '1' }),
      linha({ CD_CONTA: '3.11', DS_CONTA: 'Lucro ou Prejuízo do Período', VL_CONTA: '2' }),
    ];
    expect(
      buscarContaPorDescricao(linhas, descricoes, '2025-09-30', 'ÚLTIMO', '2025-07-01')?.VL_CONTA,
    ).toBe('2');
  });

  it('entre linhas de mesma profundidade, escolhe a maior versão', () => {
    const linhas = [
      linha({
        CD_CONTA: '3.11',
        DS_CONTA: 'Lucro ou Prejuízo do Período',
        VERSAO: '2',
        VL_CONTA: '2',
      }),
      linha({
        CD_CONTA: '3.11',
        DS_CONTA: 'Lucro ou Prejuízo do Período',
        VERSAO: '1',
        VL_CONTA: '1',
      }),
    ];
    expect(
      buscarContaPorDescricao(linhas, descricoes, '2025-09-30', 'ÚLTIMO', '2025-07-01')?.VL_CONTA,
    ).toBe('2');
  });

  it('devolve undefined quando nenhuma descrição casa', () => {
    expect(
      buscarContaPorDescricao([linha({})], descricoes, '2025-09-30', 'ÚLTIMO'),
    ).toBeUndefined();
  });
});

describe('demonstrativosDaEmpresa (consolidado com fallback para individual)', () => {
  it('usa o consolidado quando existe, sem misturar com o individual', () => {
    const ano = demonstrativosVazios();
    ano.dreCon.set('1', [linha({ CD_CVM: '1', VL_CONTA: 'con' })]);
    ano.bpaCon.set('1', [linha({ CD_CVM: '1', VL_CONTA: 'bpa-con' })]);
    ano.dreInd.set('1', [linha({ CD_CVM: '1', VL_CONTA: 'ind' })]);
    ano.bpaInd.set('1', [linha({ CD_CVM: '1', VL_CONTA: 'bpa-ind' })]);

    const resultado = demonstrativosDaEmpresa(ano, '1');
    expect(resultado?.dre[0].VL_CONTA).toBe('con');
    expect(resultado?.bpa[0].VL_CONTA).toBe('bpa-con');
    expect(resultado?.bpp).toEqual([]);
  });

  it('cai para o individual quando não há DRE consolidada (caso Sendas/Assaí)', () => {
    const ano = demonstrativosVazios();
    ano.dreInd.set('2', [linha({ CD_CVM: '2', VL_CONTA: 'ind' })]);
    ano.dfcInd.set('2', [linha({ CD_CVM: '2', VL_CONTA: 'dfc-ind' })]);

    const resultado = demonstrativosDaEmpresa(ano, '2');
    expect(resultado?.dre[0].VL_CONTA).toBe('ind');
    expect(resultado?.dfc[0].VL_CONTA).toBe('dfc-ind');
  });

  it('trata DRE consolidada vazia como ausente', () => {
    const ano = demonstrativosVazios();
    ano.dreCon.set('3', []);
    ano.dreInd.set('3', [linha({ CD_CVM: '3' })]);
    expect(demonstrativosDaEmpresa(ano, '3')).toBeDefined();
  });

  it('devolve undefined quando a empresa não tem nenhuma DRE', () => {
    expect(demonstrativosDaEmpresa(demonstrativosVazios(), '9')).toBeUndefined();
  });
});

describe('valorConta e subtrairValorConta (4º trimestre = anual − 9 meses acumulados)', () => {
  it('lê a escala UNIDADE e assume MIL para qualquer outro valor', () => {
    expect(valorConta(linha({ ESCALA_MOEDA: 'UNIDADE', VL_CONTA: '5' }))).toEqual({
      valor: 5,
      escalaMoeda: 'UNIDADE',
    });
    expect(valorConta(linha({ ESCALA_MOEDA: 'MIL', VL_CONTA: '-7.5' }))).toEqual({
      valor: -7.5,
      escalaMoeda: 'MIL',
    });
  });

  it('subtrai o acumulado de 9 meses do anual, preservando a escala', () => {
    const anual = { valor: 400, escalaMoeda: 'MIL' } as const;
    const ate9Meses = { valor: 290, escalaMoeda: 'MIL' } as const;
    expect(subtrairValorConta(anual, ate9Meses)).toEqual({ valor: 110, escalaMoeda: 'MIL' });
  });

  it('aceita resultado negativo (prejuízo no 4º trimestre)', () => {
    const resultado = subtrairValorConta(
      { valor: 100, escalaMoeda: 'MIL' },
      { valor: 150, escalaMoeda: 'MIL' },
    );
    expect(resultado.valor).toBe(-50);
  });

  it('recusa subtrair escalas diferentes', () => {
    expect(() =>
      subtrairValorConta({ valor: 1, escalaMoeda: 'MIL' }, { valor: 1, escalaMoeda: 'UNIDADE' }),
    ).toThrow(/ESCALA_MOEDA divergente/);
  });
});

describe('datas', () => {
  it('periodEndIso devolve o último dia do mês', () => {
    expect(periodEndIso(2025, 3)).toBe('2025-03-31');
    expect(periodEndIso(2025, 6)).toBe('2025-06-30');
    expect(periodEndIso(2025, 9)).toBe('2025-09-30');
    expect(periodEndIso(2025, 12)).toBe('2025-12-31');
  });

  it('periodEndIso respeita fevereiro em ano bissexto e não bissexto', () => {
    expect(periodEndIso(2024, 2)).toBe('2024-02-29');
    expect(periodEndIso(2025, 2)).toBe('2025-02-28');
    expect(periodEndIso(2100, 2)).toBe('2100-02-28'); // século não múltiplo de 400
    expect(periodEndIso(2000, 2)).toBe('2000-02-29');
  });

  it('inicioTrimestreIso devolve o dia 1 do primeiro mês do trimestre', () => {
    expect(inicioTrimestreIso(2025, 3)).toBe('2025-01-01');
    expect(inicioTrimestreIso(2025, 6)).toBe('2025-04-01');
    expect(inicioTrimestreIso(2025, 9)).toBe('2025-07-01');
    expect(inicioTrimestreIso(2025, 12)).toBe('2025-10-01');
  });

  it('periodoLabel formata trimestre e ano com 2 dígitos', () => {
    expect(periodoLabel(3, 2025)).toBe('1T25');
    expect(periodoLabel(12, 2024)).toBe('4T24');
  });
});

describe('candidatosTrimestres', () => {
  it('começa no trimestre corrente e anda para trás, virando o ano', () => {
    const candidatos = candidatosTrimestres(new Date(Date.UTC(2026, 1, 10)), 5);
    expect(candidatos).toEqual([
      { ano: 2026, mes: 3 },
      { ano: 2025, mes: 12 },
      { ano: 2025, mes: 9 },
      { ano: 2025, mes: 6 },
      { ano: 2025, mes: 3 },
    ]);
  });

  it('último dia do trimestre ainda pertence a ele', () => {
    expect(candidatosTrimestres(new Date(Date.UTC(2025, 11, 31)), 1)).toEqual([
      { ano: 2025, mes: 12 },
    ]);
    expect(candidatosTrimestres(new Date(Date.UTC(2025, 9, 1)), 1)).toEqual([
      { ano: 2025, mes: 12 },
    ]);
  });
});
