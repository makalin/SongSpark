/**
 * Live source-code mutation utilities (Walzer-inspired):
 * - Rewrite a `.method(value)` argument right inside the editor text
 * - Upsert or update `.gain()`, `.min()`, `.during()`, or full FX chains on a track
 * - Toggle a step on a track directly from the timeline
 */

/**
 * Replace a slice `[start, end)` in `source` with `replacement`.
 */
export function spliceSource(source, start, end, replacement) {
  return source.slice(0, start) + replacement + source.slice(end);
}

/**
 * Format a numeric value cleanly for code output.
 */
export function formatCodeNum(val, decimals = 2) {
  if (!Number.isFinite(val)) return '0';
  if (Math.abs(val) >= 100) return String(Math.round(val));
  const fixed = Number(val.toFixed(decimals));
  return String(fixed);
}

/**
 * Update or append a `.method(formattedArgs)` call on a specific track in `source`.
 */
export function upsertTrackMethod(source, track, methodName, formattedArgs) {
  const lines = source.split('\n');
  const startLine = Math.max(0, track.startLine);
  const endLine = Math.min(lines.length - 1, track.endLine);

  // Look for existing `.methodName(...)` in track's lines
  const re = new RegExp(`\\.${methodName}\\([^)]*\\)`, 'i');
  for (let i = startLine; i <= endLine; i++) {
    const line = lines[i];
    if (re.test(line)) {
      lines[i] = line.replace(re, `.${methodName}(${formattedArgs})`);
      return lines.join('\n');
    }
  }

  // Otherwise append to track's endLine (before any inline comment)
  const target = lines[endLine];
  const commentPos = target.indexOf('//');
  const suffix = `.${methodName}(${formattedArgs})`;
  if (commentPos >= 0) {
    lines[endLine] = `${target.slice(0, commentPos).trimEnd()}${suffix} ${target.slice(commentPos)}`;
  } else {
    lines[endLine] = `${target.trimEnd()}${suffix}`;
  }
  return lines.join('\n');
}

/**
 * Update global `@bpm N` directive if present, or leave source untouched.
 */
export function updateBpmDirective(source, newBpm) {
  const re = /^(@bpm\s+)\d+/im;
  if (re.test(source)) {
    return source.replace(re, `$1${Math.round(newBpm)}`);
  }
  return source;
}
