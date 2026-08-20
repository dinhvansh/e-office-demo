const CHECKED_STRING_VALUES = new Set(['1', 'true', 'yes', 'on', 'checked']);

/** Normalize checkbox values written by both legacy and current signing clients. */
export function isCheckedFieldValue(value: unknown): boolean {
  if (value === true || value === 1) return true;
  if (typeof value !== 'string') return false;

  return CHECKED_STRING_VALUES.has(value.trim().toLowerCase());
}
