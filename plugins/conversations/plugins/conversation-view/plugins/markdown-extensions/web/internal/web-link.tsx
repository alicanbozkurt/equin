import { parseUrl } from "@plugins/packages/plugins/floor-compat/core";
import { namespaceFromHost } from "@plugins/infra/plugins/namespace/core";
import { MarkdownExtensions, type WebLinkProps } from "../slots";
import { PlainWebLink } from "./plain-web-link";

/**
 * Whether `href` is a link off this page: an absolute http(s) URL on another
 * origin. A link to this app's own origin is not — it is equin itself (a pane,
 * an `/api` file).
 */
export function isWebUrl(href: string | undefined): boolean {
  if (href === undefined || !/^https?:\/\//i.test(href)) return false;
  return parseUrl(href)?.origin !== window.location.origin;
}

/**
 * A link off this page in the transcript. Another equin namespace (a worktree's
 * build, main: `http://<name>.localhost:<port>`) is an app of its own, so it
 * opens in a new browser tab; any other site is drawn by the
 * `MarkdownExtensions.WebLink` contribution (the Browser's: a plain click opens
 * its web-page side pane), else a plain link opening it in a new browser tab.
 */
export function WebLink(props: WebLinkProps) {
  const url = parseUrl(props.href);
  if (url !== null && namespaceFromHost(url.host) !== null) {
    return <PlainWebLink {...props} />;
  }
  return <MarkdownExtensions.WebLink.Dispatch {...props} />;
}
