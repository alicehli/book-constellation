"use client";

import { useState } from "react";
import type { SyncResult } from "@/hooks/useBooks";
import type { ConnectMode } from "@/lib/claudeEdges";

interface Props {
  onSync: (mode: ConnectMode) => Promise<SyncResult | null>;
  syncing: boolean;
  disabled: boolean;
  onSyncingChange: (syncing: boolean) => void;
}

const MODES: { mode: ConnectMode; label: string }[] = [
  { mode: "new", label: "New books only" },
  { mode: "all", label: "Rebuild all" },
];

export default function SyncControl({ onSync, syncing, disabled, onSyncingChange }: Props) {
  const [mode, setMode] = useState<ConnectMode>("new");
  const [result, setResult] = useState<SyncResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSync = async () => {
    if (!confirm("Replace the library in this browser with the live galaxy, updated from alicehli.com?")) return;
    setResult(null);
    setError(null);
    onSyncingChange(true);
    try {
      setResult(await onSync(mode));
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      setError(`Sync failed, and your library is unchanged. ${reason}`);
    } finally {
      onSyncingChange(false);
    }
  };

  return (
    <div className="mb-6 space-y-3">
      <fieldset disabled={disabled} className="flex items-center gap-4 text-xs text-white/50">
        <legend className="sr-only">Connections</legend>
        <span className="text-white/30">Connections:</span>
        {MODES.map(({ mode: m, label }) => (
          <label key={m} className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="radio"
              name="connections"
              checked={mode === m}
              onChange={() => setMode(m)}
              className="accent-violet-500"
            />
            {label}
          </label>
        ))}
      </fieldset>
      <button
        onClick={handleSync}
        disabled={disabled}
        className="w-full rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 disabled:cursor-not-allowed px-4 py-2.5 text-sm font-medium transition-colors"
      >
        {syncing ? "Syncing…" : "Sync from alicehli.com"}
      </button>

      {error && <p className="text-sm text-red-400">{error}</p>}

      {result && (
        <div className="space-y-1 text-sm text-white/60">
          <p>
            {result.added} added, {result.matched} matched, {result.removed.length} removed,{" "}
            {result.newConnections} new connections.
          </p>
          {result.cutOff !== undefined && (
            <p className="text-amber-300/80">
              Claude&apos;s answer was cut off: {result.cutOff} connections kept. Export and
              commit them, then sync with New books only to fill in the rest.
            </p>
          )}
          {result.removed.length > 0 && (
            <p className="text-xs text-white/40">Removed: {result.removed.join("; ")}</p>
          )}
          {result.failedLookups > 0 && (
            <p className="text-xs text-white/40">
              {result.failedLookups} Google Books lookups failed. Reload this page to retry them.
            </p>
          )}
          <p className="text-xs text-white/40">
            Next: open the graph, press Export JSON, and commit the file as public/alice-library.json.
          </p>
        </div>
      )}
    </div>
  );
}
