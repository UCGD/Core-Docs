import React from 'react';
import styles from './Karyotype.module.css';

// Human karyotype (GRCh38): chromosome length and approximate centromere position, in Mb.
// The G-band pattern is decorative, generated from a fixed seed so every render matches.
const CHR = [
  ['1', 248, 123], ['2', 242, 93], ['3', 198, 91], ['4', 190, 50], ['5', 181, 48], ['6', 171, 59],
  ['7', 159, 60], ['8', 145, 45], ['9', 138, 43], ['10', 134, 40], ['11', 135, 53], ['12', 133, 35],
  ['13', 114, 17], ['14', 107, 17], ['15', 102, 19], ['16', 90, 36], ['17', 83, 25], ['18', 80, 18],
  ['19', 59, 26], ['20', 64, 28], ['21', 47, 12], ['22', 51, 15], ['X', 156, 60], ['Y', 57, 10],
];
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export default function Karyotype() {
  const r = rng(23);
  const scale = 0.9, w = 13, gap = 36, base = 250; // px per Mb, chromatid width, spacing, baseline y
  const W = CHR.length * gap + 20;
  return (
    <div className={styles.wrap} aria-hidden="true">
      <svg className={styles.svg} viewBox={`0 0 ${W} 280`} preserveAspectRatio="xMidYMax meet">
        <defs>
          {CHR.map(([n, len, cen], i) => {
            const h = len * scale, x = 16 + i * gap, top = base - h, cy = top + cen * scale;
            const pinch = 3.2;
            const d = `M${x},${top + w / 2} a${w / 2},${w / 2} 0 0 1 ${w},0 V${cy - 4} q0,4 -${pinch},4 q${pinch},0 ${pinch},4 V${base - w / 2} a${w / 2},${w / 2} 0 0 1 -${w},0 V${cy + 4} q0,-4 ${pinch},-4 q-${pinch},0 -${pinch},-4 Z`;
            return <clipPath id={`kc${n}`} key={n}><path d={d} /></clipPath>;
          })}
        </defs>
        {CHR.map(([n, len, cen], i) => {
          const h = len * scale, x = 16 + i * gap, top = base - h;
          const bands = [];
          let y = top + 4;
          while (y < base - 4) {
            const bh = 2 + r() * 7;
            if (r() > 0.52) bands.push(<rect key={y} x={x} y={y} width={w} height={bh} className={r() > 0.7 ? styles.bandDark : styles.band} />);
            y += bh + 1 + r() * 5;
          }
          return (
            <g key={n}>
              <g clipPath={`url(#kc${n})`}>
                <rect x={x} y={top} width={w} height={h} className={styles.body} />
                {bands}
                <rect x={x} y={top + cen * scale - 3} width={w} height={6} className={styles.centromere} />
              </g>
              <text x={x + w / 2} y={base + 18} className={styles.label}>{n}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
