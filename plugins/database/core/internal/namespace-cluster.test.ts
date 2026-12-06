import { describe, expect, test } from "bun:test";
import {
  asNamespace,
  MAIN_WORKTREE_NAME,
  type Namespace,
} from "@plugins/infra/plugins/namespace/core";
import { clusterOf } from "./namespace-cluster";

// The marker probe stands in for the disk: `sonata` and `website` carry a
// composition marker (served from main), nothing else does.
const onMain = new Set(["sonata", "website"]);
const cluster = (ns: string) =>
  clusterOf(asNamespace(ns), (n: Namespace) => onMain.has(n));

describe("namespaceCluster", () => {
  test("main and a composition served from main are durable", () => {
    expect(clusterOf(MAIN_WORKTREE_NAME, () => false)).toBe("durable");
    expect(cluster("sonata")).toBe("durable");
    expect(cluster("website")).toBe("durable");
  });

  test("a checkout's own app and a composition on a checkout are scratch", () => {
    expect(cluster("att-1796592330-nsu7yb")).toBe("scratch");
    expect(cluster("claude-1790000000")).toBe("scratch");
    expect(cluster("mywt")).toBe("scratch");
    expect(cluster("sonata.att-1796592330-nsu7yb")).toBe("scratch");
    expect(cluster("sonata.mywt")).toBe("scratch");
  });
});
