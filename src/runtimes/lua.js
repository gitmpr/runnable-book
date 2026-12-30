// The official Lua 5.4 VM, compiled to WebAssembly by the Wasmoon project.
// Wasmoon ships as a classic script, so this one worker is not a module.
importScripts("vendor/lua/index.js");

const PRELUDE = `
local write = __write
__write = nil
function print(...)
  local parts = table.pack(...)
  for i = 1, parts.n do parts[i] = tostring(parts[i]) end
  write(table.concat(parts, "\\t") .. "\\n")
end
function io.write(...)
  for _, part in ipairs({...}) do write(tostring(part)) end
  return io.stdout
end
`;

import("./worker-api.mjs").then(({ serve }) => {
    serve(async () => {
        const factory = new self.wasmoon.LuaFactory(new URL("vendor/lua/glue.wasm", self.location.href).href);
        return async (code, write) => {
            const lua = await factory.createEngine();
            try {
                lua.global.set("__write", (text) => write("stdout", text));
                await lua.doString(PRELUDE);
                await lua.doString(`local f, e = load(${quote(code)}, "=main.lua"); if not f then error(e, 0) end; f()`);
            } catch (error) {
                // The traceback only shows this wrapper; the message already has the line number.
                throw new Error(error.message.split("\nstack traceback:")[0]);
            } finally {
                lua.global.close();
            }
        };
    });
    self.postMessage({ type: "listening" });
});

function quote(text) {
    let level = "=";
    while (text.includes(`]${level}]`)) level += "=";
    return `[${level}[\n${text}]${level}]`;
}
