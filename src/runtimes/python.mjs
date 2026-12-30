// CPython, compiled to WebAssembly by the Pyodide project.
import { loadPyodide } from "./vendor/python/pyodide.mjs";
import { serve } from "./worker-api.mjs";

const RUNNER = `
def _run_block(source):
    import linecache, sys, traceback
    linecache.cache["main.py"] = (len(source), None, source.splitlines(True), "main.py")
    try:
        exec(compile(source, "main.py", "exec"), {"__name__": "__main__"})
        return True
    except SystemExit as stop:
        return not stop.code
    except BaseException as error:
        # Skip this function's own frame, so the traceback starts at the reader's code.
        error.__traceback__ = error.__traceback__.tb_next
        traceback.print_exception(error)
        return False
    finally:
        sys.stdout.flush()
        sys.stderr.flush()
`;

serve(async () => {
    const python = await loadPyodide({ indexURL: new URL("./vendor/python/", import.meta.url).href });
    python.runPython(RUNNER);
    const runBlock = python.globals.get("_run_block");
    return (code, write) => {
        for (const [set, stream] of [["setStdout", "stdout"], ["setStderr", "stderr"]]) {
            const decoder = new TextDecoder();
            python[set]({
                write(bytes) {
                    write(stream, decoder.decode(bytes, { stream: true }));
                    return bytes.length;
                },
            });
        }
        return runBlock(code);
    };
});
