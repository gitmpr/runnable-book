// Downloads for the runtimes that come as gzip files made by scripts/build-runtimes.mjs.

export async function fetchGzip(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Could not load ${url.pathname} (HTTP ${response.status})`);
    const plain = new Response(response.body.pipeThrough(new DecompressionStream("gzip")));
    return new Uint8Array(await plain.arrayBuffer());
}

export async function fetchModule(url) {
    return WebAssembly.compile(await fetchGzip(url));
}

// An archive is a JSON line [[name, size], ...], followed by all contents back to back.
export function* unpack(archive) {
    const headerEnd = archive.indexOf(10);
    let offset = headerEnd + 1;
    for (const [name, size] of JSON.parse(new TextDecoder().decode(archive.subarray(0, headerEnd)))) {
        yield [name, archive.subarray(offset, offset + size)];
        offset += size;
    }
}
