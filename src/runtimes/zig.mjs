// The official Zig compiler, compiled to WebAssembly by itself. A run compiles main.zig
// with Zig's own WebAssembly backend, and then starts the result.
import { ConsoleStdout, Directory, File, OpenFile, PreopenDirectory, WASI } from "./vendor/zig/wasi-shim.mjs";
import { fetchGzip, fetchModule, unpack } from "./archive.mjs";
import { serve } from "./worker-api.mjs";

const VENDOR = new URL("./vendor/zig/", import.meta.url);

function outputTo(write, stream) {
    const decoder = new TextDecoder();
    const output = new ConsoleStdout((bytes) => write(stream, decoder.decode(bytes, { stream: true })));
    // Zig tries positional writes first; this error makes it fall back to plain ones.
    output.fd_pwrite = () => ({ ret: 70 /* ESPIPE */, nwritten: 0 });
    return output;
}

async function execute(module, args, write, stream, folders) {
    const files = [new OpenFile(new File([])), outputTo(write, stream), outputTo(write, stream), ...folders];
    const wasi = new WASI(args, [], files, { debug: false });
    return wasi.start(await WebAssembly.instantiate(module, { wasi_snapshot_preview1: wasi.wasiImport }));
}

function buildTree(archive) {
    const root = new Map();
    for (const [path, data] of unpack(archive)) {
        const parts = path.split("/");
        const name = parts.pop();
        let folder = root;
        for (const part of parts) {
            if (!folder.has(part)) folder.set(part, new Directory(new Map()));
            folder = folder.get(part).contents;
        }
        folder.set(name, new File(data, { readonly: true }));
    }
    return new Directory(root);
}

serve(async () => {
    const [compiler, compilerRt, std] = await Promise.all([
        fetchModule(new URL("zig.wasm.gz", VENDOR)),
        fetchGzip(new URL("compiler_rt.o.gz", VENDOR)),
        fetchGzip(new URL("std.bin.gz", VENDOR)).then(buildTree),
    ]);
    const library = new PreopenDirectory("/lib", new Map([["std", std]]));
    const cache = new PreopenDirectory("/cache", new Map()); // makes later runs faster

    return async (code, write) => {
        const work = new PreopenDirectory(".", new Map([
            ["main.zig", new File(new TextEncoder().encode(code))],
            ["compiler_rt.o", new File(compilerRt)],
        ]));
        const args = ["zig", "build-exe", "main.zig", "compiler_rt.o", "-fno-compiler-rt", "-fno-ubsan-rt", "-fno-reference-trace"];
        if (await execute(compiler, args, write, "stderr", [work, library, cache])) return false;

        const program = await WebAssembly.compile(work.dir.contents.get("main.wasm").data);
        try {
            // std.debug.print writes to stderr, but in these examples it is ordinary output.
            const status = await execute(program, ["main"], write, "stdout", []);
            if (status) write("stderr", `exit status ${status}\n`);
            return status === 0;
        } catch (error) {
            if (!(error instanceof WebAssembly.RuntimeError)) throw error;
            write("stderr", "The program was aborted.\n"); // a panic; its message is already printed
            return false;
        }
    };
});
