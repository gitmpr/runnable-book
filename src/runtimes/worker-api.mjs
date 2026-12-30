// Shared by all runtime workers. A worker calls serve(load), where load() resolves to
// run(code, write). `write(stream, text)` sends output; run() returns false on failure.
export function serve(load) {
    let ready;
    self.onmessage = async ({ data }) => {
        const write = (stream, text) => {
            if (text) self.postMessage({ type: "output", stream, text });
        };
        let run;
        try {
            ready ??= load();
            run = await ready;
        } catch (error) {
            self.postMessage({ type: "crashed", message: String(error?.message ?? error) });
            return;
        }
        try {
            self.postMessage({ type: "ready" });
            const ok = await run(data.code, write);
            self.postMessage({ type: "done", ok: ok !== false });
        } catch (error) {
            write("stderr", `${error?.message ?? error}\n`);
            self.postMessage({ type: "done", ok: false });
        }
    };
}
