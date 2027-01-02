import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  findWorkspaceProtocolRefs,
  resolvePublishablePackages,
  validatePackedManifest,
} from "../lib/packages.ts";

const tempDirs: string[] = [];

function makeTempRepo(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "greyboxed-pkg-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("findWorkspaceProtocolRefs", () => {
  it("returns empty list when no workspace: specs exist", () => {
    const refs = findWorkspaceProtocolRefs({
      dependencies: { zod: "4.6.7", "@greyboxed/contracts": "0.1.0" },
      peerDependencies: { vitest: "^5.0.0" },
    });
    expect(refs).toEqual([]);
  });

  it("flags workspace: specs across all dependency sections", () => {
    const refs = findWorkspaceProtocolRefs({
      dependencies: { "@greyboxed/contracts": "workspace:*" },
      devDependencies: { "@greyboxed/sim": "workspace:^" },
      peerDependencies: { "@greyboxed/render-three": "workspace:~" },
      optionalDependencies: { "@greyboxed/extra": "workspace:0.1.0" },
    });
    expect(refs).toEqual([
      "dependencies:@greyboxed/contracts@workspace:*",
      "devDependencies:@greyboxed/sim@workspace:^",
      "peerDependencies:@greyboxed/render-three@workspace:~",
      "optionalDependencies:@greyboxed/extra@workspace:0.1.0",
    ]);
  });
});

describe("validatePackedManifest", () => {
  const validManifest = {
    name: "@greyboxed/sim",
    version: "0.1.0",
    type: "module",
    license: "MIT",
    repository: {
      type: "git",
      url: "git+https://github.com/sebkasanzew/greyboxed.git",
      directory: "packages/sim",
    },
    exports: {
      ".": {
        types: "./dist/index.d.ts",
        default: "./dist/index.js",
      },
    },
    dependencies: {
      "@greyboxed/contracts": "0.1.0",
      "@dimforge/rapier3d-deterministic-compat": "0.21.0",
    },
  };

  it("accepts a clean packed ESM manifest", () => {
    expect(validatePackedManifest(validManifest, "@greyboxed/sim")).toEqual({
      ok: true,
      errors: [],
    });
  });

  it("rejects unrewritten workspace:* refs, source exports, and missing metadata", () => {
    const result = validatePackedManifest(
      {
        name: "@greyboxed/other",
        type: "commonjs",
        exports: {
          ".": "./src/index.ts",
          "./testing": {
            types: "./src/testing.ts",
            default: "./dist/testing.ts",
          },
        },
        dependencies: {
          "@greyboxed/contracts": "workspace:*",
        },
      },
      "@greyboxed/sim",
    );
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes("workspace:*"))).toBe(true);
    expect(result.errors.some((e) => e.includes("Expected name @greyboxed/sim"))).toBe(true);
    expect(result.errors.some((e) => e.includes('type: "module"'))).toBe(true);
    expect(result.errors.some((e) => e.includes("license"))).toBe(true);
    expect(result.errors.some((e) => e.includes("repository"))).toBe(true);
    expect(result.errors.some((e) => e.includes("./src/index.ts"))).toBe(true);
    expect(result.errors.some((e) => e.includes("./dist/testing.ts"))).toBe(true);
  });

  it("rejects repository URLs with mismatched case for OIDC provenance", () => {
    const result = validatePackedManifest(
      {
        ...validManifest,
        repository: {
          type: "git",
          url: "git+https://github.com/SebKasanzew/greyboxed.git",
        },
      },
      "@greyboxed/sim",
    );
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes("repository.url"))).toBe(true);
  });
});

describe("resolvePublishablePackages", () => {
  it("discovers only packages with publishConfig and maps exports to tsdown entries", () => {
    const repo = makeTempRepo();
    const contractsDir = path.join(repo, "packages", "contracts");
    const appDir = path.join(repo, "packages", "app");
    mkdirSync(contractsDir, { recursive: true });
    mkdirSync(appDir, { recursive: true });

    writeFileSync(
      path.join(contractsDir, "package.json"),
      JSON.stringify({
        name: "@greyboxed/contracts",
        version: "0.1.0",
        private: true,
        exports: {
          ".": "./src/index.ts",
          "./testing": "./testing/index.ts",
        },
        publishConfig: {
          access: "public",
          exports: {
            ".": { types: "./dist/index.d.ts", default: "./dist/index.js" },
            "./testing": { types: "./dist/testing.d.ts", default: "./dist/testing.js" },
          },
        },
      }),
    );

    writeFileSync(
      path.join(appDir, "package.json"),
      JSON.stringify({
        name: "@greyboxed/app",
        version: "0.1.0",
        private: true,
      }),
    );

    const resolved = resolvePublishablePackages(repo);
    expect(resolved).toHaveLength(1);
    expect(resolved[0]).toMatchObject({
      name: "@greyboxed/contracts",
      version: "0.1.0",
      dirName: "contracts",
      private: true,
      entries: {
        index: "src/index.ts",
        testing: "testing/index.ts",
      },
    });
  });
});
