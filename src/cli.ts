import { Command } from "commander";
import { runInit } from "./commands/init.ts";
import { runGenerate } from "./commands/generate.ts";

const cwd = process.cwd();

const program = new Command();

program
  .name("apictx")
  .description("Generate LLM-ready context from your API module")
  .version("0.1.0");

// Default command: generate (no subcommand needed)
program
  .option("-m, --module <name>", "Module name (e.g. product)")
  .option("-p, --openapi <path>", "Path to OpenAPI spec (json or yaml)")
  .option(
    "-e, --extra <paths...>",
    "Extra files to include (e.g. create-product.ts)"
  )
  .option("-o, --output <dir>", "Output directory (default: .apictx)")
  .option("--preset <name>", "Use a built-in preset: arkos | express | nestjs")
  .option("-v, --verbose", "Verbose output")
  .action(async (opts) => {
    // If no module/openapi, show help
    if (!opts.module && !opts.openapi) {
      program.help();
      return;
    }

    await runGenerate({
      cwd,
      module: opts.module,
      openapi: opts.openapi,
      extra: opts.extra,
      output: opts.output,
      preset: opts.preset,
      verbose: opts.verbose,
    });
  });

// Init subcommand
program
  .command("init")
  .description("Generate apictx.config.ts in the current directory")
  .option(
    "--preset <name>",
    "Preset to use: arkos | express | nestjs | custom",
    "custom"
  )
  .option("--force", "Overwrite existing config")
  .action(async (opts) => {
    await runInit({ cwd, preset: opts.preset, force: opts.force });
  });

program.parseAsync(process.argv);
