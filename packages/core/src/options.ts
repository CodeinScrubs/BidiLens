/** Plain JavaScript callers can pass anything; guessing would hide their mistake. */
export function requireText(value: unknown): asserts value is string {
  if (typeof value !== 'string') throw new TypeError('Expected text to be a string.');
}

/**
 * Validate and clamp a numeric option without allowing NaN or infinities to
 * poison direction comparisons. Finite values retain the historical
 * clamping behavior; non-finite values are caller errors.
 */
export function boundedNumberOption(
  name: string,
  value: number | undefined,
  defaultValue: number,
  minimum: number,
  maximum: number
): number {
  const resolved = value ?? defaultValue;
  if (!Number.isFinite(resolved)) {
    throw new RangeError(`${name} must be a finite number.`);
  }
  return Math.min(maximum, Math.max(minimum, resolved));
}
