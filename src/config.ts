import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { ApictxConfig, Preset } from "./types.ts";

const CONFIG_FILES = [
  "apictx.config.ts",
  "apictx.config.js",
  "apictx.config.mjs",
];

const PRESETS: Record<Preset, ApictxConfig> = {
  arkos: {
    sourceRoot: "src",
    structure: {
      controllers: "modules/{module}/{module}.controller.ts",
      services: "modules/{module}/{module}.service.ts",
      routers: "modules/{module}/{module}.router.ts",
      dtos: "modules/{module}/dtos/",
    },
    output: { dir: ".apictx" },
  },
  express: {
    sourceRoot: "src",
    structure: {
      controllers: "controllers/{module}.controller.ts",
      services: "services/{module}.service.ts",
      routers: "routes/{module}.routes.ts",
      dtos: "dtos/{module}/",
    },
    output: { dir: ".apictx" },
  },
  nestjs: {
    sourceRoot: "src",
    structure: {
      controllers: "{module}/{module}.controller.ts",
      services: "{module}/{module}.service.ts",
      routers: "{module}/{module}.module.ts",
      dtos: "{module}/dto/",
    },
    output: { dir: ".apictx" },
  },
  custom: {
    sourceRoot: "src",
    structure: {},
    output: { dir: ".apictx" },
  },
};

export async function loadConfig(cwd: string): Promise<ApictxConfig | null> {
  for (const filename of CONFIG_FILES) {
    const full = resolve(cwd, filename);
    if (!existsSync(full)) continue;

    try {
      const mod = await import(full);
      const cfg: ApictxConfig = mod.default ?? mod;
      return cfg;
    } catch (err) {
      throw new Error(
        `Failed to load config from ${filename}: ${(err as Error).message}`
      );
    }
  }

  return null;
}

export function getPreset(preset: Preset): ApictxConfig {
  return structuredClone(PRESETS[preset]);
}

export function mergeConfig(
  base: ApictxConfig,
  overrides: Partial<ApictxConfig>
): ApictxConfig {
  return {
    ...base,
    ...overrides,
    structure: { ...base.structure, ...(overrides.structure ?? {}) },
    prisma: { ...base.prisma, ...(overrides.prisma ?? {}) },
    output: { ...base.output, ...(overrides.output ?? {}) },
  };
}

export function generateConfigSource(preset: Preset): string {
  const cfg = PRESETS[preset];
  return `import type { ApictxConfig } from "apictx"

const config: ApictxConfig = ${JSON.stringify(cfg, null, 2)}

export default config
`;
}

export const PRESET_NAMES: Preset[] = ["arkos", "express", "nestjs", "custom"];
