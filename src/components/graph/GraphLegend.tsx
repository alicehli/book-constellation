"use client";

import { useState } from "react";
import { GENRES, RATING_TIERS } from "@/lib/buildGraph";
import { starPoints } from "@/lib/starShape";
import type { NodeShape } from "@/lib/types";

function MiniStar({ color }: { color: string }) {
  return (
    <svg width={14} height={14} className="flex-shrink-0">
      <polygon points={starPoints(7, 7, 7)} fill={color} />
    </svg>
  );
}

function MiniDiamond({ color }: { color: string }) {
  return (
    <svg width={14} height={14} className="flex-shrink-0">
      <polygon points="7,1 13,7 7,13 1,7" fill={color} />
    </svg>
  );
}

function MiniCircle({ color }: { color: string }) {
  return (
    <svg width={12} height={12} className="flex-shrink-0">
      <circle cx={6} cy={6} r={5} fill={color} />
    </svg>
  );
}

const GLYPHS: Record<NodeShape, React.ReactNode> = {
  star: <MiniStar color="#c084fc" />,
  diamond: <MiniDiamond color="#a78bfa" />,
  circle: <MiniCircle color="#94a3b8" />,
};

export default function GraphLegend() {
  const [open, setOpen] = useState(false);

  return (
    <div className="absolute bottom-[calc(1.25rem+env(safe-area-inset-bottom))] right-[calc(1.25rem+env(safe-area-inset-right))] z-20 flex flex-col items-end gap-2">
      {open && (
        <div className="rounded-xl bg-[#0d0d22]/95 backdrop-blur border border-white/8 p-5 shadow-2xl w-64 space-y-5">
          {/* Shapes */}
          <div>
            <p className="text-xs text-white/25 uppercase tracking-wider mb-3">Shape = rating</p>
            <div className="space-y-2.5">
              {RATING_TIERS.map(({ shape, label }) => (
                <div key={shape} className="flex items-center gap-3">
                  {GLYPHS[shape]}
                  <span className="text-sm text-white/55">{label}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Colors */}
          <div>
            <p className="text-xs text-white/25 uppercase tracking-wider mb-3">Color = genre</p>
            <div className="space-y-1.5">
              {GENRES.map(({ label, color }) => (
                <div key={label} className="flex items-center gap-2.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                    style={{ background: color }}
                  />
                  <span className="text-xs text-white/45">{label}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Glow note */}
          <p className="text-xs text-white/25 leading-relaxed border-t border-white/8 pt-4">
            Soft glow = book has a personal review.<br />
            Lines trace shared themes.<br />
            Click on stars further in the galaxy to see books to read!
          </p>
        </div>
      )}

      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
          open
            ? "bg-violet-900/40 border-violet-500/40 text-violet-300"
            : "bg-white/[0.04] border-white/8 text-white/40 hover:text-white/70 hover:border-white/20"
        }`}
      >
        Key
      </button>
    </div>
  );
}

export const POSTER_KEY_HEIGHT = 210;

/** The key as a strip along the bottom, for the poster view */
export function PosterKey() {
  return (
    <div className="absolute bottom-0 inset-x-0 z-20 px-12 pt-3 text-white/75" style={{ height: POSTER_KEY_HEIGHT }}>
      <div className="flex justify-center gap-8 text-sm mb-4">
        {RATING_TIERS.map(({ shape, label }) => (
          <span key={shape} className="flex items-center gap-2">{GLYPHS[shape]}{label}</span>
        ))}
        <span>soft glow = I wrote a review</span>
      </div>
      <div className="grid grid-cols-5 gap-x-4 gap-y-1.5">
        {GENRES.map(({ label, color }) => (
          <span key={label} className="flex items-center gap-2 text-[13px] whitespace-nowrap">
            <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: color }} />
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}
