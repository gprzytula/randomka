export type Mood = 'idle' | 'rolling' | 'happy' | 'sleepy' | 'confused';

const INK = '#3A1218';
const stroke = { fill: 'none', stroke: INK, 'stroke-width': 4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } as const;

function Face({ mood }: { mood: Mood }) {
  switch (mood) {
    case 'rolling':
      return (
        <>
          <g class="m-eyes"><path d="M42 49l10 7-10 7" {...stroke} /><path d="M78 49l-10 7 10 7" {...stroke} /></g>
          <ellipse cx="60" cy="71" rx="5" ry="6" fill={INK} />
        </>
      );
    case 'happy':
      return (
        <>
          <g class="m-eyes"><path d="M41 60q6-11 12 0" {...stroke} /><path d="M67 60q6-11 12 0" {...stroke} /></g>
          <path d="M49 65q11 3 22 0 -1 14-11 14t-11-14z" fill={INK} stroke={INK} stroke-width="3" stroke-linejoin="round" />
          <ellipse cx="60" cy="74.5" rx="5.5" ry="3.4" fill="#FF8FA3" />
        </>
      );
    case 'sleepy':
      return (
        <>
          <g class="m-eyes"><path d="M41 55q6 7 12 0" {...stroke} /><path d="M67 55q6 7 12 0" {...stroke} /></g>
          <circle cx="60" cy="71" r="3.4" fill={INK} />
        </>
      );
    case 'confused':
      return (
        <>
          <g class="m-eyes"><circle cx="47" cy="55" r="6.5" fill={INK} /><circle cx="73" cy="57" r="3.8" fill={INK} /><circle cx="48.8" cy="53" r="1.8" fill="#fff" /></g>
          <path d="M48 70q5.5-6 11 0t11 0" {...stroke} />
        </>
      );
    default:
      return (
        <>
          <g class="m-eyes">
            <circle cx="47" cy="56" r="5" fill={INK} /><circle cx="73" cy="56" r="5" fill={INK} />
            <circle cx="48.8" cy="54.2" r="1.6" fill="#fff" /><circle cx="74.8" cy="54.2" r="1.6" fill="#fff" />
          </g>
          <path d="M54 68q6 6 12 0" {...stroke} />
        </>
      );
  }
}

/** A red die with a face. Pure SVG; animations live in styles.css and honour prefers-reduced-motion. */
export function Mascot({ mood = 'idle', size = 120, shadow = true }: { mood?: Mood; size?: number; shadow?: boolean }) {
  return (
    <svg class={'mascot m-' + mood} width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
      {shadow && <ellipse cx="60" cy="112" rx="34" ry="5" fill="#000" opacity=".1" />}
      <g class="m-die">
        <rect x="14" y="20" width="92" height="88" rx="28" fill="#B51B30" />
        <rect x="14" y="14" width="92" height="88" rx="28" fill="#E8435A" />
        <path d="M21 46V42a21 21 0 0 1 21-21H56" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="4" stroke-linecap="round" />
        <g fill="#FFF4EC"><circle cx="34" cy="32" r="5" /><circle cx="86" cy="32" r="5" /><circle cx="34" cy="86" r="5" /><circle cx="86" cy="86" r="5" /></g>
        <ellipse cx="36" cy="66" rx="8" ry="5" fill="#FF9FAE" /><ellipse cx="84" cy="66" rx="8" ry="5" fill="#FF9FAE" />
        <Face mood={mood} />
      </g>
      {mood === 'sleepy' && (
        <>
          <text class="m-z" x="100" y="30" font-size="16">z</text>
          <text class="m-z z2" x="108" y="16" font-size="12">z</text>
        </>
      )}
      {mood === 'confused' && <text class="m-q" x="96" y="26" font-size="26">?</text>}
    </svg>
  );
}
