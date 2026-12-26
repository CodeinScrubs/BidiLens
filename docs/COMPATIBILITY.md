# Compatibility

The versions below run in CI for the current source. A wider peer range means
that npm accepts the version, not that every version in it was tested.
[API.md](API.md) lists every public export.

## npm packages

| Dependency | Accepted range | Tested |
|---|---|---|
| Node.js | `>=22.12.0` | 22.12.0 and 24.15.0 on Linux; 24.15.0 on Windows and macOS |
| React | `>=18 <20` | 18 and 19, including server rendering |
| Vue | `>=3.5 <4` | One 3.5 release, including server rendering |
| Svelte | `>=4 <6` | One 5.x release |
| Markdown-It | `^13.0.2 \|\| ^14.0.0 \|\| ^15.0.0` | 13.0.2, 14.3.1, 15.0.1 and the 15.x version pinned in `pnpm-lock.yaml` |
| `@playwright/test` | `>=1.50.0 <2` | The version pinned in `pnpm-lock.yaml` |
| Browsers | Not enforced | Chromium, Firefox and WebKit from the pinned Playwright, on Windows |

- **Checked by hand, not in CI.** On 2026-12-25 the packed Vue adapter worked with
  Vue 3.5.0, and the packed Svelte adapter with Svelte 4.0.0, 4.2.20 and 5.0.0,
  including server rendering.
- **Module format.** Packages are ES modules with no CommonJS build. From
  CommonJS, use `await import('@bidilens/core')`.
- **Bundling.** Packages are marked free of side effects, except
  `@bidilens/web-component/auto` and `/standalone`, which register the element.
- **Web workers.** `@bidilens/core` needs no DOM. A test runs it in a module
  worker in all three browsers.
- **Not tested.** Deno, Bun, and older browsers.

## Text input

- Any string is valid, including an empty one or one with broken UTF-16. The text
  is never changed.
- A function that takes text throws an error for `null`, `undefined` or another
  type. A stream ignores an empty or missing chunk.
- HTML cannot carry U+0000. A parser drops it from the output of the HTML, React
  server and Vue server renderers.
- Text without letters is `neutral` in batch functions and `ltr` in a stream,
  because their default `fallback` differs. Set `fallback` to make them equal.

## Native source

| Platform | Minimum | Tested |
|---|---|---|
| Android core and Views | API 21 | API 35 emulator, and JVM unit tests |
| Android Compose | API 23 | API 35 emulator, and JVM unit tests |
| Swift package | iOS 15, macOS 12 | The macOS runner and one iPhone simulator |
| .NET and WPF | .NET 8 | .NET 8 on Windows |
| Rust | 1.85 | 1.85 on Linux, Windows and macOS |

Only the Android libraries are published to a registry. The rest is source.

## Changes between releases

Packages are below 1.0. A minor release can change a default direction, an
isolation range, or a type. A patch release fixes behavior without removing an
export. Each package's `CHANGELOG.md` lists the changes.

A deprecated export keeps working and is marked in [API.md](API.md).
