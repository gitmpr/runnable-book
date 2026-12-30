// Turns ```<language>,run blocks into small editors with a Run button.
//
// Each language runs in its own Web Worker, started the first time a reader presses Run.
// Rust blocks are not handled here: mdBook sends those to play.rust-lang.org.
(function () {
    "use strict";

    const LANGUAGES = {
        python: { label: "Python", script: "python.mjs", size: "6 MB" },
        bash: { label: "Bash", script: "bash.mjs", size: "0.5 MB" },
        sql: { label: "SQLite", script: "sql.mjs", size: "0.6 MB" },
        lua: { label: "Lua", script: "lua.js", size: "0.2 MB", classic: true },
        go: { label: "Go", script: "go.mjs", size: "19 MB" },
    };
    const MAX_OUTPUT = 100000;

    // ---------- workers ----------

    const runtimes = {};

    function getRuntime(name) {
        if (runtimes[name]) return runtimes[name];
        const { script, classic } = LANGUAGES[name];
        const url = new URL(path_to_root + "runtimes/" + script, document.baseURI);
        const runtime = { worker: new Worker(url, { type: classic ? "classic" : "module" }), queue: Promise.resolve(), loaded: false };
        // A classic worker has to import its module first; wait until it listens.
        runtime.listening = !classic ? Promise.resolve() : new Promise((resolve) => {
            runtime.worker.addEventListener("message", function hello({ data }) {
                if (data.type !== "listening") return;
                runtime.worker.removeEventListener("message", hello);
                resolve();
            });
        });
        runtimes[name] = runtime;
        return runtime;
    }

    function stopRuntime(name) {
        const runtime = runtimes[name];
        if (!runtime) return;
        delete runtimes[name];
        runtime.worker.terminate();
        if (runtime.abort) runtime.abort();
    }

    // Runs code; handlers get output(stream, text) and ready(). Resolves to "ok", "failed", "stopped" or
    // "crashed" (the runtime itself did not start).
    function execute(name, code, handlers) {
        const runtime = getRuntime(name);
        const job = runtime.queue.then(() => runtime.listening).then(() => new Promise((resolve) => {
            if (runtimes[name] !== runtime) return resolve("stopped");
            runtime.abort = () => resolve("stopped");
            const crash = (message) => {
                handlers.output("stderr", "The runtime could not start: " + (message || "check your connection") + "\n");
                delete runtimes[name];
                runtime.worker.terminate();
                resolve("crashed");
            };
            runtime.worker.onmessage = ({ data }) => {
                if (data.type === "ready") {
                    runtime.loaded = true;
                    handlers.ready();
                } else if (data.type === "output") {
                    handlers.output(data.stream, data.text);
                } else if (data.type === "done") {
                    resolve(data.ok ? "ok" : "failed");
                } else if (data.type === "crashed") {
                    crash(data.message);
                }
            };
            runtime.worker.onerror = (event) => crash(event.message);
            runtime.worker.postMessage({ code });
        }));
        runtime.queue = job;
        return { job, wasLoaded: runtime.loaded };
    }

    // ---------- blocks ----------

    function button(label, title, onClick) {
        const element = document.createElement("button");
        element.type = "button";
        element.textContent = label;
        element.title = title;
        element.addEventListener("click", onClick);
        return element;
    }

    function setUpBlock(codeElement, name) {
        const language = LANGUAGES[name];
        const pre = codeElement.closest("pre");
        const original = codeElement.textContent.replace(/\n$/, "");

        const root = document.createElement("div");
        root.className = "runner";
        if (codeElement.classList.contains("fails")) root.dataset.expect = "failed";

        // The visible code is a highlighted copy under a transparent textarea.
        const editor = document.createElement("div");
        editor.className = "runner-editor";
        const paint = document.createElement("code");
        paint.className = "hljs";
        paint.setAttribute("aria-hidden", "true");
        const input = document.createElement("textarea");
        Object.assign(input, { value: original, spellcheck: false, autocomplete: "off", wrap: "off" });
        input.setAttribute("autocapitalize", "off");
        input.setAttribute("autocorrect", "off");
        input.setAttribute("aria-label", language.label + " code, editable");
        editor.append(paint, input);

        const output = document.createElement("pre");
        output.className = "runner-output";
        output.hidden = true;
        output.setAttribute("aria-live", "polite");

        const status = document.createElement("span");
        status.className = "runner-status";
        status.textContent = language.label;

        function repaint() {
            paint.innerHTML = hljs.highlight(name, input.value, true).value + "\n";
            input.rows = input.value.split("\n").length;
            reset.hidden = input.value === original;
        }

        async function run() {
            if (root.dataset.state === "running") return;
            root.dataset.state = "running";
            runButton.hidden = true;
            stopButton.hidden = false;
            output.hidden = false;
            output.replaceChildren();
            let length = 0;
            const { job, wasLoaded } = execute(name, input.value, {
                ready() { status.textContent = "Running…"; },
                output(stream, text) {
                    if (length > MAX_OUTPUT) return;
                    length += text.length;
                    const part = document.createElement("span");
                    part.className = "runner-" + stream;
                    part.textContent = length > MAX_OUTPUT ? text.slice(0, 1000) + "\n[output cut off]\n" : text;
                    output.append(part);
                },
            });
            status.textContent = wasLoaded ? "Running…" : "Loading " + language.label + " (about " + language.size + ", once)…";
            const result = await job;
            if (!length) {
                const note = document.createElement("span");
                note.className = "runner-note";
                note.textContent = result === "stopped" ? "Stopped." : "No output.";
                output.append(note);
            }
            status.textContent = { ok: "Finished", failed: "Ended with an error", stopped: "Stopped", crashed: "Could not start" }[result];
            runButton.hidden = false;
            stopButton.hidden = true;
            root.dataset.state = result;
        }

        const runButton = button("Run", "Run this code (Ctrl+Enter)", run);
        runButton.classList.add("runner-run");
        const stopButton = button("Stop", "Stop this program", () => stopRuntime(name));
        stopButton.hidden = true;
        const reset = button("Reset", "Put the original code back", () => {
            input.value = original;
            repaint();
        });

        input.addEventListener("input", repaint);
        input.addEventListener("keydown", (event) => {
            event.stopPropagation(); // keep mdBook's page shortcuts out of the editor
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                run();
            } else if (event.key === "Escape") {
                input.blur(); // Tab indents, so Escape is the way out for keyboard users
            } else if (event.key === "Tab" && !event.shiftKey) {
                event.preventDefault();
                input.setRangeText(name === "go" ? "\t" : "    ", input.selectionStart, input.selectionEnd, "end");
                repaint();
            }
        });

        const bar = document.createElement("div");
        bar.className = "runner-bar";
        bar.append(runButton, stopButton, reset, status);
        const scroller = document.createElement("div");
        scroller.className = "runner-scroll";
        scroller.append(editor);
        root.append(scroller, bar, output);
        repaint();
        pre.replaceWith(root);
    }

    document.querySelectorAll("pre > code.run").forEach((code) => {
        const name = Object.keys(LANGUAGES).find((key) => code.classList.contains("language-" + key));
        if (name) setUpBlock(code, name);
        else console.warn("No runtime for this block:", code);
    });
})();
