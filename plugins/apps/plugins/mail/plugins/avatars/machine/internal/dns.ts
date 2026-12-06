import { z } from "zod";
import { awakeTimeoutSignal } from "@plugins/packages/plugins/deadline/core";

/**
 * TXT records over DNS-over-HTTPS (Cloudflare's public resolver, the JSON
 * API) — the same reading as the site messages' mail-flow check, kept here
 * rather than imported (a plugin's internals are its own). A public answer
 * about a public domain: nothing private is sent.
 */
const DOH_URL = "https://cloudflare-dns.com/dns-query";
const TXT = 16;
/** DNS RCODEs: 0 NOERROR, 3 NXDOMAIN (no such name — no records). */
const NOERROR = 0;
const NXDOMAIN = 3;

const DohAnswerSchema = z.object({
  Status: z.number().int(),
  Answer: z
    .array(z.object({ type: z.number().int(), data: z.string() }))
    .optional(),
});

/** Every TXT record at `name`, its chunks joined; none when the name does not exist. */
export async function resolveTxt(name: string): Promise<string[]> {
  const url = `${DOH_URL}?name=${encodeURIComponent(name)}&type=TXT`;
  const res = await fetch(url, {
    headers: { accept: "application/dns-json" },
    signal: awakeTimeoutSignal(10_000),
  });
  if (!res.ok)
    throw new Error(`DNS over HTTPS answered ${res.status} for TXT ${name}`);
  const body = DohAnswerSchema.parse(await res.json());
  if (body.Status === NXDOMAIN) return [];
  if (body.Status !== NOERROR)
    throw new Error(`DNS answered RCODE ${body.Status} for TXT ${name}`);
  return (body.Answer ?? [])
    .filter((a) => a.type === TXT)
    .map((a) => txtChunks(a.data).join(""));
}

/** `"v=BIMI1; l=" "https://…"` → its chunks, unquoted. */
export function txtChunks(data: string): string[] {
  const chunks = [...data.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) =>
    m[1]!.replace(/\\(.)/g, "$1"),
  );
  return chunks.length > 0 ? chunks : [data];
}
