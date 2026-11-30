/**
 * The status colour vocabulary: what a status MEANS, never which colour it
 * wears. Every status table (task, attempt, conversation, shell, agent thread,
 * build, run…) declares a tone per status, and only the renderers
 * (`Badge`'s variant classes, `status-dot`'s `STATUS_TONE_*`) turn a tone into
 * a colour — so green cannot mean "done" on one surface and "working" on the
 * next. Declared in `core` so a data declaration (a `FieldDef` enum option, a
 * status-options meta) names the tone itself instead of repeating a colour.
 *
 * - `live` — something is running right now (an agent working, a shell
 *   running). Blue.
 * - `attention` — waiting on the user (a question, need action, held). Amber.
 * - `success` — finished well (done, completed, exit 0). Green.
 * - `failed` — finished badly. Red.
 * - `neutral` — at rest, nothing to report (blocked, attempted, unknown).
 * - `faint` — not started, or over and out of the way (new, closed, dropped).
 */
export type StatusTone =
  "live" | "attention" | "success" | "failed" | "neutral" | "faint";

/**
 * A hue of the categorical palette (`ui/tokens/categorical`): a chip that names
 * a KIND (a commit type, a git change, a trigger kind), where each kind wants a
 * hue of its own and none of them is a status. Hues 2 (green), 3 (amber),
 * 4 (red) and 9 (orange) sit next to the status colours, so a kind chip
 * reaches for 5 (purple), 6 (indigo), 7 (teal), 8 (pink) or 10 (slate) first.
 */
export type CategoricalVariant =
  | "categorical-1"
  | "categorical-2"
  | "categorical-3"
  | "categorical-4"
  | "categorical-5"
  | "categorical-6"
  | "categorical-7"
  | "categorical-8"
  | "categorical-9"
  | "categorical-10";

/**
 * The colour vocabulary of a chip: a status TONE, or one of the chip colours
 * that are not a status. There is no variant naming a status colour
 * (info / warning / destructive): a chip wears blue, amber, green or red only
 * by saying which status it is, so one colour keeps one meaning app-wide. A
 * chip that is not a status and needs a hue of its own (a kind) takes a
 * categorical variant; `primary` is the accent (this tab, you, a mark).
 *
 * Declared in `core` rather than beside the class map it keys, because a
 * *data* declaration far from any renderer names a variant: a `FieldDef` enum
 * option says how it presents (`data-view/core`), and `core -> web` is not a
 * legal edge.
 */
export type BadgeVariant =
  | StatusTone
  | CategoricalVariant
  | "muted"
  | "primary"
  // A facet the subject LACKS, listed beside the ones it has: no fill, a
  // hairline, faint and struck through — so "has" and "has not" read apart
  // in one row of chips (a workspace's capabilities).
  | "absent";
