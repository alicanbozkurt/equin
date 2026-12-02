import { expect, test } from "bun:test";
import { parseGatewayPortRecord, renderGatewayPortRecord } from "./port-file";
import { pagePort } from "./served";

test("a port record round-trips, and only a range port parses", () => {
  const record = { port: 8701 };
  expect(renderGatewayPortRecord(record)).toBe('{"port":8701}\n');
  expect(parseGatewayPortRecord(renderGatewayPortRecord(record), "f")).toEqual(
    record,
  );
  for (const bad of [
    '{"port":9000}',
    '{"port":8710}',
    '{"port":8700,"extra":1}',
    '{"legacy":null}',
    "8700",
    "not json",
  ]) {
    expect(() => parseGatewayPortRecord(bad, "f")).toThrow(/gateway-port/);
  }
});

test("a record from before 2026-12-02 still parses, its legacy port dropped", () => {
  for (const old of [
    '{"port":8700,"legacy":9000}',
    '{"port":8700,"legacy":null}',
  ]) {
    const record = parseGatewayPortRecord(old, "f");
    expect(record).toEqual({ port: 8700 });
    expect(renderGatewayPortRecord(record)).toBe('{"port":8700}\n');
  }
  expect(() =>
    parseGatewayPortRecord('{"port":8700,"legacy":8000}', "f"),
  ).toThrow(/gateway-port/);
});

test("a page's port is its own, the scheme's default when the URL has none", () => {
  expect(pagePort({ port: "8701", protocol: "http:" })).toBe(8701);
  expect(pagePort({ port: "", protocol: "https:" })).toBe(443);
  expect(pagePort({ port: "", protocol: "http:" })).toBe(80);
});
