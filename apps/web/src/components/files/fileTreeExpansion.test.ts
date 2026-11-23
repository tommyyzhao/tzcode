import { describe, expect, it } from "vite-plus/test";

import {
  nextDirectoriesToExpand,
  readExpandedDirectories,
  writeExpandedDirectories,
} from "./fileTreeExpansion";

function treeModel(expanded: ReadonlySet<string>) {
  return {
    getItem: (path: string) => ({
      isDirectory: () => true,
      isExpanded: () => expanded.has(path),
      expand: () => {},
      collapse: () => {},
    }),
  };
}

describe("nextDirectoriesToExpand", () => {
  it("takes collapsed folders shallowest first, up to the budget", () => {
    const model = treeModel(new Set(["a/"]));
    const paths = ["a/b/c/", "a/b/", "z/", "a/", "y/x/"];

    expect(nextDirectoriesToExpand(model, paths, 3)).toEqual(["z/", "a/b/", "y/x/"]);
    expect(nextDirectoriesToExpand(model, paths, 0)).toEqual([]);
  });
});

describe("writeExpandedDirectories", () => {
  it("keeps the most recently expanded folders when there are too many", () => {
    const paths = Array.from({ length: 2500 }, (_, index) => `d${index}/`);
    writeExpandedDirectories("env:/huge", paths);

    const stored = readExpandedDirectories("env:/huge");
    expect(stored).toHaveLength(2000);
    expect(stored.at(-1)).toBe("d2499/");
    expect(stored[0]).toBe("d500/");
  });
});
