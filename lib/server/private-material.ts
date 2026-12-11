import { readFile, realpath } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve, relative, isAbsolute } from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { get } from "@vercel/blob";
import assets from "@/data/curation/private-assets-manifest.json";
import { privateAsset, byteRange } from "@/lib/private-asset-policy.mjs";

export async function materialResponse(request: NextRequest, path: string, mime: string, expectedSha?: string) {
  if (process.env.PRIVATE_MATERIAL_STORAGE === "vercel-blob") {
    const asset = privateAsset(path, assets, expectedSha);
    const headers = new Headers({"Content-Type":mime,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Accept-Ranges":"bytes","Content-Disposition":"inline"});
    const range = byteRange(request.headers.get("range"), asset.size);
    if (range === false) return new NextResponse(null, {status:416,headers:{...Object.fromEntries(headers),"Content-Range":`bytes */${asset.size}`}});
    const result = await get(asset.blobPath, {access:"private",abortSignal:request.signal,headers:range?{Range:`bytes=${range.start}-${range.end}`}:{}});
    if (!result || result.statusCode !== 200) throw new Error("Private asset unavailable");
    const contentRange = result.headers.get("content-range");
    const status = contentRange ? 206 : 200;
    const expectedLength = range && contentRange ? range.end-range.start+1 : asset.size;
    if ((contentRange && (!range || contentRange!==`bytes ${range.start}-${range.end}/${asset.size}`)) || result.blob.size !== expectedLength) {
      await result.stream.cancel();
      throw new Error("Private asset response mismatch");
    }
    if (contentRange) headers.set("Content-Range",contentRange);
    headers.set("Content-Length",String(expectedLength));
    return new NextResponse(result.stream,{status,headers});
  }
  const root = await realpath(resolve(process.cwd(), "data/private"));
  const target = await realpath(resolve(process.cwd(), path));
  const inside = relative(root, target);
  if (!inside || inside.startsWith("..") || isAbsolute(inside)) throw new Error("Invalid private asset path");
  const buffer = await readFile(target);
  if (expectedSha && createHash("sha256").update(buffer).digest("hex") !== expectedSha) throw new Error("Source integrity mismatch");
  const headers = { "Content-Type": mime, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Accept-Ranges": "bytes", "Content-Disposition": "inline" };
  const range = request.headers.get("range");
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (!match[1] && !match[2])) return new NextResponse(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${buffer.length}` } });
    const start = match[1] ? Number(match[1]) : Math.max(0, buffer.length - Number(match[2]));
    const end = match[1] && match[2] ? Math.min(Number(match[2]), buffer.length - 1) : buffer.length - 1;
    if (start > end || start >= buffer.length) return new NextResponse(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${buffer.length}` } });
    return new NextResponse(new Uint8Array(buffer.subarray(start, end + 1)), { status: 206, headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${buffer.length}`, "Content-Length": String(end - start + 1) } });
  }
  return new NextResponse(new Uint8Array(buffer), { headers: { ...headers, "Content-Length": String(buffer.length) } });
}
