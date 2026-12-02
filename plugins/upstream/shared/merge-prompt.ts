import {
  LEGACY_IDS,
  PRODUCT_NAME,
} from "@plugins/framework/plugins/product-name/core";
import { WORKTREES_DIR_DISPLAY } from "@plugins/infra/plugins/paths/plugins/display/core";
import { releaseVersion } from "@plugins/upstream/plugins/release/core";

/** What the instructions need to name. A structural shape, so this module is a
 * pure function of plain data — no zod, no git, no database. */
export interface UpstreamUpdates {
  /** Upstream's newest release tag, the one merged (`v2026.11.14`). */
  latest: string;
  /** The newest release local `main` holds, if any. */
  current: string | null;
  /** The upstream repository's URL — `null` where the caller does not hold
   * it (the release status names the release, not the remote). */
  url: string | null;
}

/** The task title, whoever files it. */
export function upstreamMergeTitle(d: UpstreamUpdates): string {
  return `[upstream] Update to ${PRODUCT_NAME} ${releaseVersion(d.latest)}`;
}

/**
 * The template's variables for one release — what the Upstream merges
 * automation fills its (editable) prompt with.
 */
export function upstreamMergeVariables(d: UpstreamUpdates): {
  updates: string;
  ref: string;
} {
  const from =
    d.current === null
      ? "This checkout holds no release yet."
      : `This checkout is on ${releaseVersion(d.current)}.`;
  return {
    updates: `Upstream${d.url === null ? "" : ` (${d.url})`} has released ${PRODUCT_NAME} ${releaseVersion(d.latest)}. ${from}`,
    ref: d.latest,
  };
}

/**
 * The standing instructions of an upstream-merge task, as a template:
 * `{{updates}}` (the release and where this checkout stands), `{{ref}}` (the
 * release tag merged) and `{{pushPolicy}}` (what the agent may do with the
 * merged branch). The Upstream merges automation commits it as its config's
 * default `prompt`.
 *
 * The mechanical half is one command (`./equin upstream merge`), so the agent
 * never re-derives the fetch/merge/refspec dance from prose. The rest is the
 * agent's own work: it resolves every conflict itself — the user's intent and
 * the release's behaviour both kept, a schema decided in its `schema.ts`, never
 * in a migration file — and asks the user (its conversation then waits on
 * them) only for a product decision it cannot infer, or for the one migration
 * case no code edit can resolve. Whether the result lands is the push policy's
 * call; the user lands it from the conversation.
 *
 * The agent owns the update until main SERVES it (step 6): after the push it
 * waits for main's redeploy with `./equin await main-deploy` and checks main's
 * app, and a failure is its to investigate — main's convergence run happens
 * after the push with nobody else watching, and on a clone nobody reads its
 * report. A deploy that fails after the agent ended its turn wakes this
 * conversation anyway (`machine/internal/deploy-failure-wake.ts`).
 */
export const UPSTREAM_MERGE_PROMPT = `{{updates}}

Bring it into THIS worktree. You own resolving the merge and proving the merged tree works.

1. Run \`./equin upstream merge\` in this worktree. It fetches upstream and merges its
   newest release, the tag \`{{ref}}\`, into the branch you are on.
   This is the one sanctioned merge in this repo: rebasing the user's own trunk onto
   upstream would replay their entire history on every update and rewrite \`main\` under
   every open worktree.

2. Resolve every conflict it leaves in the tree yourself. On each side read what the change
   was for (\`git log --merge -p -- <path>\`), and resolve it so the result keeps BOTH: the
   user's intent (their customisations, their data, the behaviour they built) and the
   release's behaviour (its fixes and features). Prefer the release's structure and re-apply
   the user's change on top of it when the two reshape the same code.
   - **Generated files re-derive themselves.** The \`.gitattributes\` merge drivers take the
     upstream side, and \`./equin build\` / \`./equin push\` re-run the generators over the
     merged tree. Do not hand-resolve a generated artifact.
   - **A schema is decided in code.** When both sides changed a table, resolve the owning
     \`schema.ts\` to the shape that serves both, and let the build generate whatever
     migration that shape needs. Never edit, delete or rename a file under
     \`plugins/database/plugins/migrations/data\`: both sides' migrations are published —
     already applied somewhere — and immutable. Keep every migration either side added; a
     conflicted \`meta/\` file there is re-derived by the build, so take upstream's side of it
     (\`git checkout --theirs -- <path>\`) and rebuild.
   - **Ask the user only for a product decision you cannot infer** — the two sides want
     incompatible behaviour, and neither the code, the commits nor the user's own tasks say
     which they would choose. Ask one precise question: the conflict, the options, and the
     one you recommend. Then wait for the answer; this conversation stays open for it.
     Anything you can decide from the code, decide.
   Then \`git add\` what you resolved and run \`./equin upstream merge --continue\`, which
   concludes the merge for you.

3. Run \`./equin build\` in the background, then confirm the deploy receipt at
   \`${WORKTREES_DIR_DISPLAY}/<worktree>/build-status.json\` says \`"status": "ok"\`. Fix
   what the build or its checks report — a type error, a failing check — the same way: keep
   both sides' intent.

   **Migrations.** When both sides added schema migrations, the build writes one new
   migration itself: a *merge node* (\`…__merge_snapshot.sql\`, whose SQL is only a
   \`-- ${LEGACY_IDS.migrationMarker}:snapshot id=… parents=…,…\` header, plus the new \`meta/schema.snapshot.json\`) that joins the two
   snapshot chains. That file is expected — keep it. Then drizzle-kit diffs your resolved
   \`schema.ts\` against it and writes a migration for whatever your resolution changed.
   One case no code edit resolves: a **snapshot merge conflict** (the build lists schema
   paths like \`tables.public.<table>.columns.<column>.type\`), or \`migration-applies-clean\`
   failing — one side's published migration cannot run on this database. Ask the user: quote
   that output verbatim, say what each side meant, and recommend a shape.

   **The database cluster.** Run \`./equin db upgrade --check\` (live, no downtime: it
   changes nothing). When the release declares a newer PostgreSQL major than this machine's
   cluster runs, it prints the plan and how long ${PRODUCT_NAME} will be offline while main's
   redeploy migrates the data, then runs pg_upgrade's own compatibility check against the
   live cluster. Your report (step 5) must then say what landing will do, in the command's
   words — "this update moves your database to PostgreSQL <N>; ${PRODUCT_NAME} is offline
   about <M> minutes while it migrates" — or, when it answers BLOCKED or the pre-check
   fails, why this install cannot upgrade yet and what would fix it: landing such a release
   leaves the cluster on its old major until that is fixed, so the user decides.

4. Open \`http://<worktree>.localhost:<port>\` and check the app still works: it comes up, the
   screens you can reach render, the features the user built still do what they did, and
   Debug → Reports holds nothing new.

5. Report what changed — what the release brought in, every conflict you resolved and how,
   what landing will do to the database (step 3), and anything that looked off. Then:
   {{pushPolicy}}

6. **The update is yours until main serves it.** Pushing is not the end: main rebuilds and
   redeploys itself after the push, and nobody else is watching that. Whoever lands the
   push — you, or the user from this conversation — once it has landed:
   - Run \`./equin await main-deploy\` in the background (it waits for main's redeploy of the
     commit you pushed — this worktree's HEAD) and wait for it. Exit 70 means it is still
     deploying: run it again.
   - Its database step is main's PostgreSQL major upgrade, when the release brings one:
     the window holds every backend (open tabs say "Migrating PostgreSQL …") and it is
     part of the deploy it waits for.
   - You are done only when it answers ok AND you have opened main's app and checked it
     works: it loads, the health report has no new attention row, and Debug → Reports holds
     nothing new since the push.
   - If it fails (or is blocked), investigate it as your own task — this conversation owns
     the update until main serves it: read the step and the report it names, find the cause,
     and fix it in this worktree when the fix is yours to make. Tell the user what failed and
     what you did, and offer to file the failure as a GitHub issue on the upstream repository
     with the report attached. Send nothing outside this machine until the user approves it.

Never abandon the merge to make the tree look clean, and never resolve a conflict by
dropping one side's work wholesale.`;
