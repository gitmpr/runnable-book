// Opens the built book in Chromium, runs every block, and checks that it finishes, or ends
// with an error if it is marked `fails`. Usage: node scripts/test-book.mjs [--show]
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright";

const BASE = "/runnable-book/"; // the same subfolder as on GitHub Pages
const PAGES = ["introduction", "python", "bash", "sql", "lua", "go", "runtimes"];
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

for (const name of PAGES) {
    await page.goto(`http://127.0.0.1:${server.address().port}${BASE}${name}.html`);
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
        const good = state === expected;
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
