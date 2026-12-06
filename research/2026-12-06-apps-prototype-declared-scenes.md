# Prototypes: declared scenes

## Context

An agent wrote `proto-1795656296-rtsmk5#m=q6&reply=all` five times in a reply
(Bcc warning, mailing list, no-reply sender, …). Each rendered as the same
**Mail** chip followed by dead text: the chip grammar knows only option picks
(`proto-…?name=value`, `files/core/variant.ts`), so all five chips opened the
prototype in its default state.

The `#…` is a different axis from a variant:

- a **variant** (`?option=value`) picks a *design* — declared in `<head>`,
  known to the app (pills, frames, shared picks, checked by the server);
- a **scene** (`#…`) picks a *state of one design* — which screen is open, which
  composer, which popover. Today it is each prototype's private convention
  (the Mail prototype documents ~15 hash keys in a JS comment), unknown to the
  app, unchecked, unlinkable.

Outcome: a prototype **declares named scenes** in `<head>`, the same way it
declares options. The app never interprets a scene's fragment — the prototype
restores its own state from `location.hash`, so "double-click in Finder still
works" holds — it only names, lists, checks and links them.

## The contract

```html
<meta name="prototype-scene" content="#m=q6&reply=all&bcc=1"
      data-name="bcc-warning" data-title="Reply all, Bcc row open" />
<meta name="prototype-scene" content="#m=q5&reply=list" data-name="mailing-list" />
<meta name="prototype-scene" content="#compose=1" data-name="compose" data-title="New message" />
```

- Separate fields, no mini-language (decided: `<meta>` like every other
  prototype metadata — `data-*` is valid on any element; `<meta name>`
  requires `content`, which holds the fragment):
  - `content` — the fragment, **with** its `#`, no whitespace.
  - `data-name` — the stable id chips and the pane URL use. Grammar = option
    names (`NAME_RE`, `/^[a-z][a-z0-9-]*$/`). Not `id`: element ids are
    fragment targets of the page itself.
  - `data-title` — optional human label, any text (falls back to
    `humanizeToken(name)`).
- Values come decoded once by `scanHtml`, so `&amp;` / `&` both work.
- Problems (on the card / canvas banner, never a push failure): missing or
  bad `data-name`, a `content` that is not `#` + non-empty fragment, a name
  declared twice (first wins — same wording as `foldOptions`).
- `prototype-option` keeps its own `content` grammar (a homogeneous value
  list); unchanged.
- No scene = the page as it loads (the "start"), never a declared name.
- The page reads its hash **once at load** (as Mail does). Switching scenes
  reloads the frame; a prototype need not listen to `hashchange`.

## Written in text: the chip

`proto-…#bcc-warning`, combinable with picks: `proto-…?scheme=light#bcc-warning`.

- `plugins/apps/plugins/prototypes/plugins/files/core/variant.ts`: add
  `SCENE_SUFFIX_PATTERN` (`#[a-z][a-z0-9-]*`) and export one
  `PROTOTYPE_QUALIFIER_PATTERN = (?:VARIANT_QUERY)?(?:SCENE)?` (non-empty), plus
  `parsePrototypeQualifier(written) → { picks, scene? }` replacing the
  `parseVariantQuery` call sites in the chip. A colour pick `accent=#10b981`
  stays unambiguous: a scene `#` only follows the id or a complete pair.
- `plugins/active-data/plugins/prototype/web/index.ts` and `server/index.ts`:
  pass the new qualifier pattern (`id-chip-pattern.ts` composes it unchanged).
- `active-data/prototype/web/internal/presenter.ts`:
  `usePrototypeVariantPane` → `usePrototypeQualifiedPane`, adding
  `scene` to the `paneTarget` params; the label appends the scene's
  title (read from the live meta; the name humanized while pending).
- A raw undeclared fragment (`proto-…#m=q6&reply=all`) is **not** a chip
  qualifier: it keeps rendering as today (chip + text). Only declared names
  link — that is what makes links checkable. Old messages are unchanged.

## The canvas

- `shell/core/routes.ts`: `segment: "proto/:name;variant;scene"` (multi-key
  routes exist: `sonata/library/core/player-route.ts`). `;scene=` is frame A's
  scene, written/followed exactly like `;variant=` (`prototype-detail.tsx`,
  `canvas/web/context.tsx` `followUrl` / `dispatch` / `openCanvasInApp`).
- `canvas/web/internal/canvas-model.ts`: `PrototypeFrame` gains
  `scene?: string`. Every frame holds its own (scenes are not saved — unlike
  picks there is no shared record); spread / keep-only copy it.
- `useFrameSrc` (`context.tsx`): resolve the frame's scene against
  `documentScenes(meta, frame.version)` (mirrors `documentOptions`: a recorded
  version's own declaration) and append `#<fragment>` to the ready content
  URL. The URL change is the reload (`PrototypeFrame`'s `docKey` mounts the new
  document behind the old one — flicker-free, already there).
- **Checked:** a scene name the document does not declare (stale link, a
  version before the scene existed) shows a frame notice "No scene
  `bcc-warning` in this version" over the start page — the client-side twin of
  the server's 400 for an undeclared pick (the server never sees a fragment).
- **Scene pill** (`canvas/web/components/frame-box.tsx`, `PrototypeShows`):
  a new `ScenePill` beside `OptionsChip`, same chrome (`frameChipsTheme`,
  `ControlSizeProvider sm`, `narrow`), hidden when the document declares none.
  Popover: "Start" + each scene (its title, its name). Picking sets the frame's
  scene (frame A → the URL key).
- Present (`present/web/internal/routes.ts`): a `;scene` key so "Open in a new
  tab" / Full screen show the frame's scene; `present-stage.tsx` appends the
  fragment the same way.

## Data

- `files/core/option-source.ts` `readPrototypeEntry`: a `prototype-scene`
  branch collecting each tag's raw attributes
  (`sceneSource: { name?, content?, title? }[]`).
- New `files/core/scenes.ts`: `foldScenes(source) → { scenes, problems }`
  (attribute checks, no string grammar), `PrototypeSceneSchema { name,
  fragment, title? }`, `sceneLabel`. Pure, `scenes.test.ts`.
- `PrototypeMetaSchema.scenes` and `PrototypeVersionSchema.scenes`
  (`wholeList`, reason: hand-written lines). Filled in `shared/list-metas.ts`
  `metaOf` and in the version readers (`machine/internal/history/store.ts`
  `readVersionOptions` → reads the entry once for both;
  `snapshot-history/server/internal/snapshot-store.ts`).
- `validate.ts`: `foldScenes(...).problems` beside the options problems.

## Agents' side

- `files/cli/options.ts` (`prototype options <id>`): a **Scenes** section —
  each name, title, the chip spelling (`proto-…#name`) and the document
  URL with the fragment (`prototypeDocumentUrlFormatter` + `#…`), screenshot-able
  with `screenshot.ts --url`.
- `prototypes/CLAUDE.md`: a `## Scenes` section (contract, "read the hash once
  at load", scenes vs options), and the chip bullet in "Creating one" names
  `proto-…#scene`. `_template/index.html`: a commented `prototype-scene` example
  next to the options one. `files/CLAUDE.md`: the scenes field + fix the stale
  `--path` mention.

## Out of scope (follow-ups)

- One thumbnail per scene (thumbnails render `file://…/index.html` defaults).
- Writing the frame's current hash back as "save as scene".

## Migration of existing prototypes

**After the implementation is built and verified**, every one of the 25
hash-reading prototypes (the audit table below, sub-page ones excluded) gets
its scenes declared: one agent per prototype or small group, in parallel, as
many as needed (the authoring contract forbids reading siblings, so a family
like Mist is one agent per folder). Each agent: reads `prototypes/CLAUDE.md`
§ Scenes, declares the meaningful scenes (`<meta>` lines), adds a visible
error where a scene's key is an unknown mock id, screenshots every scene
through `prototype options`' document URLs, and the turn's checkpoint records
it as a version. Prototype files are host-global and outside git, so this
needs no push; it starts once the feature is on the build that serves them.

Scenes carry **a fragment only**, never picks (decided): a link combines the
two axes.

### Audit (216 prototypes)

27 have URL-openable state: 25 read `location.hash`, 2 keep it in a sub-page's
query. 189 have none. No doc or research file ever wrote `proto-…#`: every hash
scheme was invented separately, five grammars (`k=v&…`, `#/page/anchor`,
`#a/b`, a bare mock id, a regex).

| Prototype(s) | Hash | ~Scenes |
|---|---|---|
| Mail `rtsmk5` | `k=v&…`, ~20 keys | 12 |
| Website `gqju`, `z2i0h7`, `yz7pyv`; Tips `dneup6` | `#/page[/anchor]` | 8–9 each |
| Job Queue `4n8a7y`, Deploy `uvir4e`, New app journey `6x6y`, Prototypes rethought `wtfo` | keys / `view/tab` / step | ~6 each |
| Dashboard `euqp`, New app `yksedx` | tab / path | 3–4 |
| Mist family (`ldt6`, `1sxtk3`, `8qy5tc`, `p6ydaf`, `8cpct1`), Places ×3, Casino, Chord, Bridge, Megastructure, Isle | a mock id / one still | 1–3 each |
| Getting started, Infra iceberg, Game world | a sub-page's `?query` | out of scope |

Per-prototype scene proposals are the audit's; each migration agent re-reads
its own prototype's code and verifies every scene renders (screenshot) before
declaring it.

### What the audit changed in the contract

- **A scene must render visibly wrong when its fragment can't be restored.**
  Mock ids fall back silently today (an unknown Mist row opens `w2`, Mail
  ignores an unknown `m`), and the app can't check a fragment's content. The
  contract says so; the migration adds the missing error where a scene's key
  is an id.
- **A scene states every key it depends on** — localStorage fallbacks (Mail's
  compose mode, Casino's last figure) otherwise leak the last session into it.
- **Scenes are entry states, not "where am I".** Several prototypes rewrite
  the hash as you navigate; the pill shows the scene the frame was *opened*
  on, never one read back.
- **Scenes vs options:** an option is a design alternative worth comparing
  side by side; a scene is a place in one design. States already declared as
  options (Deploy `state`, DataView `dv-state`) stay options; a link combines
  both (`proto-…?state=failed#deployments`).
- The `wtfo` prototype has an *option* named `scene`; its migration renames it
  (e.g. `layout`), so its canvas does not show two "Scene" controls.
- Out: a "freeze for screenshots" flag (Mail `freeze`, Isle `#t`) — a real
  recurring need, its own follow-up.

## Verification

- `./equin test` on `files/core` (scenes parse/fold, qualifier pattern incl.
  `?accent=#10b981#bcc`), `active-data/id-chip` (pattern + split), canvas model.
- Build; on the Mail prototype after migration: a conversation message with
  `proto-…#bcc-warning` and `proto-…?scheme=light#bcc-warning` — chip label,
  click opens the canvas with frame A on the scene (screenshot), Scene pill
  switches scenes, an undeclared `#nope` shows the notice, an older version
  shows it too, Open in a new tab keeps the scene. `prototype options <id>`
  lists the scenes; their document URLs render the scene via `screenshot.ts --url`.
- `register_before_after` for the chip + pill.
