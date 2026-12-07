import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnCaptured } from "@plugins/infra/plugins/spawn/core";
import {
  describeExemption,
  loadExemptions,
  resolveManifest,
  type ResolvedExemption,
} from "@plugins/framework/plugins/tooling/plugins/exempt/core";
import type {
  Check,
  CheckResult,
} from "@plugins/framework/plugins/tooling/core";
import { addedExemptions, heldExemptions } from "./debt";
import { SPACING_RULES } from "./rules";

// Wedge-breaker for metadata-only git reads; see format/core's
// `GIT_TIMEOUT_MS` for why it is generous.
const GIT_TIMEOUT_MS = 60_000;

/** A git read that must succeed: its stdout, or a throw naming the failure. */
async function git(root: string, args: string[]): Promise<string> {
  const result = await spawnCaptured(["git", ...args], {
    cwd: root,
    timeoutMs: GIT_TIMEOUT_MS,
  });
  if (result.exitCode !== 0) {
    throw new Error(
      `git ${args.join(" ")} failed in ${root} (${result.ended}): ${result.stderr.trim()}`,
    );
  }
  return result.stdout;
}

/** The plugin a manifest path belongs to (`plugins/<plugin>/exempt/index.ts`). */
function pluginOf(manifest: string): string {
  return manifest.slice("plugins/".length, -"/exempt/index.ts".length);
}

/**
 * The manifests that could cover `target` (a repo-relative path): the one of
 * every plugin the path is in or under. A base entry covers a target only
 * from a manifest of such a plugin, since a manifest exempts its own files.
 */
export function manifestsAbove(target: string): string[] {
  const segments = target.split("/");
  const out: string[] = [];
  // `plugins/a`, `plugins/a/plugins/b`, …: every prefix ending on a plugin.
  for (let i = 2; i <= segments.length; i += 2) {
    if (segments[i - 2] !== "plugins") break;
    out.push(`${segments.slice(0, i).join("/")}/exempt/index.ts`);
  }
  return out;
}

/**
 * The exemptions the ratchet holds that could cover one of `targets`, as the
 * manifests declared them at commit `base`. Each manifest is evaluated, not
 * text-scanned: it is plain data whose only imports are types. A manifest the
 * base lacks contributes nothing; any other failure to read one throws.
 */
async function heldAtBase(
  root: string,
  base: string,
  dir: string,
  targets: readonly string[],
): Promise<ResolvedExemption[]> {
  const candidates = [...new Set(targets.flatMap(manifestsAbove))].sort();
  // One listing: which of the candidates exist at the base.
  const manifests = (
    await git(root, ["ls-tree", "-r", "--name-only", base, "--", ...candidates])
  )
    .split("\n")
    .filter((line) => line.length > 0);
  const out: ResolvedExemption[] = [];
  for (const manifest of manifests) {
    const text = await git(root, ["show", `${base}:${manifest}`]);
    // Cheap pre-filter: a manifest naming neither rule holds nothing of ours.
    if (![...SPACING_RULES].some((rule) => text.includes(rule))) continue;
    const plugin = pluginOf(manifest);
    const file = join(dir, `${plugin.replace(/[^a-z0-9]+/gi, "_")}.ts`);
    await writeFile(file, text);
    const mod = (await import(file)) as { default: unknown };
    out.push(
      ...heldExemptions(resolveManifest(plugin, mod.default), SPACING_RULES),
    );
  }
  return out;
}

/**
 * `surface-parts:debt-only-shrinks` — an exemption from the spacing rules
 * (`kind: "debt"` or `"sanctioned"`) covers nothing the merge base with `main`
 * did not already exempt.
 *
 * The debt entries were generated once, one per app that hand-picks spacing
 * today; the sanctioned ones are the two umbrellas that own spacing. They are
 * how an unmigrated app keeps building. A migration narrows or deletes its
 * app's entry; adding or widening one would be the way around the rule, so it
 * is refused: new feature code uses parts, or declares a local part (one file,
 * by the manifest schema).
 *
 * Not held: a per-site `eslint-disable` of the lint rule, and an entry that
 * outlived its app's migration (a directory exemption of a lint rule is not
 * reported unused).
 *
 * No flaw: an exemption manifest is the exempted plugin's own file, and "this
 * list may only lose coverage" is a fact about two commits, which no type can
 * state.
 */
export const debtOnlyShrinks: Check = {
  id: "surface-parts:debt-only-shrinks",
  description:
    "no new exemption from the surface-parts spacing rules: a debt or sanctioned entry must be covered by one at the merge base with main",

  // The verdict reads `git merge-base`, a ref read the working-tree hash does
  // not cover: main advancing must re-run this. Same shape as
  // `lint-directives-stable`'s.
  cacheSignature() {
    try {
      const proc = Bun.spawnSync(["git", "merge-base", "HEAD", "main"], {
        cwd: process.cwd(),
        stdout: "pipe",
        stderr: "pipe",
      });
      if (!proc.success) return null;
      const base = proc.stdout.toString().trim();
      return base.length > 0 ? base : null;
      // eslint-disable-next-line promise-safety/no-bare-catch, promise-safety/no-absorbed-failure -- a signature is a pure best-effort optimization; any failure (no git, no main ref) safely degrades to "never cache" (return null), which only re-runs the check
    } catch {
      return null;
    }
  },

  async run(ctx): Promise<CheckResult> {
    const repo = await ctx.repo();
    const now = heldExemptions(await loadExemptions(repo), SPACING_RULES);
    if (now.length === 0) return { ok: true };

    const root = repo.root;
    const base = (await git(root, ["merge-base", "HEAD", "main"])).trim();
    if (base.length === 0) {
      throw new Error(`git merge-base HEAD main produced no sha in ${root}`);
    }

    const dir = await mkdtemp(join(tmpdir(), "surface-parts-debt-"));
    try {
      const added = addedExemptions(
        now,
        await heldAtBase(
          root,
          base,
          dir,
          now.map((e) => e.target),
        ),
      );
      if (added.length === 0) return { ok: true };
      return {
        ok: false,
        message: `${added.length} exemption(s) from the surface-parts spacing rules cover what the merge base ${base.slice(0, 10)} did not exempt:\n    ${added.map(describeExemption).join("\n    ")}`,
        hint: 'These exemptions only shrink: an entry may be narrowed or deleted, never added or widened. New feature code states no inset: put it in a surface (PaneChrome layout, Part.Panel, Part.Card), or declare the one component that needs its own spacing a local part (`kind: "local-part"`, `part: "<Name>"`, its file) in the plugin\'s exempt/index.ts. See plugins/primitives/plugins/css/plugins/surface-parts/CLAUDE.md.',
      };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
};
