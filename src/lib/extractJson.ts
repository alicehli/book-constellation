export function extractJson(text: string): Record<string, unknown> {
  const tryParse = (s: string): Record<string, unknown> | null => {
    try {
      const p = JSON.parse(s);
      if (p && typeof p === "object" && !Array.isArray(p)) return p;
    } catch {}
    return null;
  };

  const clean = text.trim();
  const direct = tryParse(clean);
  if (direct) return direct;

  const fenced = clean.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) { const r = tryParse(fenced[1].trim()); if (r) return r; }

  const obj = clean.match(/\{[\s\S]*\}/);
  if (obj) { const r = tryParse(obj[0]); if (r) return r; }

  return {};
}

/** The complete `{...}` items of the first list in a cut-off answer; the half-written last one is left out. */
export function extractCompleteObjects(text: string): unknown[] {
  const objects: unknown[] = [];
  let depth = 0;
  let start = 0;
  let inString = false;

  for (let i = text.indexOf("[") + 1; i > 0 && i < text.length; i++) {
    const char = text[i];
    if (inString) {
      if (char === "\\") i++;
      else if (char === '"') inString = false;
    } else if (char === '"') {
      inString = true;
    } else if (char === "{") {
      if (depth++ === 0) start = i;
    } else if (char === "}" && --depth === 0) {
      try { objects.push(JSON.parse(text.slice(start, i + 1))); } catch { /* skip a malformed item */ }
    }
  }
  return objects;
}
