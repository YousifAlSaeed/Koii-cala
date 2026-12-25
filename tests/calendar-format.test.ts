import { expect, it } from 'vitest';
import { clockFormat } from '../src/calendar/format';

it('writes noon and midnight properly in both clock styles', () => {
  const write = (hour12: boolean, h: number) => clockFormat(hour12).format(new Date(2000, 0, 1, h, 30));
  expect([0, 12, 13].map((h) => write(true, h))).toEqual(['12:30 am', '12:30 pm', '1:30 pm']);
  expect([0, 12, 13].map((h) => write(false, h))).toEqual(['0:30', '12:30', '13:30']);
});
