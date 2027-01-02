import { describe, expect, it } from "vitest";
import { buildPublishPackageJson } from "../lib/framework-pack-manifest.ts";

function expectRecord(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`Expected ${label} to be an object`);
  }
  return Object.fromEntries(Object.entries(value));
}

describe("buildPublishPackageJson", () => {
  it("emits Node-compliant exports ordering with types first, default last, and zero workspace:* refs", () => {
    const pkg = buildPublishPackageJson({
      version: "0.1.0",
      zod: "4.6.7",
      rapier: "0.21.0",
      statsGl: "4.2.3",
      three: "0.188.0",
      typesThree: "0.188.0",
      viteRange: ">=6.0.0",
    });

    expect(JSON.stringify(pkg)).not.toContain("workspace:");
    expect(pkg["name"]).toBe("greyboxed");
    expect(pkg["version"]).toBe("0.1.0");
    expect(pkg["type"]).toBe("module");

    const exportsMap = expectRecord(pkg["exports"], "exports");
    const expectedSubpaths = [
      ".",
      "./contracts",
      "./sim",
      "./render-three",
      "./workbench",
      "./testing",
      "./vite",
    ];
    expect(Object.keys(exportsMap)).toEqual(expectedSubpaths);

    for (const subpath of expectedSubpaths) {
      const entry = expectRecord(exportsMap[subpath], `exports[${subpath}]`);
      const keys = Object.keys(entry);
      expect(keys[0]).toBe("types");
      expect(keys.at(-1)).toBe("default");
    }

    const peerDeps = expectRecord(pkg["peerDependencies"], "peerDependencies");
    expect(peerDeps["three"]).toBe("0.188.0");
    const deps = expectRecord(pkg["dependencies"], "dependencies");
    expect(deps["@dimforge/rapier3d-deterministic-compat"]).toBe("0.21.0");
    expect(deps["three"]).toBeUndefined();
  });
});
