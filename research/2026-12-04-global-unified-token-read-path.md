# One registry, one read path for text addressed to agents

## Context

The supervisor prompt field shows `<ui-context …>` as escaped raw text instead of the chip the
editor draws. Cause: text addressed to an agent has **three renderers that drift**:

| Surface | Renderer | How tokens are found |
|---|---|---|
| Editing (prompts, descriptions, supervisor prompt) | `TextEditor` (Lexical) | the editor token registry (`text-editor/web/internal/node-extensions.ts`): inline-chip, paste-images, pasted-text, go |
| Agent messages, prompt views, supervisor prompt display | `<Markdown>` (+ `ActiveDataMarkdown` block pre-split) | active-data's `linkify` walks rendered strings **after** parsing — a `<ui-context>` is already split into raw-html nodes (escaped) or swallowed as an HTML block (dropped) |
| User messages, task descriptions, ask-user answers | `AttachmentText` → `<InlineText>` walkers (pasted-text, go, active-data, file-links) | each walker re-implements its own splitting; no markdown formatting |

No family in the editor registry declares how it reads outside Lexical, so every read surface
re-derives it, and a new family lands in the editor only.

**Goal (approved by the user):** the editor's token registry is the single source for every read
surface; every family must declare its read form; `<Markdown>` claims tokens before markdown
parsing can split them; user messages and descriptions move onto Markdown so user and agent
messages share one path; `InlineText` / `AttachmentText` go away.

## Design

### 1. The read contract (token-extension)

- `token-extension/core`: a `TokenRead<F>` type —
  `{ kind: "token"; render(fields: F, token: string): ReactNode | null }` (null = not mine, raw
  text shown — the page editor's `renderToken` precedent in
  `page/editor/web/internal/block-text-extensions.ts`) or `{ kind: "markup"; reason: string }`
  (drawn by surrounding structure; used by go's markers and pick). Type only — `InlineTokenExtension`
  stays render-free because the page editor's server registry (loaded by drizzle-kit) shares it.
- `token-extension/core/token-scan.ts`: `scanTokens(text, families)` → absolute-offset matches,
  scanning `spansLines` families over the whole text and the others per line (the editor's exact
  scan). `tokenizedSegments` is rebuilt on it, so the editor and read surfaces cannot scan
  differently.
- `createSourcedRegistry` gains a change signal (`subscribe` / `version`) so late-registering
  families (chips load with plugin tiers) re-render read surfaces.
- **The registry instance moves** from `text-editor/web/internal/node-extensions.ts` to a new
  `token-extension/web` barrel (no Lexical import), holding `{ extension, read, example }`.
  `registerNodeExtension<F>({ node: InlineTokenNode<F>, pattern, spansLines?, read, example })`
  makes `read` and `example` **required** (type error otherwise — rung 2). Text-editor reads the
  same instance; families import it directly (no re-export).
- `inlineChip({...})` also requires `example` (the chip family is a union of many chips).

### 2. Families declare their read

| Family | `read` |
|---|---|
| inline-chip | `token`: `renderInlineChip(text)` |
| paste-images (image / file) | `token`: `AttachmentThumbnail` / `AttachmentFileChip` |
| pasted-text | `token`: `PastedTextBlock` — made phrasing-safe (spans styled as block, no `div`, it sits in a `<p>`) |
| go marker, go pick | `markup` — region drawn by the active-data go tag; pick is the GFM task list |

Contract helper `token-extension/web/testing`: for a family's `example`, editor round-trip
(deserialize → serialize is identity) and `<Markdown>` renders exactly one token element, at a line
start and mid-line inside `**…**`. Every family's own test calls it.

### 3. `<Markdown>` claims tokens before parsing

New `markdown/web/internal/token-claims.ts`, wired in `markdown-renderer.tsx`:

1. **Mask at equal length.** `scanTokens(source, readable families)`; replace each match by an inert
   private-use run of the same length (U+E000 + U+E001…, newlines included), the
   `maskProtected` idea of `page/editor/core/inline-markdown.ts`. Same length ⇒ every mdast offset
   is the source offset; a multi-line pasted block becomes one run in its paragraph; nothing can be
   read as HTML / emphasis / a list.
2. **Unmask in one mdast pass** (remark plugin passed `[plugin, { source, matches }]`): a run in a
   `text` node → `inlineToken` node (custom element carrying family id + token); inside `code`,
   `inlineCode`, `html`, a link url or link children → original characters back (code stays
   verbatim with no special case).
3. **Render**: the token element re-matches its token and calls the family's `read.render`, wrapped
   in `copiesAsText(token)` + error boundary; `null` → raw text.
4. `untrusted` skips masking (a stranger's text claims nothing; `UntrustedImg` still wins).
5. Memo key of the ReactMarkdown element includes the registry `version`.
6. New props: `breaks` (mdast pass: `\n` in text → `break`; for user-authored text) and
   `sourceOffsets` (rehype pass stamping `data-vstart` on text runs equal to their source slice and
   on tokens — replaces `AttachmentText`'s offsets for `DescriptionView`'s drag-select-to-edit).

Markdown web → token-extension web is allowed by the boundary `folders` table; no cycle, no Lexical
in the markdown chunk.

### 4. Active-data

- `markdown-enhancer.tsx`: drop `transform: linkify` (tokens are claimed at parse). Keep the
  `inlineCode` handler (agents backtick ids; it also drives `ActiveDataCodeChain`), reading the same
  registry.
- `<go>` in a **user** message must stay an echo, not the clickable offer — the difference is who
  wrote it, not the syntax. `ActiveData.Tag` gains an optional `echo` component (go: `GoEcho`);
  `ActiveDataMarkdown` gains `voice: "agent" | "user"`; with `"user"` only tags that have an `echo`
  are extracted (block and inline), others stay text.
- `segment-active-data.ts` masks registered `spansLines` tokens too, so a pasted agent reply keeps
  its `<go>` as text (today only guaranteed by walker stage order).
- `GoEcho` / `GoItemText` move from `InlineText` to `<Markdown inline breaks>`.

### 5. Consumers

- `user-message.tsx` `UserMessageText` → `<ActiveDataMarkdown voice="user" breaks>`; drop
  `whitespace-pre-wrap`; keep the raw toggle. Covers the transcript user row, pending turn,
  agent thread, decision notes. Hold the pending turn on `useMarkdownLoaded()` (lazy chunk renders
  nothing until loaded).
- `description-view.tsx` → `<Markdown breaks sourceOffsets>`; `domSelectionToValueRange` unchanged.
- `ask-user-question/answered-view.tsx` → `<Markdown breaks>`; proposals, prototype-detail,
  claude-cli-call-detail → `<Markdown inline>`.
- Supervisor prompt (`supervisor-roles/.../inline-fields.tsx`) and every `<Markdown>` prompt view
  (agent tool, send-message, message_agent, add_task / edit_task, workflow node, teammate, subagent
  report, decisions, triage) are fixed with no change.

### 6. Deletions

- `primitives/inline-text` plugin (InlineText, InlineTextWalkerSlot) and its four walkers
  (pasted-text, go, active-data `inline-walker.tsx`, markdown-extensions' file-links walker — the
  file-links markdown enhancer stays).
- `AttachmentText`; `splitAttachmentRefs` if no other reader.
- `img-enhancer.tsx`'s `/api/attachments/` branch (unreachable: claimed tokens never reach `img`).
- Docs: markdown, token-extension, inline-chip, active-data, text-editor CLAUDE.md updated; the
  "two hosts" wording in inline-chip becomes "editor + Markdown read the one registry".

## Visible changes (accepted with the unification)

- User messages and task descriptions get markdown formatting (`#`, lists, `**`, indentation);
  single newlines kept by `breaks`. ASCII art loses alignment; the raw toggle covers user messages.
- Attachment images draw as `AttachmentThumbnail` everywhere (today a bare `<img>` outside a
  worktree scope); an agent-written `[name](/api/attachments/id)` becomes a file chip.
- `<ui-context>` renders as a chip in every Markdown surface.

## Out of scope (follow-up task)

The page editor's parallel `BlockTextExtension` registry ("document" surface) keeps its own
`renderToken`; it adopts `TokenRead` here but merging the two registries is a separate task.

## Verification

- Unit: `token-claims` tests (ui-context inline, on its own line, multi-line; pasted block with
  blank lines mid-line; tokens in code spans/fences/link text stay raw; `breaks`; `sourceOffsets`
  offsets equal source; untrusted claims nothing); `scanTokens` vs editor `tokenizedSegments`;
  each family's contract test; go `voice` tests (user `<go>` → echo, agent → offer).
- `./equin test` on markdown, token-extension, inline-chip, paste-images, pasted-text, active-data,
  go, user-message, task-description; `./equin check` type-check + boundary-rules.
- `./equin build`, then on this build: supervisor role prompt with a `<ui-context>` (chip),
  a conversation with a user message holding a ui-context, pasted text, an image and a `<go>` pick,
  an agent message quoting a ui-context; task description drag-select opens editor at the
  selection. `register_before_after` for the supervisor pane, transcript user row, task
  description.
