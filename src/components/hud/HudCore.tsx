import type { WidgetPhase } from '../JarvisWidget';

/** A ring of short radial lines. Rounded, so server and browser print the same numbers. */
function ticks(count: number, from: number, to: number): string {
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2;
    const point = (radius: number) => `${(Math.cos(angle) * radius).toFixed(1)} ${(Math.sin(angle) * radius).toFixed(1)}`;
    return `M${point(from)}L${point(to)}`;
  }).join('');
}

const LAYERS = [
  <g key="outer">
    <circle r="96" className="faint" />
    <path d={ticks(120, 90, 95)} />
    <circle r="86" strokeDasharray="90 14 6 25" />
  </g>,
  <g key="gear">
    <circle r="74" strokeWidth="5" strokeDasharray="3 4.75" className="faint" />
    <circle r="66" strokeDasharray="150 30 20 7" strokeWidth="1.6" />
    <path d={ticks(8, 58, 74)} />
  </g>,
  <g key="inner">
    <circle r="52" strokeWidth="3" strokeDasharray="60 21" />
    <circle r="45" className="faint" />
    <path d={ticks(48, 39, 43)} />
  </g>,
  <g key="reactor" className="amber">
    <circle r="33" strokeWidth="6" strokeDasharray="5 3.64" />
    <path d={ticks(12, 14, 28)} />
    <circle r="26" />
  </g>,
  <g key="heart">
    <circle r="13" className="heart" />
    <circle r="8" className="faint" />
  </g>,
];

/** The reactor. While Jarvis works, its rings pull apart in 3D. */
export default function HudCore({ phase, className = '' }: { phase: WidgetPhase; className?: string }) {
  return (
    <div aria-hidden="true" className={`hud-core ${phase} ${className}`}>
      <div className="hud-core-3d">
        {LAYERS.map((layer) => (
          <div key={layer.key} className="hud-layer">
            <svg viewBox="-100 -100 200 200" fill="none" stroke="currentColor">
              {layer}
            </svg>
          </div>
        ))}
      </div>
    </div>
  );
}
