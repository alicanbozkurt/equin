import { describe, expect, test } from "bun:test";
import {
  inspectAccessConvergeSh,
  inspectSelfTestSh,
  inspectShellScript,
  inspectSqlScript,
} from "./box-scripts";
import { LEGACY_IDS } from "@plugins/framework/plugins/product-name/core";

const postgres = { superuser: LEGACY_IDS.pgUser, port: 5433 };
const KEY =
  "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIFakeKeyForTests equin-inspect-srv-1";

async function bashSyntax(
  source: string,
): Promise<{ code: number; stderr: string }> {
  const proc = Bun.spawn(["bash", "-n"], { stdin: "pipe", stderr: "pipe" });
  void proc.stdin.write(source);
  void proc.stdin.end();
  const [stderr, code] = await Promise.all([
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { code, stderr };
}

describe("the box scripts parse as bash", () => {
  test("inspect-shell, inspect-sql, the converge step and the self-test", async () => {
    for (const source of [
      inspectShellScript(),
      inspectSqlScript({ installRoot: "/srv/equin", postgres }),
      `${"put() { :; }\nstaged() { :; }\n"}${inspectAccessConvergeSh({ publicKey: KEY, installRoot: "/srv/equin", postgres })}`,
      inspectSelfTestSh({ postgres }),
    ]) {
      expect(await bashSyntax(source)).toEqual({ code: 0, stderr: "" });
    }
  });
});

describe("inspectAccessConvergeSh", () => {
  test("installs the key behind restrict and the forced command, root-owned", () => {
    const sh = inspectAccessConvergeSh({
      publicKey: KEY,
      installRoot: "/srv/equin",
      postgres,
    });
    expect(sh).toContain(
      `'restrict,command="/usr/local/lib/equin/inspect-shell" ${KEY}'`,
    );
    expect(sh).toContain(
      'put "$INSPECT_HOME/.ssh/authorized_keys" 644 root:root',
    );
    expect(sh).toContain("visudo -cqf");
    expect(sh).toContain("NOPASSWD: /usr/local/lib/equin/inspect-sql $C");
    // runuser'd tools (find) fail when they cannot return to converge's /root.
    expect(sh.indexOf("\ncd /\n")).toBeGreaterThan(-1);
    expect(sh.indexOf("\ncd /\n")).toBeLessThan(sh.indexOf("runuser -u"));
  });
  test("refuses anything but one ed25519 line (it lands in authorized_keys)", () => {
    for (const publicKey of [
      `${KEY}\nssh-ed25519 AAAA other`,
      'command="sh" ssh-ed25519 AAAA',
      "ssh-rsa AAAA",
    ]) {
      expect(() =>
        inspectAccessConvergeSh({
          publicKey,
          installRoot: "/srv/equin",
          postgres,
        }),
      ).toThrow("not one ssh-ed25519 line");
    }
  });
});

describe("inspect-sql", () => {
  test("connects as the read-only role, never with stdin interpolated into argv", () => {
    const sh = inspectSqlScript({ installRoot: "/srv/equin", postgres });
    expect(sh).toContain('-U equin_inspect -d "$C"');
    expect(sh).toContain("GRANT pg_read_all_data TO equin_inspect;");
    expect(sh).toContain("SET default_transaction_read_only = 'on';");
    expect(sh).toContain('REVOKE TEMPORARY ON DATABASE :"db" FROM PUBLIC;');
  });
});
