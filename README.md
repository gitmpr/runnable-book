# runnable-book

Read it online: https://gitmpr.github.io/runnable-book/

An [mdBook](https://rust-lang.github.io/mdBook/) in which code blocks in Python, Bash, SQL,
Lua, Go and Rust are editable and have a Run button. Everything except Rust runs in the
reader's browser, so GitHub Pages is all the hosting it needs.

## Usage

Needs Node 22, Go 1.27 and mdBook 0.5.4.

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
blocks use mdBook's own `rust,editable`.

## Runtimes

| Language | Runtime | License |
|---|---|---|
| Python | Pyodide | MPL-2.0 |
| Bash | just-bash (a reimplementation, not GNU Bash) | Apache-2.0 |
| SQL | SQLite WebAssembly build | Apache-2.0 |
| Lua | Wasmoon (Lua 5.4) | MIT |
| Go | the Go compiler and linker, built for `js/wasm` | BSD-3-Clause |
| Rust | play.rust-lang.org, through mdBook | |

## Adding a language

1. Put its files in `src/runtimes/vendor` from `scripts/build-runtimes.mjs`.
2. Add a worker in `src/runtimes/` that calls `serve(load)` from `worker-api.mjs`. `lua.js`
   and `sql.mjs` are short examples.
3. Add the language to `LANGUAGES` in `theme/runner.js`.
4. Write a chapter, and add its name to `PAGES` in `scripts/test-book.mjs`.

Go blocks can only import the packages listed in `GO_PACKAGES` in
`scripts/build-runtimes.mjs`.

## Theme

The color themes come from
[rust-borrow-checker-hello](https://github.com/gitmpr/rust-borrow-checker-hello).
`theme/index.hbs` is mdBook's template with extra theme entries; regenerate it with
`mdbook init --theme` after an mdBook upgrade.
