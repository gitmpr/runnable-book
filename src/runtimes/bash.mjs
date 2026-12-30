// just-bash: a reimplementation of Bash and the common Unix tools in TypeScript, with an
// in-memory file system. Not GNU Bash itself. Every run starts in an empty directory.
import { Bash } from "./vendor/bash/just-bash.mjs";
import { serve } from "./worker-api.mjs";

serve(async () => async (code, write) => {
    const bash = new Bash({ cwd: "/home/user" });
    const result = await bash.exec(code);
    write("stdout", result.stdout);
    write("stderr", result.stderr);
    if (result.exitCode !== 0) write("stderr", `exit status ${result.exitCode}\n`);
    return result.exitCode === 0;
});
