export interface PdfPage {
  jpeg: Uint8Array;
  /** Size of the picture in pixels. */
  width: number;
  height: number;
}

/** A4, in points. */
const PAPER = [595.28, 841.89];

/** A PDF with one picture on each page. As pictures, every language looks right without packing its fonts. */
export function pdfOf(pages: PdfPage[], title: string): Uint8Array {
  const text = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const starts: number[] = [];
  let size = 0;
  const put = (chunk: string | Uint8Array) => {
    const bytes = typeof chunk === 'string' ? text.encode(chunk) : chunk;
    chunks.push(bytes);
    size += bytes.length;
  };
  /** Objects are numbered from 1, in the order they are written. */
  const object = (body: string, stream?: Uint8Array) => {
    starts.push(size);
    put(`${starts.length} 0 obj\n${body}\n`);
    if (stream) {
      put('stream\n');
      put(stream);
      put('\nendstream\n');
    }
    put('endobj\n');
  };
  const [w, h] = PAPER;
  const draw = `q ${w} 0 0 ${h} 0 0 cm /P Do Q`;

  put('%PDF-1.4\n');
  object('<< /Type /Catalog /Pages 2 0 R >>');
  object(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ')}] >>`);
  object(`<< /Title (${title.replace(/[^\x20-\x7e]|[()\\]/g, '')}) /Producer (Koi Calendar) >>`);
  object(`<< /Length ${draw.length} >>`, text.encode(draw));
  pages.forEach((page, i) => {
    object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Contents 4 0 R /Resources << /XObject << /P ${6 + i * 2} 0 R >> >> >>`);
    object(
      `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>`,
      page.jpeg,
    );
  });
  const table = size;
  put(`xref\n0 ${starts.length + 1}\n0000000000 65535 f \n${starts.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('')}`);
  put(`trailer\n<< /Size ${starts.length + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${table}\n%%EOF\n`);

  const file = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    file.set(chunk, at);
    at += chunk.length;
  }
  return file;
}
