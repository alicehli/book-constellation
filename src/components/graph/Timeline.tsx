import type { TimelineFrame } from "@/hooks/useTimeline";

interface Props {
  frame: TimelineFrame | null;
  onPlay: () => void;
  onStop: () => void;
  className: string;
}

/** Plays the galaxy growing in the order the books were read, with the year above the button */
export default function Timeline({ frame, onPlay, onStop, className }: Props) {
  return (
    <div className="relative">
      {frame && (
        <p className="absolute bottom-full left-1/2 -translate-x-1/2 mb-3 text-3xl font-semibold tabular-nums text-white/80 pointer-events-none">
          {frame.label}
        </p>
      )}
      {/* U+FE0E keeps phones from drawing the symbols as emoji */}
      <button
        onClick={frame ? onStop : onPlay}
        aria-label={frame ? "Stop the timeline" : "Play the timeline"}
        className={className}
      >
        {frame ? "■\uFE0E Stop" : "▶\uFE0E Play"}
      </button>
    </div>
  );
}
