// The one language that does not run in the browser: the Rust Playground compiles it.
import { serve } from "./worker-api.mjs";

serve(async () => async (code, write) => {
    let response;
    try {
        response = await fetch("https://play.rust-lang.org/evaluate.json", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ version: "stable", optimize: "0", edition: "2024", code }),
        });
    } catch {
        throw new Error("Could not reach play.rust-lang.org.");
    }
    if (!response.ok) throw new Error(`play.rust-lang.org answered with HTTP ${response.status}.`);
    const { result, error } = await response.json();
    if (error) throw new Error(error);
    write("stdout", result);
    return !/^error(\[E\d+\])?:|^thread '.*panicked at/m.test(result);
});
