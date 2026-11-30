import { afterAll, describe, expect, test } from "bun:test";
import {
  mkdtempSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CAPTURE_COOLDOWN_S,
  captureDue,
  createPathTally,
  parseFootprint,
  parseFsUsageWriters,
  parseSampleTop,
  pruneIncidents,
  type CaptureState,
} from "./fseventsd-capture";

const tmp = mkdtempSync(join(tmpdir(), "fseventsd-capture-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe("fseventsd capture", () => {
  test("is due after three hot ticks in a row, then not again within the cooldown", () => {
    const state: CaptureState = {};
    const due = (i: number, cpu: number) =>
      captureDue(state, { t: 1000 + i * 30, cpu, id: 1_000_000 + i, pid: 7 });
    expect(due(0, 90)).toBeNull();
    expect(due(1, 24)).toBeNull(); // under the hold bar: the streak breaks
    expect(due(2, 90)).toBeNull();
    expect(due(3, 90)).toBeNull();
    expect(due(4, 90)).toBe(
      "fseventsd 90 % CPU, 0 FSEvents ids/s, hot for 3 ticks",
    );
    state.last_at = 1000 + 4 * 30;
    expect(due(5, 90)).toBeNull();
    const later = (CAPTURE_COOLDOWN_S + 4 * 30) / 30 + 1;
    expect(due(later, 90)).not.toBeNull();
  });

  test("an id rate over the flood bar is hot too, but only between ticks of the same fseventsd", () => {
    const state: CaptureState = {};
    const due = (i: number, id: number, pid: number) =>
      captureDue(state, { t: 1000 + i * 30, cpu: 1, id, pid });
    due(0, 0, 7);
    due(1, 30 * 12_000, 7);
    due(2, 60 * 12_000, 7);
    expect(due(3, 90 * 12_000, 7)).toBe(
      "fseventsd 1 % CPU, 12000 FSEvents ids/s, hot for 3 ticks",
    );
    // A relaunch restarts the counter: no rate across it.
    const s2: CaptureState = {};
    captureDue(s2, { t: 0, cpu: 1, id: 0, pid: 7 });
    captureDue(s2, { t: 30, cpu: 1, id: 1e9, pid: 8 });
    expect(s2.hot).toBe(0);
  });

  test("tallies event paths by parent directory and by five-component tree", () => {
    const t = createPathTally();
    for (let i = 0; i < 5; i++)
      t.add(`/private/var/folders/55/x/T/regen/repo/f${i}`);
    t.add("/opt/me/a.txt");
    t.add("/x");
    expect(t.topDirs()).toEqual({
      "/private/var/folders/55/x/T/regen/repo": 5,
      "/opt/me": 1,
      "/": 1,
    });
    expect(t.topTrees()).toEqual({
      "/private/var/folders/55/x": 5,
      "/opt/me/a.txt": 1,
      "/x": 1,
    });
  });

  test("reads footprint's total and biggest dirty categories", () => {
    const text = `======================================================================
fseventsd [55179]: 64-bit    Footprint: 5.07 GB (16384 bytes per page)
======================================================================

  Dirty      Clean  Reclaimable    Regions    Category
    ---        ---          ---        ---    ---
4.80 GB        0 B          0 B        210    MALLOC_SMALL
 200 MB        0 B          0 B          8    MALLOC_LARGE
 416 KB        0 B          0 B          8    MALLOC metadata
    0 B     512 KB          0 B         50    __TEXT
    ---        ---          ---        ---    ---
5.07 GB     544 KB          0 B        411    TOTAL
`;
    expect(parseFootprint(text)).toEqual({
      footprint_mb: 5192,
      footprint_top_mb: {
        MALLOC_SMALL: 4915,
        MALLOC_LARGE: 200,
        "MALLOC metadata": 0,
      },
    });
    expect(parseFootprint("nothing").footprint_mb).toBeNull();
  });

  test("reads sample's busiest top-of-stack frames, idle waits left out", () => {
    const text = `Call graph:
    ...
Total number in stack (recursive counted multiple, when >=5):

Sort by top of stack, same collapsed (when >= 5):
        __workq_kernreturn  (in libsystem_kernel.dylib)        4000
        mach_msg2_trap  (in libsystem_kernel.dylib)        2000
        fse_coalesce  (in fseventsd) + 120  [0x1000]        900
        _platform_memmove  (in libsystem_platform.dylib)        300

Binary Images:
        0x1 - 0x2 fseventsd
`;
    expect(parseSampleTop(text)).toEqual({
      "fse_coalesce (fseventsd)": 900,
      "_platform_memmove (libsystem_platform.dylib)": 300,
    });
    expect(parseSampleTop("no section")).toEqual({});
  });

  test("counts fs_usage's mutating calls by process, names with spaces and dots kept", () => {
    const pad = " ".repeat(40);
    const text = [
      `05:15:39.393701  close             F=4${pad}0.000001   git.332306865`,
      `05:15:39.393702  WrData[AT1]       D=0x1  B=0x1000  /dev/disk3s5  /a/b${pad}0.000101 W git.332306865`,
      `05:15:39.393703  unlink                 /tmp/x${pad}0.000020   equin · supervised-exec.332312536`,
      `05:15:39.393704  rename                 /tmp/y 2.000000 z${pad}0.000020   node.v2.12`,
      `05:15:39.393705  stat64                 [  2]  /a${pad}0.000006   claude.332313173`,
      `05:15:39.393706  write             F=3    B=0x10${pad}0.000003   git.332306866`,
    ].join("\n");
    expect(parseFsUsageWriters(text)).toEqual({
      git: 2,
      "equin · supervised-exec": 1,
      "node.v2": 1,
    });
  });

  test("keeps the incidents directory under its byte cap, oldest deleted first", () => {
    const dir = join(tmp, "incidents");
    rmSync(dir, { recursive: true, force: true });
    require("node:fs").mkdirSync(dir);
    for (let i = 0; i < 4; i++) {
      const p = join(dir, `f${i}`);
      writeFileSync(p, Buffer.alloc(100));
      utimesSync(p, 1000 + i, 1000 + i);
    }
    pruneIncidents(dir, 250);
    expect(readdirSync(dir).sort()).toEqual(["f2", "f3"]);
  });
});
