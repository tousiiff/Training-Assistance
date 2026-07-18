export function compactStateSnapshot(
  state: Record<string, unknown> | undefined,
  maxEntries = 8,
  maxStringLength = 240,
): Record<string, unknown> {
  if (!state || typeof state !== "object" || Array.isArray(state)) {
    return {};
  }

  const compactEntries = Object.entries(state).slice(0, maxEntries);
  return compactEntries.reduce<Record<string, unknown>>((accumulator, [key, value]) => {
    accumulator[key] = compactValue(value, 0, maxStringLength);
    return accumulator;
  }, {});
}

export function compactEventPayload(value: unknown, maxDepth = 2) {
  return compactValue(value, 0, 240, maxDepth);
}

function compactValue(
  value: unknown,
  depth: number,
  maxStringLength: number,
  maxDepth = 2,
): unknown {
  if (value === null || value === undefined) return value;

  if (typeof value === "string") {
    return value.length > maxStringLength
      ? `${value.slice(0, maxStringLength)}…`
      : value;
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }

  if (typeof value === "bigint") {
    return value.toString();
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    const items = value.slice(0, 6).map((item) => compactValue(item, depth + 1, maxStringLength, maxDepth));
    return items.length < value.length ? [...items, "…"] : items;
  }

  if (depth >= maxDepth) {
    return "[truncated]";
  }

  if (typeof value === "object") {
    const compactObject: Record<string, unknown> = {};
    const entries = Object.entries(value as Record<string, unknown>).slice(0, 10);
    for (const [key, entryValue] of entries) {
      compactObject[key] = compactValue(entryValue, depth + 1, maxStringLength, maxDepth);
    }
    return compactObject;
  }

  return String(value);
}
