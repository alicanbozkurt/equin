import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { useEffect, useRef } from "react";
import { PluginProvider } from "@plugins/framework/plugins/web-sdk/core";
import { transient } from "@plugins/primitives/plugins/kept-state/core";
import { TextEditor } from "../components/text-editor-impl";

afterEach(cleanup);

/**
 * A host that inserts into the editor in the same commit the editor mounts in
 * (the phone Wish sheet applying the tour's seed as it opens): the insert is
 * a change of the text, so it must reach onChange — it used to fall inside
 * the value sync's self-write window and be dropped, leaving the field
 * showing text its owner never got (its ↑ stayed disabled).
 */
function InsertOnMount({ onChange }: { onChange: (md: string) => void }) {
  const insertRef = useRef<((text: string) => void) | null>(null);
  useEffect(() => {
    insertRef.current?.("hello");
  }, []);
  return (
    <TextEditor
      keep={transient("test")}
      value=""
      onChange={onChange}
      insertRef={insertRef}
    />
  );
}

describe("an insert made as the editor mounts", () => {
  it("reaches onChange", async () => {
    const seen: string[] = [];
    render(
      <PluginProvider plugins={[]}>
        <InsertOnMount onChange={(md) => seen.push(md)} />
      </PluginProvider>,
    );
    await waitFor(() => expect(seen.at(-1)).toBe("hello"));
  });
});
