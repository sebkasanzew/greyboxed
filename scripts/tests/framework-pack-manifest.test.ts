import { describe, expect, it } from "vitest";
import {
  buildCreatePackageJson,
  buildPublishPackageJson,
  CREATE_PACKAGE_NAME,
  REPOSITORY_URL,
  UMBRELLA_PACKAGE_NAME,
} from "../lib/framework-pack-manifest.ts";

function expectRecord(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`Expected ${label} to be an object`);
  }
  return Object.fromEntries(Object.entries(value));
}

describe("buildPublishPackageJson", () => {
  it("emits Node-compliant @sebkas/greyboxed exports, CLI bin, guardrails, provenance metadata, and zero workspace:* refs", () => {
    const pkg = buildPublishPackageJson({
      version: "0.1.0",
      zod: "4.6.7",
      rapier: "0.21.0",
      statsGl: "4.2.3",
      uiSdkCore: "0.1.0-beta.26",
      uiSdkWeb: "0.1.0-beta.26",
      gltfTransformCore: "4.5.1",
      three: "0.188.0",
      typesThree: "0.188.0",
      vite: "8.4.6",
      ink: "8.0.0",
      react: "19.3.1",
    });

    expect(JSON.stringify(pkg)).not.toContain("workspace:");
    expect(pkg["name"]).toBe(UMBRELLA_PACKAGE_NAME);
    expect(pkg["version"]).toBe("0.1.0");
    expect(pkg["type"]).toBe("module");
    expect(pkg["license"]).toBe("MIT");
    expect(expectRecord(pkg["repository"], "repository")["url"]).toBe(REPOSITORY_URL);
    expect(expectRecord(pkg["publishConfig"], "publishConfig")["access"]).toBe("public");
    const binMap = expectRecord(pkg["bin"], "bin");
    expect(binMap["greyboxed"]).toBe("./dist/bin/greyboxed.js");
    expect(binMap["gb"]).toBe("./dist/bin/greyboxed.js");
    expect(pkg["files"]).toEqual(["dist", "presets", "rules", "sgconfig.yml", "skills", "docs"]);

    const exportsMap = expectRecord(pkg["exports"], "exports");
    const jsSubpaths = [
      ".",
      "./contracts",
      "./sim",
      "./render-three",
      "./runtime",
      "./ui",
      "./workbench",
      "./testing",
      "./vite",
      "./guardrails",
      "./guardrails/fallow",
      "./guardrails/vitest",
    ];
    for (const subpath of jsSubpaths) {
      const entry = expectRecord(exportsMap[subpath], `exports[${subpath}]`);
      const keys = Object.keys(entry);
      expect(keys[0]).toBe("types");
      expect(keys.at(-1)).toBe("default");
      expect(entry["types"]).toMatch(/^\.\/dist\//);
      expect(entry["default"]).toMatch(/^\.\/dist\//);
    }

    expect(exportsMap["./guardrails/oxlint"]).toBe("./presets/oxlint.preset.json");
    expect(exportsMap["./guardrails/biome"]).toBe("./presets/biome.preset.json");
    expect(exportsMap["./guardrails/tsconfig"]).toBe("./presets/tsconfig.preset.json");
    expect(exportsMap["./guardrails/rules"]).toBe("./sgconfig.yml");
    expect(exportsMap["./guardrails/rules/*"]).toBe("./rules/*");

    const peerDeps = expectRecord(pkg["peerDependencies"], "peerDependencies");
    expect(peerDeps).toEqual({
      three: "0.188.0",
      "@types/three": "0.188.0",
      vite: "8.4.6",
    });
    const peerMeta = expectRecord(pkg["peerDependenciesMeta"], "peerDependenciesMeta");
    expect(peerMeta).toEqual({
      three: { optional: true },
      "@types/three": { optional: true },
      vite: { optional: true },
    });
    const deps = expectRecord(pkg["dependencies"], "dependencies");
    expect(deps["@dimforge/rapier3d-deterministic-compat"]).toBe("0.21.0");
    expect(deps["@ui-sdk/core"]).toBe("0.1.0-beta.26");
    expect(deps["@ui-sdk/web"]).toBe("0.1.0-beta.26");
    expect(deps["@gltf-transform/core"]).toBe("4.5.1");
    expect(deps["ink"]).toBe("8.0.0");
    expect(deps["react"]).toBe("19.3.1");
    expect(deps["three"]).toBeUndefined();
  });

  it("emits standalone @sebkas/create-greyboxed manifest with zero workspace:* refs", () => {
    const pkg = buildCreatePackageJson({ version: "0.1.0", ink: "8.0.0", react: "19.3.1" });
    expect(JSON.stringify(pkg)).not.toContain("workspace:");
    expect(pkg["name"]).toBe(CREATE_PACKAGE_NAME);
    expect(pkg["license"]).toBe("MIT");
    expect(expectRecord(pkg["repository"], "repository")["url"]).toBe(REPOSITORY_URL);
    expect(expectRecord(pkg["bin"], "bin")["create-greyboxed"]).toBe("./dist/index.js");
  });
});
