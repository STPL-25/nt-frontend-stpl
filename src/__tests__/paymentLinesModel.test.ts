import { describe, expect, it } from 'vitest';
import {
  advanceNet, advanceProblem, cleanLines, kindLabel, lineEffect, lineProblem, lineProblems, lineSign, lineTotals, newLine, savedLineSigned,
  type LineDraft,
} from '@/Application/Payment/paymentLinesModel';

const line = (kind: LineDraft['kind'], description: string, amount: string, id = 1): LineDraft => ({ id, kind, description, amount });

describe('payment lines - signs and labels', () => {
  it('add value and credit note raise the payment; subtract value and debit note lower it', () => {
    expect(lineSign('ADD')).toBe(1);
    expect(lineSign('CREDIT')).toBe(1);
    expect(lineSign('LESS')).toBe(-1);
    expect(lineSign('DEBIT')).toBe(-1);
  });

  it('names each kind the way the user asked for it', () => {
    expect(kindLabel('ADD')).toBe('Add value');
    expect(kindLabel('LESS')).toBe('Subtract value');
    expect(kindLabel('DEBIT')).toBe('Debit note');
    expect(kindLabel('CREDIT')).toBe('Credit note');
  });

  it('a new line starts empty as an added value', () => {
    expect(newLine(7)).toEqual({ id: 7, kind: 'ADD', description: '', amount: '' });
    expect(newLine(8, 'DEBIT').kind).toBe('DEBIT');
  });
});

describe('payment lines - what is wrong with a line', () => {
  it('needs a description and an amount above zero', () => {
    expect(lineProblem(line('ADD', '', '100'))).toMatch(/what this line is for/);
    expect(lineProblem(line('ADD', '  ', '100'))).toMatch(/what this line is for/);
    expect(lineProblem(line('ADD', 'Freight', ''))).toMatch(/above zero/);
    expect(lineProblem(line('ADD', 'Freight', '0'))).toMatch(/above zero/);
    expect(lineProblem(line('ADD', 'Freight', '-5'))).toMatch(/above zero/);
    expect(lineProblem(line('ADD', 'Freight', 'abc'))).toMatch(/above zero/);
    expect(lineProblem(line('ADD', 'Freight', '1,250.50'))).toBe('');
  });

  it('ignores a row left completely empty, and numbers the ones with a problem', () => {
    const lines = [line('ADD', '', '', 1), line('LESS', 'Discount', '', 2), line('DEBIT', 'DN-9', '40', 3)];
    expect(lineProblems(lines)).toEqual(['Line 2: Enter an amount above zero']);
    expect(lineProblems([line('ADD', '', '', 1)])).toEqual([]);
  });
});

describe('payment lines - what is sent and what they come to', () => {
  it('sends only the filled rows, trimmed and rounded to paise', () => {
    const out = cleanLines([line('ADD', '  Freight  ', '100.505', 1), line('ADD', '', '', 2), line('CREDIT', 'CN-1', '25', 3)]);
    expect(out).toEqual([
      { kind: 'ADD', description: 'Freight', amount: 100.51 },
      { kind: 'CREDIT', description: 'CN-1', amount: 25 },
    ]);
  });

  it('adds up what raises and what lowers the payment', () => {
    expect(lineTotals([
      { kind: 'ADD', amount: 100 }, { kind: 'CREDIT', amount: '50.25' }, { kind: 'LESS', amount: 30 }, { kind: 'DEBIT', amount: '10' },
    ])).toEqual({ add: 150.25, less: 40 });
    // a line that cannot be read yet counts as nothing
    expect(lineTotals([{ kind: 'ADD', amount: '' }, { kind: 'LESS', amount: 'x' }, { kind: 'ADD', amount: -4 }])).toEqual({ add: 0, less: 0 });
  });

  it('works an advance net: amount + added lines - lines taken off', () => {
    expect(advanceNet(400000, [{ kind: 'ADD', amount: 10 }, { kind: 'CREDIT', amount: 5 }, { kind: 'LESS', amount: 12 }, { kind: 'DEBIT', amount: 8 }])).toBe(399995);
    expect(advanceNet(100, [])).toBe(100);
    expect(advanceNet(NaN, [{ kind: 'ADD', amount: 5 }])).toBe(5);
    // (sql/105) TDS held back from the advance
    expect(advanceNet(100000, [], 2000)).toBe(98000);
    expect(advanceNet(100000, [{ kind: 'ADD', amount: 100 }, { kind: 'LESS', amount: 40 }], 2000)).toBe(98060);
    expect(advanceNet(100000, [], NaN)).toBe(100000);
  });

  it('refuses an advance with no amount, a bad line, or nothing left after the lines', () => {
    expect(advanceProblem('', [])).toMatch(/advance amount/);
    expect(advanceProblem('0', [])).toMatch(/advance amount/);
    expect(advanceProblem('500', [line('LESS', 'Discount', '', 1)])).toMatch(/Line 1/);
    expect(advanceProblem('500', [line('LESS', 'Discount', '500', 1)])).toMatch(/nothing is left/);
    expect(advanceProblem('500', [line('LESS', 'Discount', '120', 1), line('ADD', 'Freight', '20', 2)])).toBe('');
    expect(advanceProblem('500', [])).toBe('');
    // TDS counts: nothing left once TDS and the lines are taken off
    expect(advanceProblem('500', [], 500)).toBe('After TDS and the lines nothing is left to pay');
    expect(advanceProblem('500', [line('LESS', 'Discount', '300', 1)], 200)).toBe('After TDS and the lines nothing is left to pay');
    expect(advanceProblem('500', [], 10)).toBe('');
  });
});

describe('payment lines - as saved lines', () => {
  it('gives the signed figure and the + / - of a saved line', () => {
    expect(savedLineSigned({ line_kind: 'DEBIT', amount: 40 })).toBe(-40);
    expect(savedLineSigned({ line_kind: 'CREDIT', amount: 60 })).toBe(60);
    expect(lineEffect({ line_kind: 'LESS', amount: 12.345 })).toEqual({ sign: '-', amount: 12.35 });
    expect(lineEffect({ line_kind: 'ADD', amount: 7 })).toEqual({ sign: '+', amount: 7 });
  });
});
