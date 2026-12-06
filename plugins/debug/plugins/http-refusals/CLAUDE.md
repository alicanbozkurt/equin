# http-refusals

Counts every 4xx the serving backend answers, and reports the ones that are new
or unusual for their endpoint compared with its own last 7 days. Stage 0 of
[declared refusals](../../../../research/2026-11-26-infra-declared-refusals.md)
plus D34's report (dec-1795653741-3fiwgb); stages 1–3 (per-endpoint `refuses`
lists) were dropped.

## The counter

- `http-router`'s `onRefused` hands each 4xx answer (matched route key, or
  `null` when no route matched, and the request) to `recordRefusal`, wired by
  server-core's `bin/serve.ts`. Only the serving backend records; central and
  browser hosts do not.
- One line per 4xx in the `http-refusals` channel:
  `~/.equin/worktrees/<wt>/logs/http-refusals.jsonl`, each line's `line` a
  JSON `RefusalLine` (core): `{ route, method, path, status, message,
  bodyError?, caller? }` (`message`: the body's first 300 characters, read
  from a clone that is then cancelled; `bodyError` when the body could not be
  read; `caller`: the gateway's principal and, for the owner, `browser` /
  `tool` / `unknown` — lines before 2026-12-06 have none). Bounded by the
  channel sink's rotation.

Counts per route and status:

```bash
jq -r '.line | fromjson | "\(.status) \(.route // ("(unmatched) " + .method + " " + .path))"' \
  ~/.equin/worktrees/<wt>/logs/http-refusals.jsonl | sort | uniq -c | sort -rn
```

## Unusual refusals

`recordRefusal` emits every line on `refusalObservations` (an observation
sink) as it is answered; the watch, child plugin
[`unusual`](plugins/unusual/server/index.ts), subscribes at `onReady` —
event-driven, no schedule. It is a child so the reports engine and the tables
stay out of compositions that only log (this plugin is imported by
server-core's `bin/serve.ts`, so it is in every one). It files an
`unusual-refusal` report (source `server-refusal-watch`, fingerprint = the
key) when:

- **Key** (`refusalKeyOf`, core): status + route + the kind its body names.
  - Route: the matched route key; for the live-state read
    (`GET /api/resources/:key`) the resource read (each resource is its own
    endpoint behind one route); unmatched: `GET (unmatched) /api/mcp` (the
    path's first two segments). The path is the caller's to choose, so only
    the OWNER's requests key on it: a visitor's or stranger's resource read
    or unmatched path counts under the route alone (`GET (unmatched)`), or a
    scanner would mint a key and a report per path.
  - Kind: `reason` / `error` and `code` of a JSON body (`refused/missing`,
    `agent-write-refused`, JSON-RPC `-32000`, `Validation failed`), read from
    the text because the excerpt may be cut. A kind is a name: a value with a
    digit or over 40 characters is not one (no key per id), and `code` is read
    before the first `[` only. A plain-text body has none.
- **New**: the key had no refusal in the last 7 days. For a named kind, also
  none of that status and kind on ANY route: a named refusal the backend
  already gives elsewhere is a known deliberate one reaching another route
  (main's agent-write 403 on each write route an agent's page touches).
- **Unusual**: the key's refusals in the last hour reach
  `max(20, 4 × its normal busy hour)`, the normal busy hour being the 95th
  percentile of its hourly counts over the 7 days before the hour the window
  starts in, hours with none counted as 0 over the hours this database was
  counting. A past storm of up to 5% of those hours (8 of a week) does not
  raise the bar for its recurrence; a burst is never its own baseline.
- **One report per key per episode**: a finding opens an episode that lasts
  until the key has been neither new nor unusual for an hour. A later episode
  is a new occurrence of the same report.
- **Warm-up**: nothing is reported until the database has counted for 24 h
  (from its oldest key's first refusal). A fork starts empty (its tables are
  excluded from forks): main's agent traffic is not a worktree's normal.
- **No allowlist.** Deliberate refusals stay quiet by being part of the
  baseline.

The rule is pure (`core/internal/rule.ts`, `RefusalWatch` in
`core/internal/watch.ts`); the watch only gives it a memory —
`http_refusal_keys` (key, first/last seen, episode; 400 days, the oldest
first refusal being when counting began) and `http_refusal_hours` (count per
key and UTC hour, written as increments; 8 days), hydrated at the first
refusal after boot and written back per coalesced batch. Findings are filed
before the counts are written; a failed write is retried with the next batch.
The last-hour window is in memory (a restart starts it empty), and so are a
report's samples (the key's last 5 refusals in this process). Refusals
answered before `onReady` are logged, not judged.

Replay any worktree's log through the same rule (read-only):

```bash
./equin run plugins/debug/plugins/http-refusals/scripts/replay.ts [worktree]   # default: main
```

### Blind spots

- **A refusal that has always been there at a steady rate** is the baseline
  and is never reported — e.g. agents' MCP clients on protocol 2026-07-28
  (400 on `POST /api/mcp/:conversationId` and the 404 fallback), present from
  the counter's first line.
- **A real problem sharing its key with a deliberate one**: website paths
  (`/about/tips`) looked up as files answer the same
  `422 files.computer.stat [refused/missing]` as deleted worktrees' paths.
- **A named kind spreading to a new route** is not new (see above); a surge
  on that route is still unusual.
- **Not counted at all**: WebSocket upgrade refusals (`gate.refuseUpgrade`,
  a socket's own refusals), central's routes (central-core's router has no
  `onRefused`), and 4xx the gateway answers itself (non-owner `/gateway/*`,
  anonymous upgrades, the namespace 404 / `central-route-unknown`). Each
  needs its own counter in that process; none is wired yet.

<!-- AUTOGENERATED:BEGIN — do not edit; regenerated by `./equin build` -->

## Plugin reference

- Description: Records every 4xx the serving backend answers into the http-refusals log channel (route key, method, path, status, body excerpt, caller) and hands each to refusalObservations, which the unusual-refusals watch (plugins/unusual) subscribes to.
- Server:
  - Uses: `primitives/log-channels.defineLogSink`
  - Exports (types): `RefusalObservation`
  - Exports (values):
    - `recordRefusal`
    - `refusalObservations`
- Core:
  - Uses: `network/live/resource-protocol.RESOURCE_HTTP_ROUTE`
  - Exports (types):
    - `JudgeInput`
    - `JudgeResult`
    - `Observation`
    - `RefusalCaller`
    - `RefusalFinding`
    - `RefusalKey`
    - `RefusalLine`
    - `RefusalSample`
    - `UnusualRefusalPayload`
    - `WatchChanges`
    - `WatchedHour`
    - `WatchedKey`
  - Exports (values):
    - `baselineSpan`
    - `BUSY_HOUR_QUANTILE`
    - `coveredHours`
    - `EPISODE_QUIET_MS`
    - `hourOf`
    - `judgeRefusal`
    - `LOOKBACK_MS`
    - `normalBusyHour`
    - `RecentWindow`
    - `RefusalCallerSchema`
    - `refusalKeyOf`
    - `refusalKindKey`
    - `refusalKindOf`
    - `RefusalLineSchema`
    - `refusalRouteOf`
    - `RefusalWatch`
    - `SAMPLE_LINES`
    - `UNUSUAL_FLOOR`
    - `UNUSUAL_RATIO`
    - `UNUSUAL_REFUSAL_KIND`
    - `UNUSUAL_REFUSAL_RULE`
    - `unusualRefusalMessage`
    - `UnusualRefusalPayloadSchema`
    - `unusualThreshold`
    - `WARMUP_MS`
    - `WINDOW_MS`
- Cross-plugin:
  - Imported by: `debug/http-refusals/unusual`
- Sub-plugins:
  - **`unusual`** — The unusual-refusals watch: judges every refusal http-refusals records against this database's last 7 days and files an unusual-refusal report when a key (route, status and the kind its body names)…

<!-- AUTOGENERATED:END -->
