/** Canonical curated recognition data; native copies are generated from this map. */
export const COMMAND_SUBCOMMANDS = {
    npm: 'install i ci run test start build exec publish init update uninstall audit pack login',
    pnpm: 'install i add remove run test start build exec dlx publish init update audit',
    yarn: 'install add remove run test start build exec dlx publish init upgrade',
    npx: '', git: 'status diff add commit push pull fetch clone checkout switch branch log show merge rebase tag init remote reset restore',
    pip: 'install uninstall list freeze show check download wheel', python: '', node: '',
    cargo: 'build check run test clippy fmt install update publish new init clean doc',
    go: 'build run test mod get install fmt vet version env clean generate tool',
    docker: 'run build compose pull push images image ps exec stop start rm rmi logs inspect',
    kubectl: 'get describe apply delete create edit logs exec config rollout scale version'
};
/**
 * English function words that end an unquoted command. Without this boundary,
 * `Run git status to see what changed` is excluded as one long command and its
 * English no longer counts as LTR evidence. Words that double as common
 * arguments (`all`, `no`, `i`, `start`) are deliberately absent.
 */
export const COMMAND_PROSE_WORDS = 'a an the to of and or but is are was were be been it its this that these those '
  + 'you your we our they their he she his her before after when while with without from for in into on at by as so '
  + 'then than if because which who what how why where can could should will would must may might does did has have had not';
const PROSE = COMMAND_PROSE_WORDS.split(' ');
/** Lowercase and capitalized spellings; a capital starts the next sentence. */
export const COMMAND_PROSE_PATTERN = ['I', ...PROSE, ...PROSE.map((word) => word[0]!.toUpperCase() + word.slice(1))].join('|');
const COMMAND_PROSE = new RegExp(`^(?:${COMMAND_PROSE_PATTERN})[.:]*$`, 'u');
const SUBCOMMANDS: Readonly<Record<string, ReadonlySet<string>>> = Object.fromEntries(
  Object.entries(COMMAND_SUBCOMMANDS).map(([executable, words]) => [executable, new Set(words.split(' ').filter(Boolean))])
);

/** Reports whether an argument is prose that ended the command before it. */
export function isCommandProse(argument: string): boolean {
  return COMMAND_PROSE.test(argument);
}

/** A bare executable plus arbitrary English words is not command evidence. */
export function isCommandArgument(executable: string, argument: string): boolean {
  if (!Object.hasOwn(SUBCOMMANDS, executable)) return false;
  return SUBCOMMANDS[executable]!.has(argument)
    || /^--?[A-Za-z0-9_-]+$/u.test(argument)
    || /[./\\@:=]/u.test(argument)
    || /^(['"]).*\1$/u.test(argument);
}
