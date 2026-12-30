# runnable-book

Read it online: https://gitmpr.github.io/runnable-book/

An [mdBook](https://rust-lang.github.io/mdBook/) in which code blocks in Python, Bash, SQL,
Lua, Go, Zig and Rust are editable and have a Run button. Everything except Rust runs in the
reader's browser, so GitHub Pages is all the hosting it needs.

## Usage

Needs Node 22, Go 1.27, Zig 0.17.1 and mdBook 0.5.4. If your Zig is another version, use
`pip install ziglang==0.17.1` and set `ZIG="python3 -m ziglang"`.

```sh
npm ci
npm run runtimes   # collects the runtimes in src/runtimes/vendor (not in git)
npm run serve      # http://localhost:3000
```

`mdbook build` followed by `npm test` runs every block in Chromium. On a new machine, first
run `npx playwright install chromium`. `mdbook test` compiles the Rust blocks.

## Writing blocks

````markdown
```python,run
print("editable, with a Run button")
```

```python,run,fails
print(1 / 0)
```
````

`fails` marks a block that should end with an error; the test checks that it does. Rust
blocks use `compile_fail` instead, which `mdbook test` understands too. For a new `fails`
block, add the expected message to `ERRORS` in `scripts/test-book.mjs`.

Nothing is downloaded or contacted until a reader presses Run, and the test checks that.
mdBook's own playground is switched off, because it contacts play.rust-lang.org on page load.

## Runtimes

| Language | Runtime | License |
|---|---|---|
| Python | Pyodide | MPL-2.0 |
| Bash | just-bash (a reimplementation, not GNU Bash) | Apache-2.0 |
| SQL | SQLite WebAssembly build | Apache-2.0 |
| Lua | Wasmoon (Lua 5.4) | MIT |
| Go | the Go compiler and linker, built for `js/wasm` | BSD-3-Clause |
| Zig | the Zig 0.17.1 compiler, built for `wasm32-wasi` | MIT |
| Rust | play.rust-lang.org | |

## Adding a language

1. Put its files in `src/runtimes/vendor` from `scripts/build-runtimes.mjs`.
2. Add a worker in `src/runtimes/` that calls `serve(load)` from `worker-api.mjs`. `lua.js`
   and `sql.mjs` are short examples.
3. Add the language to `LANGUAGES` in `theme/runner.js`.
4. Write a chapter, and add its name to `PAGES` in `scripts/test-book.mjs`.

Go blocks can only import the packages listed in `GO_PACKAGES` in
`scripts/build-runtimes.mjs`.

### Zig

`runtimes/zig/zig.wasm.gz` is the Zig compiler built for WebAssembly. It is in git because
the source is on Codeberg, which is not always available. For a new version, change it in
`scripts/build-zig-compiler.sh`, run that script, and update `ZIG_VERSION` in
`scripts/build-runtimes.mjs`, the workflow, this file and the chapter. The way of running
Zig in a browser follows [zigtools/playground](https://github.com/zigtools/playground).

## Theme

The color themes come from
[rust-borrow-checker-hello](https://github.com/gitmpr/rust-borrow-checker-hello).
`theme/index.hbs` is mdBook's template with extra theme entries; regenerate it with
`mdbook init --theme` after an mdBook upgrade.
