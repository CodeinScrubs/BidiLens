import type { DetectionOptions, Direction, StrongCharacterCounts } from './types.js';

/** The `majority` policy, for a caller that already holds the letter counts. */
export function directionFromLetters(
  counts: StrongCharacterCounts & { firstStrong: Direction },
  options: Pick<Required<DetectionOptions>, 'fallback' | 'majorityThreshold' | 'minimumStrongCharacters'>
): Direction {
  if (counts.total < options.minimumStrongCharacters) return options.fallback;
  if (counts.rtl > counts.ltr && counts.rtl / counts.total >= options.majorityThreshold) return 'rtl';
  if (counts.ltr > counts.rtl && counts.ltr / counts.total >= options.majorityThreshold) return 'ltr';
  return counts.firstStrong === 'neutral' ? options.fallback : counts.firstStrong;
}
