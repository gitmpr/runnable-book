// Collects every language runtime in src/runtimes/vendor, which mdBook copies into
// the site. Needs Node and Go. Run it once after cloning and after a version bump.
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";

const VENDOR = "src/runtimes/vendor";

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

    // Bundle the compiled packages: a JSON index line, then all archives back to back.
    const list = go("list", "-export", "-deps", "-trimpath", "-f",
        "{{if .Export}}{{.ImportPath}} {{.Export}}{{end}}", ...GO_PACKAGES);
    const index = [];
    const parts = [];
    for (const line of list.trim().split("\n")) {
        const [name, file] = line.split(" ");
        parts.push(readFileSync(file));
        index.push([name, parts.at(-1).length]);
    }
    writeGzip("go/packages.bin.gz", Buffer.concat([Buffer.from(JSON.stringify(index) + "\n"), ...parts]));

    cpSync(join(go("env", "GOROOT").trim(), "lib/wasm/wasm_exec.js"), join(VENDOR, "go/wasm_exec.js"));
    rmSync(tmp, { recursive: true });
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
console.log(`Runtimes ready in ${VENDOR}`);
