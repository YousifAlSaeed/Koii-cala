import { describe, expect, it } from 'vitest';
import { addMonths, cleanGood, drawOne, firstJar, firstUse, goodDate, inYear, lastJar, monthsBetween, paperFor, pileOf, yearsToKeep } from '../src/core/good';
import { pdfOf } from '../src/core/pdf';
import type { GoodThing } from '../src/core/types';

const thing = (on: string, id = on): GoodThing => ({ id, on, text: 'Tea', color: 0 });

describe('good things', () => {
  it('steps over the end of a year', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -13)).toBe('2025-12');
    expect(monthsBetween('2026-11', '2027-02')).toBe(3);
  });

  it('finds when the app was first used', () => {
    const none = { hobbies: [], hobbyLog: {}, water: {} };
    expect(firstUse(none, '2026-12-26')).toBe('2026-12-26');
    const hobby = { id: 'a', name: 'Read', createdOn: '2026-11-03', archived: true };
    expect(firstUse({ hobbies: [hobby], hobbyLog: { '2026-11-04': ['a'] }, water: { '2026-10-30': { cups: 1, goal: 8 } } }, '2026-12-26')).toBe('2026-10-30');
  });

  it('has a jar for each month since then, and never hides one with something in it', () => {
    const s = { startedOn: '2026-11-20', goodThings: [] as GoodThing[] };
    expect([firstJar(s, '2027-01-02'), lastJar(s, '2027-01-02')]).toEqual(['2026-11', '2027-01']);
    s.goodThings = [thing('2026-09-01'), thing('2027-03-01')];
    expect([firstJar(s, '2027-01-02'), lastJar(s, '2027-01-02')]).toEqual(['2026-09', '2027-03']);
  });

  it('writes the day with its date', () => {
    expect(goodDate('2026-11-08', '2026-12-26')).toBe('Sunday, November 8th');
    expect(goodDate('2026-11-08', '2027-01-01')).toBe('Sunday, November 8th, 2026');
    const ends = ['01', '02', '03', '11', '12', '13', '21', '22', '23', '30'].map((d) => goodDate(`2026-10-${d}`, '2026-12-26').split(' ')[2]);
    expect(ends).toEqual(['1st', '2nd', '3rd', '11th', '12th', '13th', '21st', '22nd', '23rd', '30th']);
  });

  it('gives longer texts bigger paper', () => {
    expect(['First snow', 'Someone saved me a seat on the train.', 'It cost 3.50 today'].map(paperFor)).toEqual(['note', 'note', 'note']);
    expect(paperFor('It snowed. We made soup.')).toBe('card');
    expect(paperFor('It snowed. We made soup! Then we slept.')).toBe('letter');
    expect(paperFor('one two three four five six seven eight nine ten eleven twelve thirteen')).toBe('card');
    expect(paperFor('今日は雪が降った。スープを作った。よく眠れた。')).toBe('letter');
  });

  it('tidies what was typed', () => {
    expect(cleanGood('  a   b \n\n\n c ')).toBe('a b\nc');
    expect(cleanGood(' \n ')).toBe('');
  });

  it('draws every star once before one comes back', () => {
    const all = [thing('2026-12-01'), thing('2026-12-02')];
    expect(drawOne(all, new Set(['2026-12-01']))?.id).toBe('2026-12-02');
    expect(drawOne(all, new Set(all.map((g) => g.id)))).toBeDefined();
    expect(drawOne([], new Set())).toBeUndefined();
  });

  it('keeps every star inside the jar, however full', () => {
    for (const count of [0, 1, 20, 31, 90, 150]) {
      const pile = pileOf(count);
      expect(pile).toHaveLength(count);
      for (const { x, y, size } of pile) {
        expect(Math.abs(x)).toBeLessThan(23.5);
        expect(y).toBeLessThan(0);
        expect(y - size * 17).toBeGreaterThan(-60);
      }
    }
    expect(pileOf(9999).length).toBeGreaterThan(150);
  });

  it('makes a PDF only of finished years, once', () => {
    const goodThings = [thing('2025-05-01'), thing('2026-02-02'), thing('2026-01-01'), thing('2027-01-01')];
    expect(yearsToKeep({ goodThings, goodYears: [2025] }, '2026-12-31')).toEqual([]);
    expect(yearsToKeep({ goodThings, goodYears: [] }, '2027-01-01')).toEqual([2025, 2026]);
    expect(inYear({ goodThings }, 2026).map((g) => g.on)).toEqual(['2026-01-01', '2026-02-02']);
  });
});

describe('pdf', () => {
  it('points at every object', () => {
    const jpeg = new Uint8Array([255, 216, 0, 200, 255, 217]);
    const file = pdfOf([{ jpeg, width: 10, height: 20 }, { jpeg, width: 10, height: 20 }], 'Good (things)');
    const text = Array.from(file, (b) => String.fromCharCode(b)).join('');
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('/Count 2 /Kids [5 0 R 7 0 R]');
    expect(text).toContain('/Title (Good things)');
    const table = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(table, table + 4)).toBe('xref');
    const starts = [...text.slice(table).matchAll(/^(\d{10}) 00000 n/gm)].map((m) => Number(m[1]));
    expect(starts).toHaveLength(8);
    starts.forEach((at, i) => expect(text.slice(at).startsWith(`${i + 1} 0 obj`)).toBe(true));
  });
});
