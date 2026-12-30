// Opens the built book in Chromium, runs every block, and checks that it finishes, or ends
// with the right error if it is marked `fails`. Also checks that a page loads no runtime
// before Run is pressed. Usage: node scripts/test-book.mjs [--show]
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright";

const BASE = "/runnable-book/"; // the same subfolder as on GitHub Pages
const PAGES = ["introduction", "python", "bash", "sql", "lua", "go", "zig", "rust", "runtimes"];
// What the blocks marked `fails` must print, in page order.
const ERRORS = {
    python: ["'tuple' object does not support item assignment"],
    bash: ["holiday: No such file"],
    sql: ["FOREIGN KEY constraint failed"],
    lua: ["attempt to index a number value"],
    go: ["all goroutines are asleep", "declared and not used"],
    zig: ["index out of bounds", "error union is ignored"],
    rust: ["E0382"],
};
const TYPES = {
    ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
    ".wasm": "application/wasm", ".json": "application/json", ".svg": "image/svg+xml", ".gz": "application/gzip",
};
const show = process.argv.includes("--show");

const server = createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, "http://x").pathname);
    try {
        const body = await readFile(join("book", normalize(path.replace(BASE, "/"))));
        response.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" }).end(body);
    } catch {
        response.writeHead(404).end();
    }
}).listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));

const browser = await chromium.launch();
const page = await browser.newPage();
let failures = 0;
page.on("pageerror", (error) => { console.log("page error:", error.message); failures++; });
let total = 0;

// No real calls to the Rust Playground from a test; `mdbook test` compiles the Rust blocks.
await page.context().route("https://play.rust-lang.org/**", (route) => {
    const moved = route.request().postDataJSON().code.includes("let b = a;");
    const result = moved ? "error[E0382]: borrow of moved value: `a`\n" : "stand-in for the Playground\n";
    return route.fulfill({ json: { result, error: null }, headers: { "access-control-allow-origin": "*" } });
});

let early = [];
page.context().on("request", (request) => {
    if (/\/runtimes\//.test(request.url()) || !request.url().startsWith("http://127.0.0.1")) early.push(request.url());
});

for (const name of PAGES) {
    early = [];
    const errors = [...(ERRORS[name] ?? [])];
    await page.goto(`http://127.0.0.1:${server.address().port}${BASE}${name}.html`, { waitUntil: "networkidle" });
    if (early.length) { console.log(`FAIL ${name}: loaded before Run: ${early.join(", ")}`); failures++; }
    const blocks = page.locator(".runner");
    const count = await blocks.count();
    if (!count) { console.log(`FAIL ${name}: no runnable blocks found`); failures++; }
    for (let i = 0; i < count; i++) {
        const block = blocks.nth(i);
        const expected = (await block.getAttribute("data-expect")) ?? "ok";
        const start = Date.now();
        await block.locator(".runner-run").click();
        const state = await block.locator("xpath=self::*[@data-state='ok' or @data-state='failed' or @data-state='crashed']")
            .getAttribute("data-state", { timeout: 90000 }).catch(() => "timeout");
        const text = await block.locator(".runner-output").textContent();
        const good = state === expected && (expected === "ok" || text.includes(errors.shift() ?? "(missing in ERRORS)"));
        total++;
        if (!good) failures++;
        console.log(`${good ? "ok  " : "FAIL"} ${name} #${i + 1}: ${state} (${Date.now() - start} ms)`);
        if (show || !good) console.log(text.replace(/^/gm, "     | "));
    }
}

await browser.close();
server.close();
console.log(`${total - failures} of ${total} blocks behave as marked`);
process.exit(failures ? 1 : 0);
