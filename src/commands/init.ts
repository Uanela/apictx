import { existsSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { generateConfigSource, PRESET_NAMES } from "../config.ts";
import type { Preset } from "../types.ts";

export async function runInit(options: {
  preset?: string;
  force?: boolean;
  cwd: string;
}): Promise<void> {
  const { cwd, force = false } = options;
  const preset = (options.preset ?? "custom") as Preset;

  if (!PRESET_NAMES.includes(preset)) {
    console.error(
      `Unknown preset: ${preset}. Available: ${PRESET_NAMES.join(", ")}`
    );
    process.exit(1);
  }

  const configPath = resolve(cwd, "apictx.config.ts");

  if (existsSync(configPath) && !force) {
    console.error(`Config already exists: apictx.config.ts`);
    console.error(`Use --force to overwrite.`);
    process.exit(1);
  }

  const source = generateConfigSource(preset);
  writeFileSync(configPath, source, "utf-8");

  console.log(`✓ Created apictx.config.ts (preset: ${preset})`);
  console.log(``);
  console.log(`Edit the config to match your project structure, then run:`);
  console.log(`  apictx -m <module> -p <openapi-spec>`);
}
