// The official Go compiler and linker, themselves compiled to WebAssembly. A run does what
// `go run` does: compile main.go, link it with the standard library, start the result.
import { serve } from "./worker-api.mjs";

const VENDOR = new URL("./vendor/go/", import.meta.url);
const encoder = new TextEncoder();

// ---------- in-memory file system, as wasm_exec.js expects it ----------

const files = new Map(); // path -> { data: Uint8Array, size: number }
const open = new Map(); // fd -> { file, position }
let nextFd = 100;
let onOutput = () => {};
let decoders = {};

function fail(code) {
    return Object.assign(new Error(code), { code });
}

function writeFile(path, data) {
    files.set(path, { data, size: data.length });
}

function reserve(file, size) {
    if (size > file.data.length) {
        const grown = new Uint8Array(Math.max(size, file.data.length * 2));
        grown.set(file.data.subarray(0, file.size));
        file.data = grown;
    }
}

function writeAt(file, chunk, position) {
    const end = position + chunk.length;
    reserve(file, end);
    file.data.set(chunk, position);
    file.size = Math.max(file.size, end);
}

function stats(file) {
    const isDir = !file;
    return {
        dev: 0, ino: 0, nlink: 1, uid: 0, gid: 0, rdev: 0, blksize: 4096, blocks: 0,
        mode: isDir ? 0o40777 : 0o100777, size: isDir ? 0 : file.size,
        atimeMs: 0, mtimeMs: 0, ctimeMs: 0, isDirectory: () => isDir,
    };
}

function output(fd, chunk) {
    const stream = fd === 1 ? "stdout" : "stderr";
    decoders[stream] ??= new TextDecoder();
    onOutput(stream, decoders[stream].decode(chunk, { stream: true }));
}

const resolve = (path) => (path.startsWith("/") ? path : `/${path.replace(/^\.\//, "")}`);
const isDirectory = (path) => ["/", "/tmp", "/."].includes(path);

const constants = { O_WRONLY: 1, O_RDWR: 2, O_CREAT: 64, O_EXCL: 128, O_TRUNC: 512, O_APPEND: 1024, O_DIRECTORY: 65536 };

const calls = {
    open(path, flags) {
        path = resolve(path);
        let file = files.get(path);
        if (!file && isDirectory(path)) file = null;
        else if (!file && flags & constants.O_CREAT) files.set(path, file = { data: new Uint8Array(0), size: 0 });
        else if (!file) throw fail("ENOENT");
        else if (flags & constants.O_CREAT && flags & constants.O_EXCL) throw fail("EEXIST");
        if (file && flags & constants.O_TRUNC) file.size = 0;
        open.set(++nextFd, { file, position: flags & constants.O_APPEND ? file.size : 0 });
        return nextFd;
    },
    close(fd) { open.delete(fd); },
    read(fd, buffer, offset, length, position) {
        const handle = open.get(fd);
        if (!handle) return 0; // stdin is empty
        const from = position ?? handle.position;
        const chunk = handle.file.data.subarray(from, Math.min(from + length, handle.file.size));
        buffer.set(chunk, offset);
        if (position === null) handle.position += chunk.length;
        return chunk.length;
    },
    write(fd, buffer, offset, length, position) {
        const chunk = buffer.subarray(offset, offset + length);
        if (fd === 1 || fd === 2) {
            output(fd, chunk);
            return length;
        }
        const handle = open.get(fd);
        if (!handle) throw fail("EBADF");
        writeAt(handle.file, chunk, position ?? handle.position);
        if (position === null) handle.position += length;
        return length;
    },
    stat(path) {
        path = resolve(path);
        if (!files.has(path) && !isDirectory(path)) throw fail("ENOENT");
        return stats(files.get(path));
    },
    fstat(fd) { return stats(open.get(fd)?.file ?? { size: 0 }); },
    ftruncate(fd, size) {
        const { file } = open.get(fd);
        reserve(file, size);
        file.size = size;
    },
    rename(from, to) {
        files.set(resolve(to), files.get(resolve(from)));
        files.delete(resolve(from));
    },
    unlink(path) { if (!files.delete(resolve(path))) throw fail("ENOENT"); },
    readdir() { return []; },
    mkdir() {}, rmdir() {}, chmod() {}, fchmod() {}, chown() {}, fchown() {}, lchown() {}, utimes() {}, fsync() {},
    link() { throw fail("ENOSYS"); },
    symlink() { throw fail("ENOSYS"); },
    readlink() { throw fail("EINVAL"); },
    truncate() { throw fail("ENOSYS"); },
};
calls.lstat = calls.stat;

const fs = { constants, writeSync: (fd, buffer) => calls.write(fd, buffer, 0, buffer.length, null) };
for (const [name, call] of Object.entries(calls)) {
    fs[name] = (...args) => {
        const callback = args.pop();
        let result;
        try {
            result = call(...args);
        } catch (error) {
            callback(error.code ? error : fail("EIO"));
            return;
        }
        callback(null, result);
    };
}
globalThis.fs = fs;
globalThis.process = {
    pid: 1, ppid: 1, cwd: () => "/", chdir() {}, umask: () => 0,
    getuid: () => 0, getgid: () => 0, geteuid: () => 0, getegid: () => 0, getgroups: () => [],
};

// ---------- toolchain ----------

async function fetchGzip(name) {
    const response = await fetch(new URL(name, VENDOR));
    if (!response.ok) throw new Error(`Could not load ${name} (HTTP ${response.status})`);
    return new Response(response.body.pipeThrough(new DecompressionStream("gzip")));
}

async function fetchModule(name) {
    return WebAssembly.compile(await (await fetchGzip(name)).arrayBuffer());
}

async function execute(module, args) {
    const go = new globalThis.Go();
    let code = 0;
    go.argv = args;
    go.env = { HOME: "/", TMPDIR: "/tmp", GOOS: "js", GOARCH: "wasm", GOROOT: "/go" };
    go.exit = (status) => { code = status; };
    // When every goroutine is blocked, Go hands control back to JavaScript and waits for an
    // event. If none can come, wake it up, so that it reports the deadlock (as Go does on Node).
    let idle = 0;
    const watchdog = setInterval(() => {
        idle = go._scheduledTimeouts.size || go.exited ? 0 : idle + 1;
        if (idle < 3) return;
        go._pendingEvent = { id: 0 };
        go._resume();
    }, 50);
    try {
        await go.run(await WebAssembly.instantiate(module, go.importObject));
    } finally {
        clearInterval(watchdog);
    }
    return code;
}

serve(async () => {
    await import(new URL("wasm_exec.js", VENDOR));
    const [compiler, linker, bundle] = await Promise.all([
        fetchModule("compile.wasm.gz"),
        fetchModule("link.wasm.gz"),
        fetchGzip("packages.bin.gz").then((r) => r.arrayBuffer()).then((b) => new Uint8Array(b)),
    ]);

    const headerEnd = bundle.indexOf(10);
    let offset = headerEnd + 1;
    let importConfig = "";
    for (const [name, size] of JSON.parse(new TextDecoder().decode(bundle.subarray(0, headerEnd)))) {
        writeFile(`/pkg/${name}.a`, bundle.subarray(offset, offset + size));
        importConfig += `packagefile ${name}=/pkg/${name}.a\n`;
        offset += size;
    }
    writeFile("/importcfg", encoder.encode(importConfig));

    return async (code, write) => {
        onOutput = (_, text) => write("stderr", text); // the compiler prints errors on stdout
        decoders = {};
        writeFile("/main.go", encoder.encode(code));
        if (await execute(compiler, ["compile", "-p", "main", "-complete", "-pack", "-importcfg", "/importcfg", "-o", "/main.a", "./main.go"])) return false;
        if (await execute(linker, ["link", "-s", "-w", "-importcfg", "/importcfg", "-o", "/main.wasm", "/main.a"])) return false;
        const program = files.get("/main.wasm");
        const module = await WebAssembly.compile(program.data.subarray(0, program.size));
        onOutput = write;
        const status = await execute(module, ["main"]);
        if (status) write("stderr", `exit status ${status}\n`);
        return status === 0;
    };
});
