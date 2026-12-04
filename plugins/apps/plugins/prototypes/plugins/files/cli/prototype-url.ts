import { gatewayPortSync } from "@plugins/infra/plugins/launcher/plugins/gateway-port/data-dirs";
import {
  contentUrl,
  MAIN_WORKTREE_NAME,
  namespaceUrl,
  type Namespace,
} from "@plugins/infra/plugins/namespace/core";
import { lookupCheckoutDeploy } from "@plugins/infra/plugins/paths/core";
import { getWorktreeRoot } from "@plugins/infra/plugins/spawn/core";
import {
  prototypeDetailRoute,
  prototypesApp,
} from "@plugins/apps/plugins/prototypes/plugins/shell/core";
import { endpointPath } from "@plugins/infra/plugins/endpoints/server";
import {
  PROTOTYPE_ENTRY_FILE,
  getPrototypeFile,
  prototypeDocumentQuery,
  type OptionPicks,
} from "../core";

// Where a minted prototype can be LOOKED AT, which is the only thing a
// prototype is for — so both verbs print it.
//
// Served from where prototypes ARE served. The prototypes dir is host-global
// and every build of the app serves the same files, so a prototype needs no
// build of its own — and a prototype-only task's checkout usually has none.
// The URL names this checkout's deploy when it published one (so a change to
// the prototypes code is what the link shows), else main's, which always runs.
// Never a namespace minted from the checkout's name: that one is 404 until the
// checkout is built (task-1794627446-pegdrk).
//
// Derived, never literal. `namespaceUrl` owns `.localhost:<port>`
// (`no-hand-built-namespace-url` enforces that), and `prototypeDetailRoute`
// (declared in `shell/core`, which a CLI process may import — no React) owns
// `/prototypes/proto/:name/:layout?`. No `layout` is filled, so the URL is the
// bare one: the prototype alone on its canvas.

/**
 * Resolve the serving namespace ONCE, and hand back the formatter —
 * `prototypeUrl(id)` → `http://<ns>.localhost:<port>/prototypes/proto/<id>`.
 *
 * A factory rather than a per-id function because resolving the namespace reads
 * the deploy registry (and git), and `prototype list` formats a URL for every
 * prototype on disk.
 */
export async function prototypeUrlFormatter(): Promise<(id: string) => string> {
  const at = await prototypeHostUrl();
  return (id) => at(prototypeDetailRoute.link(prototypesApp, { name: id }));
}

/**
 * The raw DOCUMENT of one variant of a prototype, on the serving namespace's
 * content host — `http://<id>.content.localhost:<port>/<ns>/api/prototypes/<id>/index.html?palette=azure`
 * (a prototype is untrusted content: it is never served on an app origin).
 * Spelled from the route the frames load (`getPrototypeFile`) with the query
 * they are asked for with (`prototypeDocumentQuery`), so the terminal's link
 * and the pane's frame name a variant the same way. Loading it renders that
 * variant and writes nothing: the server stamps the query onto the page, the
 * user's picks stay as they are.
 */
export async function prototypeDocumentUrlFormatter(): Promise<{
  /** The whole URL — what `screenshot.ts --url` takes. */
  url: (id: string, picks: OptionPicks) => string;
  /** Whose build answers it — said, since main's is the fallback. */
  servedBy: PrototypeHost["servedBy"];
}> {
  const { ns, servedBy } = await prototypeHost();
  const url = (id: string, picks: OptionPicks) => {
    const qs = new URLSearchParams(prototypeDocumentQuery({ picks }));
    const query = qs.size === 0 ? "" : `?${qs.toString()}`;
    const path = endpointPath(getPrototypeFile, {
      name: id,
      file: PROTOTYPE_ENTRY_FILE,
    });
    return `${contentUrl(id, ns, path, gatewayPortSync())}${query}`;
  };
  return { url, servedBy };
}

/** The namespace that serves prototypes for this checkout, and whose it is. */
interface PrototypeHost {
  ns: Namespace;
  servedBy: "this-checkout" | "main";
}

/**
 * This checkout's published deploy, read from the registry its build wrote
 * (`lookupCheckoutDeploy`) — else main's namespace. Main is the fallback, not a
 * guess: it is always built and serves the same host-global prototypes dir.
 */
async function prototypeHost(): Promise<PrototypeHost> {
  const found = await lookupCheckoutDeploy(await getWorktreeRoot());
  return found.kind === "resolved"
    ? { ns: found.deploy.namespace, servedBy: "this-checkout" }
    : { ns: MAIN_WORKTREE_NAME, servedBy: "main" };
}

/**
 * `path` → `http://<ns>.localhost:<port><path>` (this account's port), on the
 * namespace that serves prototypes ({@link prototypeHost}).
 */
async function prototypeHostUrl(): Promise<(path: string) => string> {
  const { ns } = await prototypeHost();
  const port = gatewayPortSync();
  return (path) => namespaceUrl(ns, path, port);
}
