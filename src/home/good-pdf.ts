import { today } from '../core/dates';
import { goodDate, inYear, monthName, monthOf, yearsToKeep } from '../core/good';
import { pdfOf, type PdfPage } from '../core/pdf';
import { platform } from '../core/platform';
import { getState, update } from '../core/store';
import type { GoodThing } from '../core/types';
import { paperOf, STAR } from './good-art';

/** An A4 page at 200 dots per inch. Everything below is measured in these. */
const [WIDE, HIGH] = [1654, 2339];
const EDGE = 170;
const TEXT_LEFT = EDGE + 84;
const LINE = 54;
const SERIF = "'Instrument Serif', Georgia, serif";
const UI = "'Segoe UI', system-ui, sans-serif";
const INK = '#2f2a33';
const SOFT = '#7d6f68';
/** Languages that are written from the right. */
const FROM_RIGHT = /^[^A-Za-z\u00c0-\u058f\u0900-\uffff]*[\u0590-\u08ff]/;

/** Breaks a text into lines that fit. Words that are too long, or a language without spaces, break anywhere. */
function wrap(c: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const row of text.split('\n')) {
    let line = '';
    for (const word of row.split(/(?<= )/)) {
      if (c.measureText(line + word.trimEnd()).width <= width) {
        line += word;
        continue;
      }
      if (line) lines.push(line);
      line = '';
      for (const letter of word) {
        if (c.measureText(line + letter).width > width) {
          lines.push(line);
          line = '';
        }
        line += letter;
      }
    }
    lines.push(line);
  }
  return lines;
}

async function draw(year: number, things: GoodThing[]): Promise<PdfPage[]> {
  await Promise.all([document.fonts.load(`46px ${SERIF}`), document.fonts.ready]);
  const canvas = document.createElement('canvas');
  canvas.width = WIDE;
  canvas.height = HIGH;
  const c = canvas.getContext('2d')!;
  const pages: PdfPage[] = [];
  let y = 0;

  const write = (text: string, x: number, at: number, font: string, color: string, align: CanvasTextAlign = 'left') => {
    c.font = font;
    c.fillStyle = color;
    c.textAlign = align;
    c.fillText(text, x, at);
  };
  const star = (x: number, at: number, color: string, size: number) => {
    const path = (points: readonly (readonly [number, number])[], fill: string) => {
      c.beginPath();
      points.forEach(([px, py]) => c.lineTo(x + px * size, at + py * size));
      c.fillStyle = fill;
      c.fill();
    };
    path(STAR, color);
    for (let i = 0; i < 10; i += 2) path([[0, 0], STAR[i], STAR[i + 1]], 'rgb(0 0 0 / 0.12)');
  };
  const begin = () => {
    c.fillStyle = '#fbf5e9';
    c.fillRect(0, 0, WIDE, HIGH);
    y = EDGE;
  };
  const end = async () => {
    write(`Good things of ${year}`, EDGE, HIGH - 90, `26px ${UI}`, SOFT);
    write(String(pages.length + 1), WIDE - EDGE, HIGH - 90, `26px ${UI}`, SOFT, 'right');
    const picture = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9));
    if (!picture) throw new Error('A page could not be drawn');
    pages.push({ jpeg: new Uint8Array(await picture.arrayBuffer()), width: WIDE, height: HIGH });
  };
  /** Starts a new page when there is no room for this much. */
  const room = async (height: number) => {
    if (y + height <= HIGH - 170) return;
    await end();
    begin();
  };

  begin();
  write(`Good things of ${year}`, EDGE, y + 90, `120px ${SERIF}`, INK);
  write(`${things.length} ${things.length === 1 ? 'star' : 'stars'}, from Koi Calendar`, EDGE + 4, y + 154, `32px ${UI}`, SOFT);
  y += 250;

  let month = '';
  for (const thing of things) {
    c.font = `46px ${SERIF}`;
    const lines = wrap(c, thing.text, WIDE - EDGE - TEXT_LEFT);
    const height = 50 + lines.length * LINE + 44;
    const fresh = monthOf(thing.on) !== month;
    await room(height + (fresh ? 130 : 0));
    if (fresh) {
      month = monthOf(thing.on);
      write(monthName(month), EDGE, y + 62, `72px ${SERIF}`, INK);
      c.fillStyle = '#d9cbb4';
      c.fillRect(EDGE, y + 88, WIDE - 2 * EDGE, 2);
      y += 130;
    }
    star(EDGE + 32, y + 40, paperOf(thing.color)[1], 1.9);
    write(goodDate(thing.on, thing.on), TEXT_LEFT, y + 26, `28px ${UI}`, SOFT);
    const right = FROM_RIGHT.test(thing.text);
    c.direction = right ? 'rtl' : 'ltr';
    lines.forEach((line, i) => write(line.trimEnd(), right ? WIDE - EDGE : TEXT_LEFT, y + 50 + (i + 1) * LINE - 12, `46px ${SERIF}`, INK, right ? 'right' : 'left'));
    c.direction = 'ltr';
    y += height;
  }
  await end();
  return pages;
}

/** Saves the good things of a year as a PDF, and says where it is. */
export async function saveYear(year: number): Promise<string> {
  return platform.saveYear(year, pdfOf(await draw(year, inYear(getState(), year)), `Good things of ${year}`));
}

let tried = '';
/** Saves each year that has ended, once. Tries again the next day if that fails. */
export async function keepYears(): Promise<void> {
  const day = today();
  if (tried === day) return;
  tried = day;
  for (const year of yearsToKeep(getState(), day)) {
    try {
      const path = await saveYear(year);
      update((s) => void s.goodYears.push(year));
      await platform.notify(`Your good things of ${year} are saved`, `They are in a PDF: ${path}`);
    } catch (err) {
      console.error(`Could not save ${year}`, err);
    }
  }
}
