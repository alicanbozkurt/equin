# Endpoint refusals: handlers return named refusals, call sites say which they expect

Task: task-1796593549-4nj2vo (decision D34, dec-1795653741-3fiwgb, the user's
amendment to option D). Follows D33 (dec-1795652368-ensz3z) and
`research/2026-11-26-infra-declared-refusals.md` (stage 0, the `http-refusals`
counter; stages 1–3 dropped).

Status: **design for review. Nothing is built.**

## The proposal under review (the user's)

- Handlers return refusals as named kinds, not thrown 4xx:
  `return ctx.refuse("not-found", {...})`. The framework maps the kind to the
  HTTP status.
- Each endpoint's refusal union is inferred from its handler's return type. No
  hand-written list. Shared helpers return the same values.
- A call expects success by default. A call site that expects a refusal says
  so: `api.x(...).allowing("not-found")` → `T | Refused<"not-found">`.
  Allowing a kind the endpoint never returns is a type error.
- A refusal the call site did not allow is reported: subject = route, kind,
  call site.
- Outside callers (webhooks, MCP clients, visitors) stay covered by the
  counter and the new-pattern report (task-1796593539-02bntk).
- Migration is gradual, with no big-bang change.

## 1. Check against the real cases

Data: main's `~/.equin/worktrees/singularity/logs/http-refusals.jsonl`
(11-26 → 12-06), and the code each line points at.

| # | Case | Who calls | Our code? | Would `.allowing` flag it? | Would A (stages 1–3) flag it? |
|---|---|---|---|---|---|
| 1 | 422 `files.computer.stat` "No such file or folder: `/about/tips`" (also `/about`, `/tips`, `/mail`, `/demo`, …) | `active-data/folder-link`'s `useFolderClaim`: a backticked `` `/about/tips` `` in agent prose looks like a rooted folder path, so the chip stats it with `useLive(computerFileStat)` | ours, but a **live read**, not an endpoint | **No.** Reads are outside the design: endpoints are writes only, reads are live values. Even if reads were covered, this caller expects `missing` on purpose ("every refusal is a settled decline"), so it would allow it. The bug is that it asks at all. | **No.** The live value already declares `refusals: ["missing", …]`, which is A's model, and the refusal was declared. |
| 2 | 400 `POST /api/mcp/:conversationId` "Unsupported protocol version: 2026-07-28" (1,282 lines), then 404 on the unmatched `GET /api/mcp/conv-…` | Claude Code's MCP client, in every agent session. The 400 comes from the MCP SDK transport inside our raw handler. | **outside** | **No.** No call site of ours. | **Maybe** for the 400: a raw handler's hand-built 4xx is runtime-asserted against `refuses`, but the MCP route would likely have declared 400 (the SDK answers 400 to any malformed JSON-RPC). **No** for the 404: no route matched, so there is no declaration to check it against. |
| 3 | 401 `POST /api/github-events/deliveries` "signature does not match any forwarder's secret" (3) | the `gh webhook forward` daemon we spawn per repo, signing with a secret minted per start | **outside** (our config) | **No.** No call site of ours. | **No.** 401 is the route's deliberate answer to an unsigned or forged delivery, so it would be declared. |
| 4 | 415 `GET /api/mail/image/:sig` "not an image: application/json" (1), plus octet-stream ×19, text/html ×4, no type ×3 | the browser loading `<img src="/api/mail/image/…">` in a mail body. The sender's image host answered with something other than an image. | our HTML, but **no call site**: a URL handed to an element | **No.** An asset URL has no call to put `.allowing` on. | **No.** The 415 is a deliberate refusal, so it would be declared. |
| 5 | 404 "no recording … is being uploaded here" on every chunk and the finish after 12:50:46 UTC 11-25 (recording df861715, fixed in 2bbac5eb25f) | the recorder's relay page (`browser-extension/recorder/web/components/relay-page.tsx`) calling `fetchEndpoint(appendTabRecordingChunk)` / `finishTabRecording` | **ours** | **Yes.** The relay did not allow `not-found`, so the refusal would have been reported when the response arrived, before the relay's own catch passed the error back to the extension. That catch is why nothing reached Reports. Subject: `POST …/chunk · not-found · recorder relay`. | **No.** The handler threw the 404 on purpose for an unknown id (the in-memory upload `Map` was emptied by the backend restart). Under A its author declares `404: "unknown recording"`, and the declared 404 stays silent. |

**Result.** `.allowing` catches 1 of 5: the recorder, the case that started
D33. A catches 0, or 1 if the MCP route left 400 undeclared. Neither catches
the four D34 cases, which agrees with the user's reading: in each one the
refusal is deliberate. Three of the four come from outside callers. The
fourth (case 1) has an internal caller that rightly expects the refusal.

Cases 1–4 are covered by the counter, read by hand, and by the 7-day
new-pattern report. The new-pattern report would have caught case 5 as well,
as a new 404 on a route, but it names no caller. It also goes quiet once a
failure is steady: had recordings kept breaking after every deploy, the 404
would have become part of the normal level.

**What the design adds that nothing else gives:** a refusal that our own code
gets and then swallows (a relay, a background loop, a `void` send, a generic
catch, a mutation's toast) is reported against the call that did not expect
it, even when it is steady. Today only an `EndpointError` that escapes
unhandled is reported, and only as a bare message.

**What it can't see:** outside callers (2, 3), live reads (1), URLs loaded by
elements (4), and a caller that expects a refusal it should never have caused
(1).

Side findings for the D34 fix tasks (not part of this design):
- Fix 1 (task-1796593519-e7mn6c): the same recognizer makes 2–3× more 422s on
  worktree-relative non-paths, such as `` `origin/main` `` (275 lines) and
  `` `@equin/pg-client` `` (259), resolved against an agent's worktree.
- Fix 4 (task-1796593531-eevgse): 19 of the 27 415s are
  `application/octet-stream`. These are likely real images served with a
  generic type, which magic-byte sniffing would accept.

## 2. Today's mechanics (what the design changes)

- Contract: `defineEndpoint` in a plugin's `core/` (480 declarations). Every
  `GET` is a read marker, and all server reads are live values, so **endpoints
  are writes plus GET assets**.
- Handler: `implement(def, handler)` / `implementMachine` / `implementCentral`
  in `server/` / `machine/` / `central/`. `EndpointHandler` returns
  `JsonCompat<TResponse>`. `endpointHandler`'s catch turns `HttpError(status,
  msg)` into `new Response(msg, { status })`. Raw handlers
  (`rawEndpointHandler`, `machineHandler`) build their own `Response`.
- Throw sites: 450 `new HttpError(` (274 single-line 4xx literals: 404 ×143,
  400 ×94, 409 ×29, 413 ×5, 403 ×2, 422 ×1; the rest multi-line or 5xx), plus
  109 hand-built `status: 4xx`. About a third of them are in shared helpers
  (the 2026-11-26 count: 144 in 47 helper-only files).
- Client: `fetchEndpoint` (230 calls), `useEndpointMutation` (195),
  `callEndpoint` (36, off the page). A non-2xx throws
  `EndpointError(status, body)`. `endpointErrorSink` → `reports/endpoint-errors`
  files only 5xx and schema-validation 400s. An `EndpointError` that escapes
  unhandled is reported by the crash collector. `useEndpointMutation` toasts
  unhandled errors.
- Live reads already have named refusals: `liveValue` / `liveCollection`
  declare `refusals: [...]` (87 declarations), the loader throws
  `v.refuse(code, msg)` (422 `{ reason: "refused", code }`), the reader's error
  arm is `kind: "refused"` with a typed `code`, and it is never reported. That
  is A's model (a hand-written list) applied to reads.

## 3. Design

### 3.1 Refusal values (core, `infra/endpoints/core`)

```ts
export type RefusalKind =
  | "invalid"          // 400 — well-formed by the schema, refused by the domain
  | "unauthenticated"  // 401
  | "denied"           // 403
  | "not-found"        // 404
  | "conflict"         // 409
  | "gone"             // 410
  | "too-large"        // 413
  | "unsupported-type" // 415
  | "rate-limited";    // 429

export const REFUSAL_STATUS = { invalid: 400, … } as const satisfies Record<RefusalKind, number>;

declare const refusedBrand: unique symbol;
export interface Refused<K extends RefusalKind = RefusalKind, D = undefined> {
  readonly [refusedBrand]: true;
  readonly kind: K;
  readonly message: string;
  readonly data: D;          // JSON; typed per site, inferred
}
export function refuse<K extends RefusalKind, D = undefined>(kind: K, message: string, data?: D): Refused<K, D>;
export function isRefused(x: unknown): x is Refused;
```

- **The kind vocabulary is closed** and each kind maps to one fixed status, so
  "the framework maps the kind to the status" is a table, not something each
  plugin declares. A domain detail goes in `message` / `data`. (Open
  question 2: domain sub-kinds.)
- `ctx.refuse` is the same function as the free `refuse`. Helpers import the
  free one and return `T | Refused<…>`. That is the api-design rule already
  ("maps to an HTTP status: return the union the handler translates").
- Wire: status from the table, body
  `{ reason: "refused", kind, message, data }`. That is the same envelope as
  live's refusals, with `kind` in place of `code`. The counter's log line gains
  `kind`, so the new-pattern report can group by it.

### 3.2 Handlers: the union is inferred

```ts
export type EndpointHandler<P, B, R, Q> =
  (ctx: { params: P; body: B; query: Q; req: Request; refuse: typeof refuse })
    => Promise<JsonCompat<R> | Refused<any, any>> | JsonCompat<R> | Refused<any, any>;

export type RefusalsOf<H> = Extract<Awaited<ReturnType<H>>, Refused<any, any>>;
```

A helper that refuses becomes an explicit early return. This is the main
ergonomic cost: a `throw` propagated for free, a return value does not.

```ts
const upload = await readUpload(id);           // Upload | Refused<"not-found">
if (isRefused(upload)) return upload;          // the union flows into the handler's type
```

Raw handlers take the same values: `(req, params) => Response | Refused<K, D>`,
and the wrapper builds the response. A hand-built 4xx `Response` stays legal
during migration (§3.6).

### 3.3 Getting the union to the caller: codegen, not a list

The caller imports the **contract** from `core/`. The handler lives in
`server/` / `machine/` / `central/`, which web code cannot import, so tsc
cannot read the handler's return type at a call site. Inference has to cross
that boundary once, at build:

- A build step (a TS-checker pass; type-aware lint rules already build a
  Program, e.g. `hook-value/lint`) visits every
  `implement*(def, handler)` / raw wrapper, reads `RefusalsOf<handler>`, and
  writes one generated registry in endpoints core:

  ```ts
  // infra/endpoints/core/refusals.generated.ts
  export interface EndpointRefusals {
    "POST /api/recorder/:id/chunk": { kind: "not-found"; data: undefined } | { kind: "conflict"; data: { expectedSeq: number } };
    …
  }
  ```

  It is keyed by the route literal, which `endpointExports` already requires to
  be one string. It sits with the repo's other committed `*.generated.ts`
  registries and has a merge driver.
- `RefusalOf<Def> = Def["route"] extends keyof EndpointRefusals ? EndpointRefusals[Def["route"]] : never`.
- Nobody writes a list. The cost is codegen: a kind a handler starts returning
  can be allowed only after the next build, and a kind it stops returning
  turns its `.allowing` into a tsc error at the next build. That is the
  user's "allowing a kind the endpoint never returns is a type error".

### 3.4 Call sites

```ts
await fetchEndpoint(appendChunk, { id }, bytes);                       // Promise<T>
const r = await fetchEndpoint(appendChunk, { id }, bytes).allowing("conflict");
//    ^ T | Refused<"conflict", { expectedSeq: number }>
useEndpointMutation(renameLabel, { allowing: ["invalid"] });           // mutateAsync → T | Refused<"invalid">
await callEndpoint(def, …).allowing("not-found");                      // off the page, same
```

- `allowing<K extends RefusalOf<Def>["kind"]>(...kinds: K[])`: a kind outside
  the generated union is a tsc error. On an endpoint that refuses nothing, the
  union is `never`, so nothing can be allowed.
- **The send stays eager.** `fetchEndpoint` returns a `PromiseLike` with
  `.allowing`, and the request leaves at the call as today. A lazy thenable
  would never send a `void fetchEndpoint(…)`, and order-sensitive callers
  (the recorder's chunk queue) depend on the send time. `.allowing` only sets
  how the response is read, so it must be called before the first `then`, and
  a later call throws. (Open question 3 has the plain option form.)
- An allowed refusal resolves as a `Refused` value. It is not thrown, not
  toasted and not reported.
- An **unallowed** refusal is reported (§3.5), then thrown as
  `EndpointRefusedError extends EndpointError`, so every existing
  `catch (e) { if (e instanceof EndpointError && e.status === 404) … }` keeps
  working during migration.

### 3.5 The report: subject, dedup, cost

- Filed **at the caller**, by the endpoints client, through a new
  `endpointRefusalSink` (reports registers the collector). The endpoints layer
  does not import reports, the same arrangement as `endpointErrorSink`. The
  server never reports a refusal: it cannot know whether the caller expected
  it. Outside callers stay with the counter.
- Subject and fingerprint: `route · kind · calling plugin`. The calling plugin
  comes from the call-site frame: web bundles are per-plugin content-addressed
  artifacts, so the frame's URL names the plugin, and Bun frames carry repo
  paths. The raw frame goes into the report's data. The minified line/column
  stays out of the fingerprint, which would otherwise change with every build.
  One report per (route, kind, caller plugin) then recurs as occurrences.
- Cost per call: one `new Error()` at the call to keep the call-site stack.
  Formatting is lazy, so this is about a microsecond per write. Writes are
  mostly human-paced, and a steady writer like the recorder sends 1 chunk/s, so
  the cost is negligible. Nothing extra on the server, and no extra bytes on a 2xx.

### 3.6 Coexistence with the 450 throw sites

- **Only a marked refusal (`reason: "refused"` + `kind`) can be reported.** A
  legacy `throw new HttpError(404)` answers exactly as today, is counted, and
  is never reported, because it has no kind to allow. So nothing floods when
  the primitive ships.
- The unit of migration is therefore **one refusal site** (plus, when it is a
  helper, every endpoint that returns its value). Converting a site makes its
  kind allowable and reportable. Callers that silently expected it must add
  `.allowing` in the same push, or they start reporting. The counter tells
  how often each route refuses today, so the expected report volume of a
  conversion is known before it lands.
- This refines the user's "one call site at a time": a call site can only
  allow kinds that a converted refusal site returns. Each step is still
  small, and none is big-bang.

### 3.7 Rollout and the lint

1. **Primitive**: `refuse` / `Refused` / the kind table, handler and raw
   wrapper support, the codegen registry, the client's `.allowing`, the
   report. Unit + tsc type tests (a wrong `.allowing` fails to compile, an
   unallowed refusal files one report and throws `EndpointRefusedError`, an
   allowed one resolves).
2. **First conversions, where a swallowed refusal hides a bug**: the call
   sites that catch without rethrowing. These are relays and bridges (the
   recorder relay), background loops and `void` sends, `callEndpoint` from
   backends and the CLI (36), and those of the 59 `.status === 4xx` checks that branch on one of our
   own routes (many are on third-party APIs such as Gmail). That last group is
   mechanical: each check becomes an `.allowing`. Then the routes the counter shows refusing our own callers:
   `/api/resources` is a live read and is out of scope; the remaining routes
   are few (prototypes, icons, conversations resume, attachments).
3. **By umbrella**, the largest helper sets first: page editor
   (`parse-block-data`, `page-id`, `ancestry`), tags (`tag-tree/repo`),
   code-explorer (`resolve-worktree-path`), tasks, conversations.
4. **Lint, from step 1 on**: `endpoints/no-http-error-refusal` errors on
   `new HttpError(<4xx>)` and on a raw handler's hand-built 4xx `Response`.
   Today's sites are listed in each owner's `exempt/index.ts` as debt on a
   migration task, which is the repo's inverted-exemption pattern. New code
   must use `refuse`. A per-file exemption still lets a new throw through in an
   exempted file, which is accepted.
5. **Close**: when the exemptions reach zero, `HttpError`'s `status` narrows to
   the 5xx literals (tsc, rung 2), so a thrown 4xx has no spelling. The lint is
   deleted.

## 4. Open questions

1. **Value vs. cost.** On the real data it catches 1 of 5 cases (the
   recorder). The other 4 needed the counter. The gain is a class (our code
   swallowing a refusal), not volume. Is that worth a ~450-site migration,
   even a gradual one?
2. **Closed kinds or domain kinds?** Closed (above) keeps the status mapping
   trivial, but `.allowing("not-found")` cannot tell "the upload is gone" from
   "the page is gone" when one endpoint refuses both. Alternative: a domain
   kind spelled with its class, such as `refuse("not-found:upload")`, where
   the prefix picks the status. Allowing `"not-found"` would then allow all of
   them.
3. **`.allowing` chain vs. an option.**
   `fetchEndpoint(def, p, b, { allowing: ["not-found"] })` needs no
   `PromiseLike` and no "call it before `then`" rule, and it matches
   `useEndpointMutation`'s options. The chain reads better. I lean to the
   option, for one spelling across the three clients.
4. **Codegen acceptable?** "Inferred, no hand list" across the core ⇄ server
   boundary means a build step and a committed generated registry. The
   alternative is the contract declaring kinds, which is the list the user
   rejected.
5. **Live reads.** Live already has named, typed, never-reported refusals,
   but with a hand-written `refusals: [...]` and no "expects success" default.
   Should the two vocabularies merge (live `missing` = `not-found`), and
   should a reader opt in the same way later? Case 1 says that would not have
   helped there.
6. **A cheaper variant (B′)**, with no server migration: report any 4xx our
   own `fetchEndpoint` / `callEndpoint` gets unless the call passes
   `allowing: [404]` (statuses, not kinds). It would have caught the recorder
   on day one. The counter shows only a handful of routes refusing our own
   callers, so the turn-on inventory is small. It loses the type check
   (statuses are not tied to the handler) and does not narrow `HttpError`.

## 5. Recommendation

**Build it, with three changes, and in steps:**

- Inference through a **generated route → kinds registry** (§3.3). The
  handler-return inference cannot reach the client any other way.
- **Report only marked refusals** (§3.6), so the primitive ships with no flood
  and migration goes by refusal site.
- The **option spelling** `{ allowing: [...] }` across `fetchEndpoint` /
  `useEndpointMutation` / `callEndpoint` (open question 3), unless the user
  prefers the chain. Then keep the eager-send rule.

Order: primitive + lint first, then the call sites that swallow (relays, loops,
the CLI and backends, today's 4xx branches), then umbrellas. Expect modest
yield: the real data shows one hidden bug of this class in 10 days. The cases
that pay off most (outside callers and steady volume) stay with the counter and
the new-pattern report. If that yield is too low for the migration, B′ (open
question 6) gets the recorder-class catch for a few days' work.
