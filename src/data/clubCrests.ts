export interface CrestSpec {
  primary: string;
  secondary: string;
  accent: string;
  code: string;
  pattern: 'stripes' | 'halves' | 'diagonal' | 'chevron' | 'solid' | 'hoops';
  stars?: number;
  year?: string;
}

const CREST_SPECS: Record<string, CrestSpec> = {
  maccabi_ta: { primary: '#facc15', secondary: '#1d4ed8', accent: '#ffffff', code: 'MTA', pattern: 'stripes', stars: 5, year: '1906' },
  maccabi_haifa: { primary: '#16a34a', secondary: '#ffffff', accent: '#052e16', code: 'MHF', pattern: 'diagonal', stars: 3, year: '1913' },
  hapoel_bs: { primary: '#dc2626', secondary: '#ffffff', accent: '#7f1d1d', code: 'HBS', pattern: 'halves', stars: 1, year: '1949' },
  beitar_jm: { primary: '#facc15', secondary: '#111827', accent: '#f59e0b', code: 'BJ', pattern: 'stripes', stars: 2, year: '1936' },
  hapoel_ta: { primary: '#dc2626', secondary: '#7f1d1d', accent: '#ffffff', code: 'HTA', pattern: 'solid', stars: 2, year: '1923' },
  maccabi_netanya: { primary: '#eab308', secondary: '#111827', accent: '#fef08a', code: 'MNT', pattern: 'diagonal', stars: 1, year: '1934' },
  hapoel_haifa: { primary: '#b91c1c', secondary: '#111827', accent: '#ffffff', code: 'HHF', pattern: 'stripes', year: '1924' },
  bnei_sakhnin: { primary: '#dc2626', secondary: '#ffffff', accent: '#0f172a', code: 'BSK', pattern: 'chevron', year: '1991' },
  hapoel_jm: { primary: '#dc2626', secondary: '#111827', accent: '#f8fafc', code: 'HJM', pattern: 'hoops', year: '1926' },
  ms_ashdod: { primary: '#eab308', secondary: '#dc2626', accent: '#1e293b', code: 'MSA', pattern: 'halves', year: '1999' },
  ironi_tiberias: { primary: '#0284c7', secondary: '#f8fafc', accent: '#0369a1', code: 'ITB', pattern: 'stripes', year: '2007' },
  ironi_ks: { primary: '#2563eb', secondary: '#ffffff', accent: '#1e3a8a', code: 'IKS', pattern: 'diagonal', year: '2000' },
  hapoel_hadera: { primary: '#dc2626', secondary: '#f8fafc', accent: '#1e293b', code: 'HHD', pattern: 'chevron', year: '1936' },
  hapoel_raanana: { primary: '#dc2626', secondary: '#ffffff', accent: '#0f172a', code: 'HRA', pattern: 'stripes', year: '1972' },
  fc_barcelona: { primary: '#1d4ed8', secondary: '#b91c1c', accent: '#facc15', code: 'FCB', pattern: 'stripes', stars: 5, year: '1899' },
  arsenal_north: { primary: '#ef4444', secondary: '#ffffff', accent: '#d8ad4c', code: 'ARS', pattern: 'halves', stars: 2, year: '1886' },
  milano_calcio: { primary: '#991b1b', secondary: '#111827', accent: '#f8fafc', code: 'MIL', pattern: 'stripes', stars: 3, year: '1899' },
};

export function getClubCrestSvg(clubId: string, size = 38): string {
  const spec = CREST_SPECS[clubId] ?? {
    primary: '#10b981',
    secondary: '#0f172a',
    accent: '#d8ad4c',
    code: 'FC',
    pattern: 'solid' as const,
  };
  const clipId = `crest_clip_${clubId}_${size}`;
  let patternMarkup = `<rect x="0" y="0" width="64" height="72" fill="${spec.primary}"/>`;
  if (spec.pattern === 'stripes') {
    patternMarkup += `<rect x="12" y="0" width="10" height="72" fill="${spec.secondary}"/><rect x="30" y="0" width="10" height="72" fill="${spec.secondary}"/><rect x="48" y="0" width="10" height="72" fill="${spec.secondary}"/>`;
  } else if (spec.pattern === 'halves') {
    patternMarkup += `<rect x="32" y="0" width="32" height="72" fill="${spec.secondary}"/>`;
  } else if (spec.pattern === 'diagonal') {
    patternMarkup += `<polygon points="0,0 64,0 64,46 0,18" fill="${spec.secondary}" opacity="0.9"/>`;
  } else if (spec.pattern === 'chevron') {
    patternMarkup += `<polygon points="0,28 32,46 64,28 64,40 32,58 0,40" fill="${spec.secondary}"/>`;
  } else if (spec.pattern === 'hoops') {
    patternMarkup += `<rect x="0" y="16" width="64" height="10" fill="${spec.secondary}"/><rect x="0" y="38" width="64" height="10" fill="${spec.secondary}"/>`;
  }

  const starsCount = Math.min(5, spec.stars ?? 0);
  const stars = Array.from({ length: starsCount }, (_, i) => {
    const startX = 32 - ((starsCount - 1) * 9) / 2;
    return `<text x="${startX + i * 9}" y="13" font-size="8.5" text-anchor="middle" fill="#fde047">★</text>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${Math.round(size * 1.12)}" viewBox="0 0 64 72" style="vertical-align:middle;flex-shrink:0;">
    <defs><clipPath id="${clipId}"><path d="M6 12 Q32 4 58 12 L58 38 Q58 58 32 69 Q6 58 6 38 Z"/></clipPath></defs>
    <g clip-path="url(#${clipId})">${patternMarkup}<rect x="0" y="21" width="64" height="22" fill="rgba(8,14,22,0.82)"/></g>
    <path d="M6 12 Q32 4 58 12 L58 38 Q58 58 32 69 Q6 58 6 38 Z" fill="none" stroke="${spec.accent}" stroke-width="3.5"/>
    ${stars}
    <text x="32" y="37" font-family="Outfit, Arial, sans-serif" font-weight="900" font-size="14" text-anchor="middle" fill="#ffffff" letter-spacing="0.5">${spec.code}</text>
    ${spec.year ? `<text x="32" y="54" font-family="Arial, sans-serif" font-weight="700" font-size="8.5" text-anchor="middle" fill="#f8fafc" stroke="rgba(0,0,0,0.65)" stroke-width="2" paint-order="stroke">${spec.year}</text>` : ''}
  </svg>`;
}

export function getClubKitColors(clubId: string): { primary: string; secondary: string; accent: string } {
  const s = CREST_SPECS[clubId];
  return s ? { primary: s.primary, secondary: s.secondary, accent: s.accent } : { primary: '#10b981', secondary: '#ffffff', accent: '#d8ad4c' };
}
