/** Drawings for the library. Covers take the book's own color and only add light and shade. */
const svg = (viewBox: string, body: string, cls: string, more = '') =>
  `<svg class="${cls}" viewBox="${viewBox}" aria-hidden="true"${more}>${body}</svg>`;

const cover = (body: string) => svg('0 0 140 200', body, 'lib-art', ' preserveAspectRatio="none"');

export const COVERS = [
  cover(
    '<path d="M0 112q35-24 70 0t70 0v88H0z" fill="#fff" opacity=".3"/><path d="M0 128q35-24 70 0t70 0v72H0z" fill="#ecd9a0" opacity=".85"/><path d="M0 145q35-24 70 0t70 0v55H0z" fill="#101a2c" opacity=".55"/><path d="M0 163q35-24 70 0t70 0v37H0z" fill="#fff" opacity=".22"/><path d="M0 181q35-24 70 0t70 0v19H0z" fill="#fff" opacity=".3"/>',
  ),
  cover(
    '<g fill="#fff1c4" opacity=".75"><path d="M34 126a38 38 0 0 1 76 0z"/><path d="M34 130h76l-2 8H36z"/><path d="M38 142h68l-6 8H44z"/><path d="M48 154h48q-24 17-48 0z"/></g>',
  ),
  cover(
    '<circle cx="98" cy="112" r="15" fill="#fff" opacity=".7"/><path d="M0 164l42-46 30 32 24-22 44 40v32H0z" fill="#0f1824" opacity=".35"/><path d="M0 184l34-26 38 22 32-18 36 20v18H0z" fill="#0f1824" opacity=".45"/>',
  ),
  cover(
    '<g fill="none" stroke="#fff" stroke-width="2.5"><circle cx="70" cy="146" r="10" opacity=".8"/><circle cx="70" cy="146" r="22" opacity=".55"/><circle cx="70" cy="146" r="34" opacity=".35"/><circle cx="70" cy="146" r="46" opacity=".2"/></g>',
  ),
];

export const LOTUS = svg(
  '0 0 150 130',
  '<path d="M75 74q-42-6-52-42 34 2 52 42zM75 74q42-6 52-42-34 2-52 42z" fill="#d9809a"/><path d="M75 76Q42 48 50 14q26 18 25 62zM75 76q33-28 25-62-26 18-25 62z" fill="#ec9fb3"/><path d="M75 78Q56 40 75 4q19 36 0 74z" fill="#f8c6d0"/><path d="M22 74h106q-4 52-34 56H56Q26 126 22 74z" fill="#4f7f98"/><path d="M22 74h106l-1 10H23z" fill="#8fbdd3"/>',
  'lib-lotus',
);

export const BOWL = svg(
  '0 0 150 130',
  '<path d="M40 12h70c56 40 38 112-4 116H44C2 124-16 52 40 12z" fill="#7fb6d8" opacity=".16"/><path d="M15 52h120c10 38-6 74-29 76H44C21 126 5 90 15 52z" fill="#4f93b8" opacity=".75"/><ellipse cx="75" cy="52" rx="60" ry="7" fill="#a5d3e8" opacity=".8"/><g class="lib-koi"><path d="M38 90c16-20 44-18 58-2l18-12-4 15 6 13-20-8c-16 12-42 12-58-6z" fill="#f8ead9"/><path d="M52 80q12-8 22-6-2 16-16 16zM82 78q10 4 14 10l-14 10z" fill="#f0855a"/><circle cx="46" cy="89" r="2.4" fill="#20252c"/></g><path d="M40 12h70c56 40 38 112-4 116H44C2 124-16 52 40 12z" fill="none" stroke="#cfe6f1" stroke-width="2.5" opacity=".7"/>',
  'lib-bowl',
);

/** The year's progress. `share` runs from 0 to 1. */
export const ring = (count: number, share: number) =>
  svg(
    '0 0 98 98',
    `<circle class="lib-ring-rest" cx="49" cy="49" r="40"/>${share > 0 ? `<circle class="lib-ring-done" cx="49" cy="49" r="40" pathLength="100" stroke-dasharray="${share * 100} 100" transform="rotate(-90 49 49)"/>` : ''}<text x="49" y="59" text-anchor="middle">${count}</text>`,
    'lib-ring',
  );
