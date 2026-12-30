# How the runtimes work

| Language | Runtime | Runs | First download |
|---|---|---|---|
| Python | [Pyodide](https://pyodide.org): CPython in WebAssembly | in your browser | about 6 MB |
| Bash | [just-bash](https://www.npmjs.com/package/just-bash): a Bash written in TypeScript | in your browser | about 0.5 MB |
| SQL | [SQLite](https://sqlite.org/wasm), official WebAssembly build | in your browser | about 0.6 MB |
| Lua | [Wasmoon](https://github.com/ceifa/wasmoon): the Lua 5.4 VM in WebAssembly | in your browser | about 0.2 MB |
| Go | the official Go compiler and linker in WebAssembly | in your browser | about 19 MB |
| Zig | the official Zig 0.15.2 compiler in WebAssembly, with a small patch | in your browser | about 4 MB |
| Rust | [Rust Playground](https://play.rust-lang.org) | on a server | nothing |

Except for Rust, everything comes from the same site as this page, and your code is not
sent anywhere.

A runtime is downloaded the first time you press **Run** for that language, and never before.

Each language gets its own [Web Worker](https://developer.mozilla.org/docs/Web/API/Web_Workers_API),
a background thread. An endless loop therefore cannot freeze the page, and **Stop** simply
throws the worker away:

```python,run
import time

for i in range(5):
    print("tick", i)
    time.sleep(0.2)
```

Every run starts clean: variables, files and tables from an earlier run are gone. Programs
cannot read keyboard input.

## Why not a Go interpreter?

The Go interpreter Yaegi is a much smaller download. But version 0.16.3 printed `true` for
the "nil that is not nil" example, and accepted the unused variable. In a book about how
languages behave, the right answer is worth the extra megabytes.
