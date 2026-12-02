// What a dependency spec in a package.json says, and the one rewrite the npm
// updater makes to it.

import type { Agree } from "./policy";

/** A caret or tilde range over one version. */
export interface RangeSpec {
  kind: "range";
  op: "^" | "~";
  version: string;
}

/**
 * `npm:<of>@<range>`: the registry package `of`, installed under the declared
 * name — how one workspace holds two majors of one package (the embedded
 * server's previous-major binaries beside the current ones). The updater moves
 * it like any range, reading `of`'s releases and rewriting only the range.
 */
export interface AliasSpec {
  kind: "alias";
  of: string;
  range: RangeSpec;
}

/** The spec kinds a workspace may declare: a caret or tilde range, an npm alias of one, or a workspace link. */
export type AllowedSpec = RangeSpec | AliasSpec | { kind: "workspace" };

export type Spec =
  | AllowedSpec
  /** `1.2.3`: an exact pin. The lock already fixes the version; this only stops it moving. */
  | { kind: "exact"; version: string }
  /** Anything else: a dist-tag (`latest`), `*`, `>=`, a git or URL source, an alias of anything but a range. */
  | { kind: "other"; raw: string };

const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

const ALIAS = "npm:";

function parseRange(raw: string): RangeSpec | undefined {
  const op = raw[0];
  return (op === "^" || op === "~") && VERSION.test(raw.slice(1))
    ? { kind: "range", op, version: raw.slice(1) }
    : undefined;
}

export function parseSpec(raw: string): Spec {
  if (raw.startsWith("workspace:")) return { kind: "workspace" };
  if (raw.startsWith(ALIAS)) {
    // `npm:@scope/name@^1.2.3` — the version follows the LAST `@` (a scoped
    // name carries its own first).
    const body = raw.slice(ALIAS.length);
    const at = body.lastIndexOf("@");
    const range = at > 0 ? parseRange(body.slice(at + 1)) : undefined;
    return range === undefined
      ? { kind: "other", raw }
      : { kind: "alias", of: body.slice(0, at), range };
  }
  const range = parseRange(raw);
  if (range !== undefined) return range;
  if (VERSION.test(raw)) return { kind: "exact", version: raw };
  return { kind: "other", raw };
}

/** The registry package a declared dependency installs: an alias's target, else its own name. */
export function registryName(name: string, spec: Spec): string {
  return spec.kind === "alias" ? spec.of : name;
}

/**
 * The range a move to `to` writes: the declared operator over the new floor
 * (`^6.3.2` → `^7.1.0`, `npm:x@^6.3.2` → `npm:x@^7.1.0`), so the spec always
 * names the release the lock holds and a new major is a spec change, never a
 * silent reach.
 */
export function rangeAt(spec: RangeSpec | AliasSpec, to: string): string {
  return spec.kind === "alias"
    ? `${ALIAS}${spec.of}@${spec.range.op}${to}`
    : `${spec.op}${to}`;
}

/** The exact spec of `to` (what bun must resolve to exactly), an alias kept an alias. */
export function exactAt(spec: Spec, to: string): string {
  return spec.kind === "alias" ? `${ALIAS}${spec.of}@${to}` : to;
}

/** `major.minor.patch` of a version, prerelease and build dropped. */
export function versionParts(version: string): [number, number, number] {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(version);
  if (m === null) throw new Error(`Not a version: ${version}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function isPrerelease(version: string): boolean {
  return /^\d+\.\d+\.\d+-/.test(version);
}

/** The part of `version` that `agree` compares: the whole, `major.minor` or `major`. */
export function agreeKey(version: string, agree: Agree): string {
  const [major, minor] = versionParts(version);
  switch (agree) {
    case "version":
      return version;
    case "major.minor":
      return `${major}.${minor}`;
    case "major":
      return `${major}`;
  }
}

/** Who publishes `members`: their npm scopes (`@embedded-postgres`), or their names. */
export function publishers(members: readonly string[]): string[] {
  return [
    ...new Set(members.map((m) => (m.startsWith("@") ? m.split("/")[0]! : m))),
  ];
}
