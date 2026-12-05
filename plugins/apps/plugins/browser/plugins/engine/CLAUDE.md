# engine

The Browser app's tabs are pages in a real Chromium, streamed: CDP
`Page.startScreencast` JPEG frames out, CDP `Input.*` in. Plan:
`research/2026-10-24-apps-browser-streamed-chromium.md`.

```
web canvas ──ws ENGINE_WS_PATH──▶ gateway ──▶ backend machine/ relay ──ws+unix──▶ bin/host.ts ── Chromium (persistent context)
```

## The host (`bin/`)

ONE detached process per machine (`bin/host.ts`), modelled on the agent
browser's host (`infra/mcp/browser`): `flockTry(host.lock)` singleton (the loser
exits 0), an atomic `status.json` (`shared/host-files.ts`: protocol, `codeId`,
pid, `launchedBy` namespace, page/socket counts, idle deadline), and
`Bun.serve({ unix: host.sock })` — `ENGINE_WS_PATH` upgrades to a tab socket,
`POST /shutdown {reason}` exits. It owns one Playwright persistent context
(`launchPersistentChromium`, profile in the app's data dir area
`apps/browser/profile`, so logins stick) and one `Page` per remote key
(`bin/host-pages.ts`).

- **Which Chromium**: on macOS the installed **headed** Chromium, as a
  background-only copy (`bin/background-app.ts`: the app bundle with
  `LSBackgroundOnly`, re-signed ad hoc, cached in `cache/browser-engine-app`
  per build) — no Dock icon, no Cmd+Tab, no menu bar. Headed means the GPU
  draws (Metal WebGL, GPU compositing) and sites see a real browser
  (`window.chrome`, plugins); the headless shell was flagged by bot checks
  (Google's reCAPTCHA looped). No window is ever drawn on screen: Chromium
  starts windowless (`launchPersistentChromium`'s `startupWindow: false`), ONE
  window is created **minimized** for the anchor (a blank page nobody views,
  holding the window open), and every page is a **background tab** of it
  (`newOwnPage`: `Target.createTarget {background: true}` on the browser
  session). Never Playwright's `newPage`: a foreground tab restores its
  minimized window, and re-minimizing it plays the macOS minimize animation on
  the user's desktop. `hideWindow` (on register and attach) re-minimizes what
  a page showed itself (a popup's window). Minimized, a window is in no window
  overview (Mission Control) — an off-screen position alone does not hide it
  (macOS clamps it back onto a display), and a background-only app
  cannot be hidden (`NSRunningApplication.hide` refuses). A tab the host
  makes visible paints and screencasts at full rate, front tab or not (the
  no-backgrounding flags keep the minimized window unthrottled), so a page is
  never brought to the front: `bringToFront` / `Target.activateTarget` restore the window onto
  the screen. `LSUIElement` makes Chromium abort at start — do not use it.
  Elsewhere: the headless shell.
- **Visible only while viewed**: Chromium is launched *bare*
  (`launchBarePersistentChromium`: Playwright connected over the debugging
  pipe with `noDefaults`), because Playwright's own launch emulates focus on
  every page, and a focus-emulating CDP session counts as a capturer that
  keeps the page visible — every unviewed tab kept rendering and compositing
  (measured 2026-11-29: GPU ~9% with 7 frozen pages; synthetic: 4 animated
  pages, GPU 50% → 0 unviewed, 20% → 0 frozen). `setViewed` turns focus
  emulation on at attach (before the screencast starts: a hidden page sends
  no frames) and off when its socket goes; unviewed, a page is `hidden` like
  any background tab. Downloads are the browser's own on a bare launch:
  `Browser.setDownloadBehavior` on the browser session, each file staged by
  guid in a tmp dir, then moved to `~/Downloads` (`wireDownloads`).
- **Not an automated browser**: no `--enable-automation`, Blink's
  `AutomationControlled` off — `navigator.webdriver` is false.

- **Wire** (`core/protocol.ts`, zod): one socket per *viewed* tab. First client
  message `attach {key, url, viewport}` (creates the page when the key is
  unknown); binary host messages are JPEG frames, text ones `HostEvent`s. Bump
  `ENGINE_PROTOCOL` on any change.
- **One socket per key**: a new attach sends the old one `displaced`, then
  closes it (4000 — the client's own close code, so it does not reconnect; the
  app offers "Show it here").
- **Frames are latest-wins**: a frame that would queue behind > 512 KB is held
  unacked and sent on `drain` (Chromium sends no other until the ack); the
  relay applies the same rule on its hop.
- **Frames are device pixels**: Chromium is launched with
  `--force-device-scale-factor=2` and each page's metrics override keeps the
  window's scale (`deviceScaleFactor: 0`); a 1x client's frames are scaled down
  by the screencast's `maxWidth/maxHeight`. A CDP `deviceScaleFactor` alone
  gives 1x frames in headless, and the `viewport` override that forces device
  pixels pins the captured region to the document's top (scrolled-to content
  never drawn) — do not reintroduce it.
- **1x while scrolling**: a wheel, or a frame whose scroll offset moved,
  restarts the screencast at 1x; 200 ms still, it restarts at the client's
  scale (a restart costs a few ms and sends a fresh frame). Chromium's JPEG
  encode caps the frame rate and grows with the frame's bytes: a text-dense
  page at 2x streamed at ~16 fps, at 1x at 60 fps (measured 2026-11-30).
- **Wheels fold**: a wheel arriving while the socket's last queued message is
  a wheel not dispatched yet adds its deltas to it — Chromium answers a wheel
  only once the renderer handled it (~a frame), slower than a trackpad sends.
- **Page helpers** (`bin/page-script.ts`, an init script + `exposeBinding`,
  top frame only): CSS cursor under the pointer, title + favicon (a
  MutationObserver), `<select>` popups reported as options + rect (the native
  popup is never in a frame), selection read for `copy`.
- **The UA** says `Chrome`, not `HeadlessChrome` (sites refuse that): the
  context is relaunched once with the corrected UA.
- **New tabs a page opens** never reach Chromium when they need no opener: a
  link opening a new tab (`target=_blank` without `rel=opener`, a Cmd / Shift /
  middle click) or `window.open(url, "_blank", "noopener")` is cancelled in the
  page (`bin/page-script.ts`'s `open` report — the page still sees its own
  `preventDefault`, and an untrusted click / `window.open` needs a user
  activation, as Chromium's popup blocker does) and the host opens the URL as a
  background tab (`openForPage`), announced as `popup` on the page's socket. A
  tab or window Chromium creates for a page always shows its window — a
  background tab of the minimized one included (measured 2026-11-24, Chrome
  158: `AddWebContents` shows the window whatever the disposition); no flag or
  CDP call stops it, and hidden targets need a TCP debugging port.
- **Popups** that keep an opener (`window.open` without `noopener` — sign-in
  windows talk to their opener — `rel=opener`, and any open from a frame) stay
  Chromium's: `context.on("page")` for a page the host did not open gives it a
  new key, announced as `popup` on the opener's socket — or, for `noopener`, on
  the page that last got input — and `hideWindow` minimizes its window again
  (it does show: a tab restores the window, a popup is a new normal one).
- **Downloads** go to `~/Downloads` (a free name), announced as `download`.
- **Uploads**: a `filechooser` listener makes Playwright intercept the native
  chooser (it would open off-screen); the host sends `fileChooser {multiple,
  accept}` (resent on attach while pending). The client answers `files [...]`
  (`[]` = cancel) and streams each file's bytes as binary messages of at most
  `UPLOAD_CHUNK_BYTES`, each acked by `upload {received, total}` — the client's
  flow control. `bin/host-uploads.ts` writes them to
  `cache/browser-engine-uploads/<page dir>/` and calls `setFiles(paths)`; the
  files stay while the page lives (Chromium reads a picked `File` lazily) and
  are removed with it, and the dir is emptied when a host starts.

## Lifecycle

- A page with no socket: hidden at once (no frames, no compositing), frozen
  after 60 s (`Debugger.pause`: a hidden page's JavaScript still runs, and
  headless pages are always "visible" and rasterize on the CPU), closed after
  30 min. Attach
  thaws it and clears both deadlines. `close` closes it now.
- The host starts Chromium on the first attach, or at once when a lease is
  taken.
- The host exits 30 min after it has no page, no socket and no lease, on
  `/shutdown`, or on SIGTERM/INT/HUP — closing the context (flushing the
  profile) and writing an `exited` status.
- **Leases** (`HOLD_PATH`, `shared/host-files.ts`): a socket that says
  nothing. While one is open the host never idles out and keeps its browser
  started (relaunched if it crashes). Counted as `holders` in `status.json`,
  apart from tab `sockets`. Main's backend holds one while the **Keep the
  browser engine running** setting (`core/config.ts`, off by default) is on
  (`machine/internal/resident.ts`): taken by a `host` warm-up at main's boot
  and when the setting turns on, taken again on the next host when the host
  goes, dropped when it turns off or the backend shuts down. A lease that
  never opened is reported, not retried. Costs an estimated ~0.5 GB with no page
  open (from the per-process RSS measured 2026-11-27).
- One-shot deadlines and file watchers; nothing polls.

## The backend half (`machine/`)

`wsRoutes[ENGINE_WS_PATH]` = `machine/internal/relay.ts`: per client socket,
`ensureHost()` then a `ws+unix://` socket to the host; bytes pass through
(binary stays binary), client messages are buffered until the host socket
opens, each side closes the other. No host to reach → one `error` event and a
1013 close (the client's reconnect retries).

`ensureHost()` (`machine/internal/host-client.ts`): refused in a release;
Chromium via `readyNow` (not installed → `requestDep` and an error saying it is
installing); the host bundled (`infra/spawn/daemon/bundle`: `cache/browser-engine-bundles/<hash>.bundle`,
Playwright external, Chromium sealed) and `defineDaemon(...).launchDetached`
`bun <bundle>/…/bin/host.js --launched-by <namespace> --code-id <id>` holding
the bundle for life — never from the checkout (main's is a slot a later build
rewrites); waits on the status file (`defineFileWatcher`). A running host
with this checkout's `codeId` (hash of `bin/` + `shared/` + `core/`, computed
by the backend and passed in — a bundle has no source) and protocol is used:
a push that does not touch the engine keeps every tab, even when the bundle
would differ. Otherwise **main**, or the namespace that launched it (a
worktree iterating on the engine), replaces it (`/shutdown`, then relaunch —
open tabs reload into fresh pages); any other backend uses a same-protocol
host and refuses another protocol.

Files: `services/browser-engine/` (`data-dirs`) — `host.sock`, `host.pid`,
`host.lock`, `status.json`; `cache/browser-engine-bundles/` — the host's code; `cache/browser-engine-uploads/` — uploaded files.

## Not yet

Audio; native context menu; `<select>` / cursor inside iframes; files dragged
straight onto the page canvas; agents attaching to the user's tabs.

<!-- AUTOGENERATED:BEGIN — do not edit; regenerated by `./equin build` -->

## Plugin reference

- Description: Registers the browser engine's settings (Keep the browser engine running), so they appear in Settings → Config. Registers the browser engine's settings (Keep the browser engine running) for Settings → Config; main's backend reads them in the machine half.
- Web:
  - Contributes: `ConfigV2.WebRegister` "config"
  - Uses: `config_v2.ConfigV2`
- Server:
  - Contributes: `ConfigV2.Register` "config"
  - Uses: `config_v2.ConfigV2`
- Core:
  - Uses:
    - `config_v2.defineConfig`
    - `fields/bool/config.boolField`
  - Exports (types):
    - `ClientMessage`
    - `EngineViewport`
    - `HostEvent`
    - `PageState`
  - Exports (values):
    - `browserEngineConfig`
    - `ClientMessageSchema`
    - `ENGINE_PROTOCOL`
    - `ENGINE_WS_PATH`
    - `HostEventSchema`
    - `PageStateSchema`
    - `UPLOAD_CHUNK_BYTES`
- Cross-plugin:
  - Imported by: `apps/browser/webview`
- Exemptions:
  - Exempts itself from:
    - `no-raw-websocket` — `machine/internal/relay.ts`, `machine/internal/resident.ts` (sanctioned)
    - `boundaries/no-platform-api` — `shared/code-id.ts` (sanctioned)
    - `scroll-safety/no-scrolling-focus` — `bin/page-script.ts` (sanctioned)
    - `mutation-observer-safety/no-raw-mutation-observer` — `bin/page-script.ts` (sanctioned)
- Machine:
  - Register:
    - `defineDaemon('browser-engine.host')`
    - `defineFileWatcher('browser-engine.host-status')`
    - `defineWarmup('browser-engine.resident')`

<!-- AUTOGENERATED:END -->
