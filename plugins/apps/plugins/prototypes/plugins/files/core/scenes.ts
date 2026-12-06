import { z } from "zod";
import { humanizeToken } from "./options";

/**
 * Prototype scenes — named STATES of one design (which screen is open, which
 * composer, which popover), declared in the prototype's own `index.html`:
 *
 * ```html
 * <meta name="prototype-scene" content="#m=q6&reply=all&bcc=1"
 *       data-name="bcc-warning" data-title="Reply all, Bcc row open" />
 * ```
 *
 * - `content` — the URL fragment that opens the scene, WITH its `#`. The app
 *   never reads what it means: the page restores its own state from
 *   `location.hash` when it loads, so double-clicking the file with that
 *   fragment shows the same scene.
 * - `data-name` — the stable name a chip (`proto-…#bcc-warning`) and the
 *   canvas's `;scene=` key use. Not `id`: element ids are the page's own
 *   fragment targets.
 * - `data-title` — an optional human label (any text).
 *
 * Scenes may be grouped, as options are: `<meta name="prototype-scene-group"
 * content="Reply">` starts a group that runs to the next group line, and the
 * Scene menu draws each group as one entry opening its scenes.
 *
 * Separate attributes, no grammar inside one string: a scene's fields are an
 * identifier, a URL fragment and prose, and HTML already escapes each.
 *
 * A scene is not an option: an option is a design alternative worth comparing
 * side by side (picked, saved, stamped by the server); a scene is a place in
 * one design (opened, never saved). A link combines both:
 * `proto-…?scheme=light#bcc-warning`.
 *
 * Pure: the HTML read that feeds `foldScenes` is `readPrototypeEntry`
 * (`option-source.ts`).
 */

/** One valid scene. */
export const PrototypeSceneSchema = z.object({
  /** `bcc-warning` — `data-name`. */
  name: z.string(),
  /** `#m=q6&reply=all` — `content`, with its `#`. */
  fragment: z.string(),
  /** `data-title`, absent when the tag carries none. */
  title: z.string().optional(),
  /** The `prototype-scene-group` it is declared under, absent when none. */
  group: z.string().optional(),
});
export type PrototypeScene = z.infer<typeof PrototypeSceneSchema>;

/** Why a prototype's scenes are loaded whole. */
export const PROTOTYPE_SCENES_REASON =
  "the scenes one prototype's index.html declares — a handful of hand-written lines";

/** One `<meta name="prototype-scene">` tag's attributes, as written (`undefined` ⇔ absent). */
export interface SceneSourceTag {
  kind: "scene";
  name: string | undefined;
  content: string | undefined;
  title: string | undefined;
}

/** One `<meta name="prototype-scene-group">` line: the scenes after it, up to the next one, are its. */
export interface SceneSourceGroup {
  kind: "group";
  label: string | undefined;
}

/** The scene lines of a page, in document order. */
export type SceneSourceLine = SceneSourceTag | SceneSourceGroup;

const SCENE_NAME_RE = /^[a-z][a-z0-9-]*$/;

/** Is `s` a scene name (`data-name`): lowercase letters, digits and dashes, a letter first. */
export function isSceneName(s: string): boolean {
  return SCENE_NAME_RE.test(s);
}

/** Is `s` a scene's `content`: `#` then a non-empty fragment without whitespace. */
function isSceneFragment(s: string): boolean {
  return /^#\S+$/.test(s);
}

const SCENE_SYNTAX =
  '<meta name="prototype-scene" content="#<fragment>" data-name="<name>" data-title="<label>">';

/**
 * Every valid scene, in document order, and the problem detail of every tag
 * that is not one. A name declared twice keeps its first declaration. A group
 * line without a label is a problem, and leaves the group before it running.
 */
export function foldScenes(source: readonly SceneSourceLine[]): {
  scenes: PrototypeScene[];
  problems: string[];
} {
  const scenes: PrototypeScene[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  let group: string | undefined;
  for (const tag of source) {
    if (tag.kind === "group") {
      const label = tag.label?.trim();
      if (label === undefined || label === "") {
        problems.push(
          `<meta name="prototype-scene-group"> has no label — write it as content="<label>", e.g. content="Reply"`,
        );
      } else group = label;
      continue;
    }
    const name = tag.name?.trim();
    const content = tag.content?.trim();
    if (name === undefined || name === "") {
      problems.push(
        `a prototype-scene has no data-name — write ${SCENE_SYNTAX}`,
      );
      continue;
    }
    if (!isSceneName(name)) {
      problems.push(
        `the scene name "${name}" is not lowercase letters, digits and dashes starting with a letter`,
      );
      continue;
    }
    if (content === undefined || !isSceneFragment(content)) {
      problems.push(
        `the scene "${name}" needs content="#<fragment>" (the URL fragment that opens it, with its #), got ${JSON.stringify(tag.content ?? null)}`,
      );
      continue;
    }
    if (seen.has(name)) {
      problems.push(
        `the scene "${name}" is declared twice — only the first <meta name="prototype-scene"> for it is used`,
      );
      continue;
    }
    seen.add(name);
    const title = tag.title?.trim();
    scenes.push({
      name,
      fragment: content,
      ...(title === undefined || title === "" ? {} : { title }),
      ...(group === undefined ? {} : { group }),
    });
  }
  return { scenes, problems };
}

/** A run of consecutive scenes declared under one group (`null`: none). */
export interface SceneGroup {
  label: string | null;
  scenes: readonly PrototypeScene[];
}

/**
 * Scenes in menu order, cut into runs of one group each: the entries the
 * Scene menu draws. A group's run ends at the next group line.
 */
export function groupScenes(scenes: readonly PrototypeScene[]): SceneGroup[] {
  const groups: { label: string | null; scenes: PrototypeScene[] }[] = [];
  for (const scene of scenes) {
    const label = scene.group ?? null;
    const last = groups.at(-1);
    if (last !== undefined && last.label === label) last.scenes.push(scene);
    else groups.push({ label, scenes: [scene] });
  }
  return groups;
}

/** A scene's label: its `data-title`, else its name humanized. */
export function sceneLabel(scene: PrototypeScene): string {
  return scene.title ?? humanizeToken(scene.name);
}
