import { describe, expect, it } from "bun:test";
import {
  assetPath,
  blob,
  defineEndpoint,
} from "@plugins/infra/plugins/endpoints/core";
import type { AssetFile } from "@plugins/infra/plugins/paths/plugins/file-systems/core";
import { type FileFormat, isFileOfFormat } from "./file-format";

const CALENDAR: FileFormat = {
  extensions: new Set(["ics"]),
  contentTypes: new Set(["text/calendar"]),
};

const part = defineEndpoint({
  route: "GET /api/test/part/:id",
  response: blob(),
});

function asset(path: string, contentType: string): AssetFile {
  return {
    fs: "asset",
    asset: assetPath(part, { id: "1" }),
    path,
    contentType,
    trust: "untrusted",
  };
}

describe("isFileOfFormat", () => {
  it("matches a file system's file by its extension", () => {
    expect(
      isFileOfFormat({ fs: "computer", path: "/a/Invite.ICS" }, CALENDAR),
    ).toBe(true);
    expect(
      isFileOfFormat({ fs: "computer", path: "/a/notes.txt" }, CALENDAR),
    ).toBe(false);
  });

  it("matches a nameless asset by its declared type, parameters and case aside", () => {
    expect(
      isFileOfFormat(
        asset("Attachment", 'Text/Calendar; method=REQUEST; charset="utf-8"'),
        CALENDAR,
      ),
    ).toBe(true);
    expect(
      isFileOfFormat(asset("Attachment", "application/octet-stream"), CALENDAR),
    ).toBe(false);
  });

  it("matches a named asset by its name whatever its declared type", () => {
    expect(
      isFileOfFormat(asset("invite.ics", "application/octet-stream"), CALENDAR),
    ).toBe(true);
  });
});
