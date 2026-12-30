// The official SQLite WebAssembly build. Every run starts with an empty database.
import sqlite3InitModule from "./vendor/sql/index.mjs";
import { serve } from "./worker-api.mjs";

function cell(value) {
    return value === null ? "NULL" : String(value);
}

function table(columns, rows) {
    const text = rows.map((row) => row.map(cell));
    const widths = columns.map((name, i) => Math.max(name.length, ...text.map((row) => row[i].length)));
    const numeric = columns.map((_, i) => rows.some((row) => typeof row[i] === "number")
        && rows.every((row) => row[i] === null || typeof row[i] === "number"));
    const line = (cells, pad = " ") => cells
        .map((c, i) => (numeric[i] ? c.padStart(widths[i], pad) : c.padEnd(widths[i], pad)))
        .join(pad === " " ? " | " : "-+-").trimEnd();
    const count = `(${rows.length} ${rows.length === 1 ? "row" : "rows"})`;
    return [line(columns), line(columns.map(() => ""), "-"), ...text.map((row) => line(row)), count, ""].join("\n") + "\n";
}

// Split on semicolons that end a statement; sqlite3_complete() knows strings and triggers.
function statements(sqlite3, source) {
    const found = [];
    let current = "";
    for (const part of source.split(/(?<=;)/)) {
        current += part;
        if (sqlite3.capi.sqlite3_complete(current)) {
            found.push(current);
            current = "";
        }
    }
    if (current.replace(/--.*|\/\*[\s\S]*?\*\//g, "").trim()) found.push(current);
    return found;
}

serve(async () => {
    const sqlite3 = await sqlite3InitModule({ print() {}, printErr() {} });
    return (code, write) => {
        const db = new sqlite3.oo1.DB(":memory:");
        try {
            db.exec("PRAGMA foreign_keys = ON");
            for (const sql of statements(sqlite3, code)) {
                const columns = [];
                const rows = db.exec({ sql, columnNames: columns, rowMode: "array", returnValue: "resultRows" });
                if (columns.length) write("stdout", table(columns, rows));
            }
        } finally {
            db.close();
        }
    };
});
