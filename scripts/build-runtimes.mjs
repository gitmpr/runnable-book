// Collects every language runtime in src/runtimes/vendor, which mdBook copies into
// the site. Needs Node, Go, Zig and Git. Run it once after cloning and after a version bump.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";

const VENDOR = "src/runtimes/vendor";

const ZIG_VERSION = "0.17.1";
const ZIG_COMMIT = "be248cc1fdc3cc654f9ec8ba68514bcb93b204fe";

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

// Codeberg sometimes answers with an error when it is busy, so try a few times.
async function cloneZig(run, target) {
    for (let attempt = 1; ; attempt++) {
        try {
            run("git", ["-c", "advice.detachedHead=false", "clone", "-q", "--depth", "1", "--branch", ZIG_VERSION, "https://codeberg.org/ziglang/zig", target]);
            return;
        } catch (error) {
            if (attempt === 6) throw error;
            await new Promise((done) => setTimeout(done, attempt * 20000));
        }
    }
}

// The Zig compiler, compiled to WebAssembly by itself. This takes a few minutes, so the
// result is kept in .cache/. Set ZIG to choose a compiler, e.g. ZIG="python3 -m ziglang".
async function buildZig() {
    const cache = resolve(`.cache/zig-${ZIG_VERSION}`);
    if (!existsSync(cache)) {
        const [zig, ...zigArgs] = (process.env.ZIG ?? "zig").split(" ");
        const run = (command, args, cwd) => execFileSync(command, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
        const version = run(zig, [...zigArgs, "version"]).trim();
        if (version !== ZIG_VERSION) throw new Error(`Need Zig ${ZIG_VERSION}, found ${version}`);

        console.log("  building the Zig compiler; this takes a few minutes");
        const source = mkdtempSync(join(tmpdir(), "zig-source-"));
        await cloneZig(run, source);
        const commit = run("git", ["rev-parse", "HEAD"], source).trim();
        if (commit !== ZIG_COMMIT) throw new Error(`Zig ${ZIG_VERSION} is at an unexpected commit: ${commit}`);

        const out = join(source, "out");
        mkdirSync(out);
        run(zig, [...zigArgs, "build", "-Dtarget=wasm32-wasi", "-Doptimize=small", "-Dno-lib", "-Ddev=wasm",
            `-Dversion-string=${ZIG_VERSION}`, "--prefix", out], source);
        // Linked into every program; compiling it on each run would be slow.
        run(zig, [...zigArgs, "build-obj", "lib/compiler_rt.zig", "-target", "wasm32-wasi", "-O", "small",
            `-femit-bin=${join(out, "compiler_rt.o")}`], source);
        cpSync(join(source, "lib/std"), join(out, "std"), { recursive: true });
        rmSync(`${cache}.tmp`, { recursive: true, force: true });
        cpSync(out, `${cache}.tmp`, { recursive: true });
        renameSync(`${cache}.tmp`, cache);
        rmSync(source, { recursive: true, force: true });
    }

    mkdirSync(join(VENDOR, "zig"), { recursive: true });
    writeGzip("zig/zig.wasm.gz", readFileSync(join(cache, "bin/zig.wasm")));
    writeGzip("zig/compiler_rt.o.gz", readFileSync(join(cache, "compiler_rt.o")));
    writeArchive("zig/std.bin.gz", readdirSync(join(cache, "std"), { recursive: true })
        .filter((name) => name.endsWith(".zig"))
        .sort()
        // The library's own tests stay behind as empty files, as in the official Zig packages.
        .map((name) => [name, /(^|[/_])test\.zig$/.test(name) ? Buffer.alloc(0) : readFileSync(join(cache, "std", name))]));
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
