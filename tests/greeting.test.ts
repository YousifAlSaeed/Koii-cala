import { describe, expect, it } from 'vitest';
import { greetingFor, nameToGreet } from '../src/home/greeting';

describe('greeting', () => {
  it('follows the day', () => {
    expect([6, 11.99].map(greetingFor)).toEqual(['Good morning', 'Good morning']);
    expect([12, 19].map(greetingFor)).toEqual(['Good afternoon', 'Good afternoon']);
    expect([19.5, 23.9, 0, 4].map(greetingFor)).toEqual(Array(4).fill('Good evening'));
  });
  it('uses the chosen name, then the username', () => {
    expect(nameToGreet(' Mina ', 'pc-user')).toBe('Mina');
    expect(nameToGreet('  ', 'sam')).toBe('Sam');
    expect(nameToGreet('', '')).toBe('');
  });
});
