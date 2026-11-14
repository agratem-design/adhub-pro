/* زخارف القوالب على ورقة A4. يحدد الإطار مناطق الرسم بعيداً عن بيانات المراسلة. */

export interface LetterheadTemplate { id: string; name: string; description: string }

export const CLASSIC_TEMPLATE = 'classic';

export const LETTERHEAD_TEMPLATES: LetterheadTemplate[] = [
  { id: 'classic', name: 'الكلاسيكي', description: 'القالب الرسمي الأصلي' },
  { id: 'r01', name: '1 · زوايا مزدوجة', description: 'شريط داكن مائل وشريط ملوّن أعلى الورقة، وتذييل داكن بقطعة ملوّنة' },
  { id: 'r02', name: '2 · شريط اتصال', description: 'أشرطة علوية بلونين، وتذييل ملوّن بوسط أغمق وزوايا داكنة' },
  { id: 'r03', name: '3 · خط علوي', description: 'خط ملوّن ورمادي أعلى اليسار وكتلة داكنة مائلة يميناً، وتذييل داكن' },
  { id: 'r04', name: '4 · لمسة ذهبية', description: 'مثلثات خفيفة أعلى اليمين، وتذييل داكن بشرطة ملوّنة' },
  { id: 'r05', name: '5 · شرائط مائلة', description: 'خط علوي ملوّن وشرائط مائلة على قاعدة داكنة (تذييل أبيض)' },
  { id: 'r06', name: '6 · موجات', description: 'موجتان أعلى الورقة وموجة تذييل متدرّجة' },
  { id: 'r07', name: '7 · قاعدة داكنة', description: 'خط تحت الشعار، وتذييل داكن بشريط ملوّن مائل' },
  { id: 'r08', name: '8 · جبال', description: 'أشكال جبلية أعلى اليمين وأسفل اليسار مع تذييل داكن' },
  { id: 'r09', name: '9 · زاوية حادة', description: 'مثلثات حادة أسفل اليسار فوق تذييل ملوّن' },
  { id: 'r10', name: '10 · لسان رمادي', description: 'خط رمادي علوي، وتذييل ملوّن بلسان رمادي' },
  { id: 'r11', name: '11 · إطار جانبي', description: 'إطار داكن أعلى اليمين وإطار ملوّن أسفل اليسار بزوايا مستديرة' },
  { id: 'r12', name: '12 · خطوط رفيعة', description: 'خطوط رفيعة بمقاطع ملوّنة (تذييل أبيض)' },
  { id: 'r13', name: '13 · تقني', description: 'شريط داكن مائل أعلى اليمين، وتذييل داكن بخط ملوّن متكسّر' },
  { id: 'r14', name: '14 · شريط متدرّج', description: 'شريط متدرّج أعلى وأسفل مع شريطة في الزاويتين' },
  { id: 'r15', name: '15 · ألسنة', description: 'لسان بلونين فوق الشعار وآخر أسفل اليمين (تذييل أبيض)' },
  { id: 'r16', name: '16 · مثلث الزاوية', description: 'شريط علوي ينتهي بمثلث داكن، وتذييل ملوّن بمثلث داكن' },
  { id: 'r17', name: '17 · تذييل مؤطّر', description: 'شريط علوي وأطراف ملوّنة للرأس وتذييل بزوايا مائلة (تذييل أبيض)' },
  { id: 'r18', name: '18 · منحنى أنيق', description: 'منحنى كبير أعلى الورقة، وتذييل بمنحنى صاعد يساراً' },
  { id: 'r19', name: '19 · قاعدة بلونين', description: 'خط تحت الرأس، وتذييل ملوّن بقطعة داكنة مائلة' },
  { id: 'r20', name: '20 · خطوط فضية', description: 'خطوط فضية مائلة أعلى اليسار، وتذييل بلونين مائل' },
];

export const isClassicTemplate = (id?: string | null) => !id || id === CLASSIC_TEMPLATE || !LETTERHEAD_TEMPLATES.some(t => t.id === id);

/* ---------- ألوان ---------- */
function rgb(hex: string): [number, number, number] {
  const m = String(hex || '').trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  const h = !m ? 'D4A72C' : m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1];
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}
/** يمزج اللون مع الأبيض (t>0) أو الأسود (t<0) */
function shade(hex: string, t: number): string {
  const [r, g, b] = rgb(hex);
  const to = t >= 0 ? 255 : 0, k = Math.abs(t);
  const f = (v: number) => Math.round(v + (to - v) * k).toString(16).padStart(2, '0');
  return `#${f(r)}${f(g)}${f(b)}`;
}

const W = 595.276, H = 841.89;
export const DEFAULT_SECONDARY = '#2b2a2e';
const G = '#d6d6d9', GL = '#ececee';
/** أعلى حدّ مسموح للزخارف داخل عرض نص التذييل الأبيض (x 37→557) */
const FY = H - 17;

const n = (v: number) => +v.toFixed(2);
const poly = (pts: [number, number][], fill: string, op = 1) => `<polygon points="${pts.map(([x, y]) => `${n(x)},${n(y)}`).join(' ')}" fill="${fill}"${op < 1 ? ` fill-opacity="${op}"` : ''}/>`;
const rect = (x: number, y: number, w: number, h: number, fill: string, op = 1) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${fill}"${op < 1 ? ` fill-opacity="${op}"` : ''}/>`;
/** خط فاصل رمادي رفيع بعرض النص */
const hair = (y: number) => rect(28, y, W - 56, .7, G);
const grad = (id: string, a: string, b: string) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const band = (top: number, fill: string) => rect(0, top, W, H - top, fill);

export function normalizeTemplateColor(value: string | null | undefined, fallback = '#D4A72C'): string {
  const match = value?.trim().match(/^#?([\da-f]{3}|[\da-f]{6})$/i);
  if (!match) return fallback;
  const hex = match[1];
  return '#' + (hex.length === 3 ? hex.split('').map(c => c + c).join('') : hex);
}

const FOOTER_LIGHT = new Set(['r05', 'r12', 'r15', 'r17']);

export function templateFooterBand(id: string | null | undefined, secondary?: string | null) {
  if (!id || isClassicTemplate(id) || FOOTER_LIGHT.has(id)) return null;
  return { top: 772, fill: shade(normalizeTemplateColor(secondary, DEFAULT_SECONDARY), -.67) };
}

const DRAW: Record<string, (c: string, d: string) => string> = {
  r01: (c, d) => `
  ${poly([[330, 0], [W, 0], [W, 10], [340, 10]], c)}
  ${poly([[346, 10], [W, 10], [W, 14], [350, 14]], shade(c, .5))}
  ${poly([[0, 0], [318, 0], [338, 18], [0, 18]], d)}
  ${hair(137)}${rect(28, 136, 70, 2.4, c)}
  ${band(768, d)}
  ${poly([[0, 761], [236, 761], [244, 768], [0, 768]], c)}
  ${poly([[W - 186, H - 6], [W, H - 6], [W, H], [W - 192, H]], c)}`,

  r02: (c, d) => `
  ${rect(0, 0, W * .3, 10, c)}${rect(W * .3, 0, W * .4, 10, d)}${rect(W * .7, 0, W * .3, 10, c)}
  ${hair(137)}${rect(28, 136, 54, 2.4, c)}${rect(W / 2 - 36, 136, 72, 2.4, d)}${rect(W - 82, 136, 54, 2.4, c)}
  ${band(768, c)}${rect(W * .33, 768, W * .34, H - 768, shade(c, -.14))}
  ${poly([[0, 760], [66, 760], [74, 768], [0, 768]], d)}
  ${poly([[W - 74, 760], [W, 760], [W, 768], [W - 66, 768]], d)}
  ${rect(0, H - 5, W, 5, d)}`,

  r03: (c, d) => `
  ${rect(0, 0, W * .62, 6, c)}${rect(0, 6, W * .58, 7, GL)}
  ${poly([[W * .6, 0], [W, 0], [W, 30], [W * .6 + 30, 30]], d)}
  ${hair(137)}${rect(W / 2 - 60, 136.2, 120, 2, c)}
  ${band(768, d)}
  ${poly([[0, 761], [W * .5, 761], [W * .5 + 8, 768], [0, 768]], c)}
  ${rect(W * .62, H - 6, W * .38, 6, c)}`,

  r04: (c, d) => {
    let tri = '';
    for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) {
      const x = W - 14 - i * 13 - (j % 2) * 6.5, y = 8 + j * 12;
      tri += poly([[x, y], [x + 10, y], [x + 5, y + 9]], G, .6 - i * .05);
    }
    return `${rect(0, 0, W, 3, c)}${tri}
  ${hair(137)}${rect(28, 136, 60, 2.4, c)}
  ${band(768, d)}
  ${poly([[0, 768], [52, 768], [92, H], [0, H]], shade(d, .16))}
  ${poly([[58, 768], [74, 768], [108, H], [92, H]], c)}
  ${rect(0, 768, W, 2.2, c)}`;
  },

  r05: (c, d) => {
    let st = '';
    for (let i = 0; i < 5; i++) { const x = W - 210 + i * 36; st += poly([[x + 8, FY], [x + 34, FY], [x + 26, H - 9], [x, H - 9]], i % 2 ? shade(c, -.2) : c); }
    return `
  ${rect(0, 0, W, 8, c)}
  ${rect(28, 136.4, W - 56, 1.3, c)}${hair(761)}
  ${rect(0, FY, W - 210, 8, GL)}${st}
  ${rect(0, H - 9, W, 9, d)}`;
  },

  r06: (c, d) => `
  <defs>${grad('t6a', c, shade(c, -.35))}${grad('t6t', shade(c, -.2), c)}</defs>
  <path d="M0 0 H${W} V30 C 470 44 320 12 0 26 Z" fill="${shade(c, .6)}"/>
  <path d="M0 0 H${W} V18 C 470 32 320 2 0 14 Z" fill="url(#t6t)"/>
  ${hair(137)}${rect(28, 136, 90, 2.4, c)}
  <path d="M0 ${H} V752 C 90 734 200 762 300 763 C 420 765 500 740 ${W} 742 V${H} Z" fill="${shade(c, .6)}"/>
  <path d="M0 ${H} V766 C 100 752 200 767 300 767 C 420 767 500 752 ${W} 754 V${H} Z" fill="url(#t6a)"/>
  ${rect(0, H - 4, W, 4, d)}`,

  r07: (c, d) => `
  ${rect(0, 0, W, 4, d)}
  ${hair(137)}${rect(28, 135.8, 110, 3, c)}
  ${poly([[150, 762], [W, 762], [W, 770], [142, 770]], c)}
  ${poly([[0, 762], [72, 762], [64, 770], [0, 770]], d)}
  ${band(770, d)}`,

  r08: (c, d) => `
  ${rect(0, 0, W, 7, d)}
  ${poly([[W - 196, 7], [W - 150, 7], [W - 112, 34], [W - 78, 7], [W, 7], [W, 30], [W - 32, 46], [W - 78, 20], [W - 112, 46]], d)}
  ${poly([[W - 150, 7], [W - 124, 7], [W - 112, 16], [W - 100, 7], [W - 78, 7], [W - 112, 34]], c)}
  ${poly([[W - 78, 7], [W - 40, 7], [W, 20], [W, 30], [W - 32, 46], [W - 78, 20]], c, .9)}
  ${hair(137)}
  ${band(770, d)}
  ${poly([[0, 770], [0, 732], [24, 754], [54, 742], [100, 770]], c)}
  ${poly([[0, 770], [0, 752], [16, 762], [32, 770]], shade(c, -.25))}
  ${rect(0, 770, W, 2, c)}`,

  r09: (c, d) => `
  ${poly([[W - 48, 0], [W, 0], [W, 48]], c)}${poly([[W - 26, 0], [W, 0], [W, 26]], d)}
  ${hair(137)}${rect(W - 128, 136, 100, 2.4, c)}
  ${band(772, c)}
  ${poly([[0, 706], [0, H], [124, H]], d)}
  <line x1="2" y1="716" x2="47" y2="772" stroke="#fff" stroke-width="2.2"/>
  ${poly([[0, 770], [0, H], [56, H]], shade(c, -.25))}`,

  r10: (c, d) => `
  ${rect(0, 0, W, 9, G)}${rect(0, 0, 130, 9, c)}
  ${hair(137)}
  <path d="M${W * .5} 772 C ${W * .54} 772 ${W * .555} 761 ${W * .6} 761 H${W} V772 Z" fill="${G}"/>
  ${band(772, c)}
  ${rect(0, H - 5, W, 5, d)}`,

  r11: (c, d) => `
  <path d="M0 0 H${W} V430 a18 18 0 0 1 -18 18 V40 a18 18 0 0 0 -18 -18 H0 Z" fill="${d}"/>
  <path d="M0 560 a18 18 0 0 1 18 18 V752 a18 18 0 0 0 18 18 H${W} V${H} H0 Z" fill="${c}"/>
  ${rect(28, 137, 150, 1.4, c)}`,

  r12: (c, d) => `
  ${rect(0, 0, W, 4, c)}
  ${hair(137)}${rect(28, 135.8, 150, 3, c)}
  ${hair(761)}${rect(W - 178, 759.8, 150, 3, c)}
  ${rect(0, H - 4, W, 4, d)}`,

  r13: (c, d) => `
  ${poly([[W * .52, 0], [W, 0], [W, 24], [W * .52 + 24, 24]], d)}
  ${poly([[W * .52 - 4, 0], [W * .52 + 2, 0], [W * .52 + 26, 24], [W * .52 + 20, 24]], c)}
  ${rect(W * .52 + 24, 21, W, 3, c)}
  ${poly([[W * .64, 28], [W, 28], [W, 34], [W * .64 + 6, 34]], G)}
  ${hair(137)}
  ${band(772, d)}
  ${poly([[0, 755], [74, 755], [88, 769], [W, 769], [W, 773], [86, 773], [72, 759], [0, 759]], c)}
  ${poly([[0, 763], [40, 763], [48, 772], [44, 772], [38, 766], [0, 766]], G)}`,

  r14: (c, d) => `
  <defs>${grad('t14', shade(c, .15), shade(c, -.3))}</defs>
  ${rect(0, 0, W, 16, 'url(#t14)')}
  ${poly([[W - 20, 16], [W, 16], [W, 92], [W - 20, 74]], c, .85)}
  ${rect(28, 136.4, W - 56, 1.4, c)}
  ${band(770, 'url(#t14)')}
  ${poly([[0, 770], [0, 722], [28, 710], [16, 736], [42, 756]], d, .9)}`,

  r15: (c, d) => `
  ${rect(28, 0, 104, 12, c)}${rect(132, 0, 40, 12, d)}
  ${hair(137)}${hair(761)}
  ${rect(W - 132, H - 12, 104, 12, c)}${rect(W - 172, H - 12, 40, 12, d)}`,

  r16: (c, d) => `
  ${rect(0, 0, W - 70, 12, c)}
  ${poly([[W - 78, 0], [W, 0], [W, 56]], d)}
  ${poly([[W - 78, 0], [W - 40, 0], [W - 24, 26]], c)}
  ${hair(137)}
  ${band(772, c)}
  ${poly([[0, 712], [0, H], [90, H]], d)}
  ${poly([[0, 772], [0, H], [44, H]], shade(c, -.25))}`,

  r17: (c, d) => `
  ${rect(0, 0, W, 9, c)}
  ${rect(0, 98, 14, 26, c)}${rect(W - 14, 98, 14, 26, c)}
  ${hair(137)}${rect(W / 2 - 60, 136, 120, 2.4, c)}
  ${rect(0, 757, W, .8, G)}
  ${poly([[0, 763], [10, 763], [34, 826], [0, 826]], d)}
  ${poly([[0, 763], [4, 763], [22, 812], [0, 812]], c)}
  ${poly([[W, 763], [W - 10, 763], [W - 34, 826], [W, 826]], d)}
  ${poly([[W, 763], [W - 4, 763], [W - 22, 812], [W, 812]], c)}
  ${rect(0, H - 10, W, 10, c)}
  ${poly([[W * .38, H - 10], [W * .62, H - 10], [W * .6, H], [W * .4, H]], d)}`,

  r18: (c, d) => `
  <path d="M0 0 H${W} V52 C 540 16 330 2 0 16 Z" fill="${shade(c, .55)}"/>
  <path d="M0 0 H${W} V40 C 540 8 330 -4 0 8 Z" fill="${shade(c, -.2)}"/>
  ${hair(137)}
  <path d="M0 ${H} V702 C 6 742 36 759 104 761 L${W} 761 V${H} Z" fill="${shade(c, .55)}"/>
  <path d="M0 ${H} V718 C 6 752 34 766 100 767 L${W} 767 V${H} Z" fill="${shade(c, -.2)}"/>
  ${rect(0, H - 4, W, 4, d)}`,

  r19: (c, d) => `
  ${hair(137)}${rect(W / 2 - 70, 136, 140, 2.4, c)}
  ${rect(0, 769, W, 1.6, d)}
  ${band(774, c)}
  ${poly([[0, 774], [W * .36, 774], [W * .36 + 22, H], [0, H]], d)}`,

  r20: (c, d) => {
    let st = '';
    for (let i = 0; i < 6; i++) { const x = -40 + i * 22; st += poly([[x, 0], [x + 12, 0], [x + 82, 70], [x + 70, 70]], i % 2 ? GL : G, .7); }
    return `${st}
  ${hair(137)}
  ${band(770, d)}
  ${poly([[0, 770], [W * .42, 770], [W * .42 + 22, H], [0, H]], c)}
  ${rect(0, 765, W * .42 - 4, 2, c)}`;
  },
};

/** رسمة القالب كاملة الصفحة بلون الشركة واللون الثاني ('' للقالب الكلاسيكي) */
export function templateFrameSvg(id: string | null | undefined, color: string, secondary?: string | null): string {
  if (!id || isClassicTemplate(id)) return '';
  const c = normalizeTemplateColor(color);
  const d = normalizeTemplateColor(secondary, DEFAULT_SECONDARY);
  const footer = templateFooterBand(id, d);
  const clipId = `frame-${id}`;
  // Keep each design's edge accents outside the logo, metadata, stamp and contact rows.
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <defs><clipPath id="${clipId}">
      ${rect(0, 0, W, 30, '#fff')}${rect(0, 30, 14, 110, '#fff')}${rect(W - 14, 30, 14, 110, '#fff')}
      ${rect(0, 765, W, 7, '#fff')}${rect(0, 831, W, H - 831, '#fff')}
    </clipPath></defs>
    ${footer ? band(footer.top, footer.fill) : hair(771)}
    <g clip-path="url(#${clipId})">${DRAW[id](c, d)}</g>
    ${hair(140)}${rect(W - 100, 139, 72, 2, c)}
  </svg>`;
}
