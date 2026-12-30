// Collects every language runtime in src/runtimes/vendor, which mdBook copies into
// the site. Needs Node, Go and Zig. Run it once after cloning and after a version bump.
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";

const VENDOR = "src/runtimes/vendor";

const ZIG_VERSION = "0.17.1";

// Standard library packages that Go blocks may import. Each one adds to the download.
const GO_PACKAGES = [
    "bufio", "bytes", "cmp", "context", "errors", "fmt", "io", "iter", "maps", "math", "math/rand",
    "os", "slices", "sort", "strconv", "strings", "sync", "sync/atomic", "time", "unicode", "unicode/utf8",
];

function copy(from, to, files) {
    mkdirSync(join(VENDOR, to), { recursive: true });
    for (const file of files) cpSync(join("node_modules", from, file), join(VENDOR, to, file));
}

function writeGzip(path, data) {
    const packed = gzipSync(data, { level: 9 });
    writeFileSync(join(VENDOR, path), packed);
    console.log(`  ${path}: ${(packed.length / 1e6).toFixed(1)} MB`);
}

// Packs files in one archive: a JSON index line, then all contents back to back.
function writeArchive(path, files) {
    const index = files.map(([name, data]) => [name, data.length]);
    writeGzip(path, Buffer.concat([Buffer.from(JSON.stringify(index) + "\n"), ...files.map(([, data]) => data)]));
}

async function buildBash() {
    await build({
        entryPoints: ["node_modules/just-bash/dist/bundle/browser.js"],
        outfile: join(VENDOR, "bash/just-bash.mjs"),
        bundle: true,
        minify: true,
        format: "esm",
        platform: "browser",
        logLevel: "warning",
        plugins: [{
            // Only gzip and friends use zlib; they are the one thing left out in the browser.
            name: "no-zlib",
            setup(b) {
                b.onResolve({ filter: /^node:zlib$/ }, () => ({ path: "zlib", namespace: "stub" }));
                b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "module.exports = {}", loader: "js" }));
            },
        }],
    });
}

// The real Go toolchain, compiled to WebAssembly by itself.
function buildGo() {
    const env = { ...process.env, GOOS: "js", GOARCH: "wasm" };
    const go = (...args) => execFileSync("go", args, { env, encoding: "utf8", maxBuffer: 1 << 26 });
    const tmp = mkdtempSync(join(tmpdir(), "go-runtime-"));
    mkdirSync(join(VENDOR, "go"), { recursive: true });

    for (const tool of ["compile", "link"]) {
        const out = join(tmp, tool);
        go("build", "-trimpath", "-ldflags=-s -w", "-o", out, `cmd/${tool}`);
        writeGzip(`go/${tool}.wasm.gz`, readFileSync(out));
    }

    const list = go("list", "-export", "-deps", "-trimpath", "-f",
        "{{if .Export}}{{.ImportPath}} {{.Export}}{{end}}", ...GO_PACKAGES);
    writeArchive("go/packages.bin.gz", list.trim().split("\n").map((line) => {
        const [name, file] = line.split(" ");
        return [name, readFileSync(file)];
    }));

    cpSync(join(go("env", "GOROOT").trim(), "lib/wasm/wasm_exec.js"), join(VENDOR, "go/wasm_exec.js"));
    rmSync(tmp, { recursive: true });
}

// The compiler itself is in git; scripts/build-zig-compiler.sh makes it. Its standard library
// comes from the installed Zig. Set ZIG to choose one, e.g. ZIG="python3 -m ziglang".
async function buildZig() {
    const [command, ...prefix] = (process.env.ZIG ?? "zig").split(" ");
    const zig = (...args) => execFileSync(command, [...prefix, ...args], { encoding: "utf8" });
    const version = zig("version").trim();
    if (version !== ZIG_VERSION) throw new Error(`Need Zig ${ZIG_VERSION}, found ${version}`);
    const library = zig("env").match(/\.lib_dir = "(.*)"/)[1];

    mkdirSync(join(VENDOR, "zig"), { recursive: true });
    cpSync("runtimes/zig/zig.wasm.gz", join(VENDOR, "zig/zig.wasm.gz"));

    // Linked into every program; compiling it on each run would be slow.
    const tmp = mkdtempSync(join(tmpdir(), "zig-runtime-"));
    const compilerRt = join(tmp, "compiler_rt.o");
    zig("build-obj", join(library, "compiler_rt.zig"), "-target", "wasm32-wasi", "-O", "small", `-femit-bin=${compilerRt}`);
    writeGzip("zig/compiler_rt.o.gz", readFileSync(compilerRt));
    rmSync(tmp, { recursive: true });

    const std = join(library, "std");
    writeArchive("zig/std.bin.gz", readdirSync(std, { recursive: true })
        .filter((name) => name.endsWith(".zig"))
        .sort()
        .map((name) => [name, readFileSync(join(std, name))]));
    await build({
        entryPoints: ["node_modules/@bjorn3/browser_wasi_shim/dist/index.js"],
        outfile: join(VENDOR, "zig/wasi-shim.mjs"),
        bundle: true,
        minify: true,
        format: "esm",
        logLevel: "warning",
    });
}

rmSync(VENDOR, { recursive: true, force: true });
copy("pyodide", "python", ["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"]);
copy("wasmoon/dist", "lua", ["index.js", "glue.wasm"]);
cpSync("node_modules/@sqlite.org/sqlite-wasm/dist", join(VENDOR, "sql"), {
    recursive: true,
    filter: (src) => statSync(src).isDirectory() || /(?<!node)\.mjs$|sqlite3\.wasm$/.test(src),
});
await buildBash();
buildGo();
await buildZig();
console.log(`Runtimes ready in ${VENDOR}`);
