import { loadConfig, getPreset } from "../config.ts";
import { generateAndWrite } from "../context.ts";
import type { GenerateOptions } from "../types.ts";

export async function runGenerate(
  options: GenerateOptions & { cwd: string; preset?: string }
): Promise<void> {
  const { cwd, preset } = options;

  if (!options.module) {
    console.error("Error: module name is required (-m <module>)");
    process.exit(1);
  }

  if (!options.openapi) {
    console.error("Error: OpenAPI spec path is required (-p <path>)");
    process.exit(1);
  }

  // Load config
  let config = await loadConfig(cwd);

  if (!config) {
    if (preset) {
      console.warn(`[apictx] No config file found, using preset: ${preset}`);
      config = getPreset(preset as any);
    } else {
      console.warn(
        `[apictx] No apictx.config.ts found. Run 'apictx init' or use --preset.`
      );
      console.warn(`[apictx] Falling back to fuzzy file discovery.`);
      config = {
        sourceRoot: "src",
        structure: {},
        output: { dir: ".apictx" },
      };
    }
  }

  try {
    const outPath = await generateAndWrite(cwd, config, options);
    console.log(`✓ Context written to: ${outPath}`);
    console.log(``);
    console.log(`Paste the file contents into your LLM to generate e2e tests.`);
  } catch (err) {
    console.error(`Error: ${(err as Error).message}`);
    if (options.verbose) console.error((err as Error).stack);
    process.exit(1);
  }
}
