/**
 * What a closure is made of, as a walk read it: what a process spawned over
 * those files would load. Two closures hold the same code when their files
 * pair up one to one with equal bytes and they reach the same packages (by version),
 * builtins and import-map names (`closureMatches`).
 */
export interface ClosureContent {
  /** Every repo file the closure reaches (absolute) → the sha256 of its bytes. */
  files: ReadonlyMap<string, string>;
  /** Every package it imports: its real directory (compared by its `name@version`). */
  packages: ReadonlySet<string>;
  /** Every builtin it imports (`node:fs`, `bun`). */
  builtins: ReadonlySet<string>;
  /** Every specifier only a page's import map answers: nothing loaded for it. */
  importMapOnly: ReadonlySet<string>;
}

/** Whether the code a closure loads is still what was on disk at an instant (`closureChangedSince`). */
export type ClosureSince =
  | ({ kind: "unchanged" } & ClosureContent)
  | {
      kind: "changed";
      /** The first file (or package resolution entry) found changed. */
      path: string;
      /** Its inode change time, ms since the epoch. */
      changedAtMs: number;
    }
  | {
      kind: "unmeasurable";
      /** Why the closure cannot be walked (a computed load, an import that does not resolve). */
      reason: string;
    };

/** Whether a closure holds exactly the code of another one (`closureMatches`). */
export type ClosureMatch =
  | { kind: "same" }
  | {
      kind: "differs";
      /** The first file, package or name found differing (or missing on one side). */
      what: string;
    }
  | {
      kind: "unmeasurable";
      /** Why the closure cannot be walked (a computed load, an import that does not resolve). */
      reason: string;
    };
