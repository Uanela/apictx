import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { ModuleContext, ApictxConfig, GenerateOptions } from "./types.ts";
import {
  resolvePaths,
  fuzzyFindModule,
  toPascalCase,
  toCamelCase,
  toPlural,
} from "./resolver/files.ts";
import {
  findPrismaSchema,
  readFullSchema,
  extractModel,
  extractRelatedModels,
} from "./resolver/prisma.ts";
import { loadOpenAPI, filterRoutesByModule } from "./parser/openapi.ts";
import { parseTypeScriptFile } from "./parser/typescript.ts";
import { buildMarkdown } from "./output/markdown.ts";

export async function buildContext(
  cwd: string,
  config: ApictxConfig,
  options: GenerateOptions
): Promise<ModuleContext> {
  const { module: moduleName, openapi: specPath, extra = [] } = options;

  if (options.verbose) console.log(`[apictx] Resolving module: ${moduleName}`);

  // Module name variants
  const module = {
    name: moduleName.toLowerCase(),
    pascal: toPascalCase(moduleName),
    plural: toPlural(moduleName),
    camel: toCamelCase(moduleName),
  };

  // Parse OpenAPI
  if (options.verbose)
    console.log(`[apictx] Loading OpenAPI spec: ${specPath}`);
  const doc = loadOpenAPI(specPath, cwd);
  const { routes, schemas } = filterRoutesByModule(doc, moduleName);

  if (options.verbose) console.log(`[apictx] Found ${routes.length} routes`);

  // Resolve source files
  let resolved = await resolvePaths(cwd, config, moduleName);

  // If config patterns didn't find anything, fall back to fuzzy search
  const foundAny = resolved.controller || resolved.service || resolved.router;
  if (!foundAny) {
    if (options.verbose)
      console.log(
        `[apictx] Config patterns found nothing, falling back to fuzzy search`
      );
    resolved = await fuzzyFindModule(cwd, config.sourceRoot, moduleName);
  }

  if (options.verbose) {
    console.log(`[apictx] Controller: ${resolved.controller ?? "not found"}`);
    console.log(`[apictx] Service: ${resolved.service ?? "not found"}`);
    console.log(`[apictx] Router: ${resolved.router ?? "not found"}`);
    console.log(`[apictx] DTOs: ${resolved.dtos.length} files`);
  }

  // Parse source files
  const code: ModuleContext["code"] = {
    dtos: [],
    extra: [],
  };

  if (resolved.controller && existsSync(resolved.controller)) {
    code.controller = parseTypeScriptFile(resolved.controller);
  }
  if (resolved.service && existsSync(resolved.service)) {
    code.service = parseTypeScriptFile(resolved.service);
  }
  if (resolved.router && existsSync(resolved.router)) {
    code.router = parseTypeScriptFile(resolved.router);
  }
  for (const dto of resolved.dtos) {
    if (existsSync(dto)) code.dtos.push(parseTypeScriptFile(dto));
  }
  for (const extraPath of extra) {
    const full = resolve(cwd, extraPath);
    if (existsSync(full)) code.extra.push(parseTypeScriptFile(full));
  }

  // Prisma
  const database: ModuleContext["database"] = { relatedModels: [] };

  const schemaPath = await findPrismaSchema(cwd, config.prisma?.schema);
  if (schemaPath) {
    if (options.verbose) console.log(`[apictx] Prisma schema: ${schemaPath}`);
    database.schemaPath = schemaPath;
    const schemaContent = await readFullSchema(schemaPath, cwd);
    const model = extractModel(schemaContent, moduleName);

    if (model) {
      database.model = model;
      database.relatedModels = extractRelatedModels(
        schemaContent,
        model.relations
      );
    } else if (options.verbose) {
      console.log(`[apictx] No Prisma model found for: ${module.pascal}`);
    }
  } else if (options.verbose) {
    console.log(`[apictx] No Prisma schema found`);
  }

  return {
    module,
    openapi: { routes, schemas, specPath },
    code,
    database,
    config,
  };
}

export async function generateAndWrite(
  cwd: string,
  config: ApictxConfig,
  options: GenerateOptions
): Promise<string> {
  const ctx = await buildContext(cwd, config, options);
  const md = buildMarkdown(ctx);

  // Determine output path
  const outputDir = options.output
    ? resolve(cwd, options.output)
    : resolve(cwd, config.output?.dir ?? ".apictx");

  const filename = config.output?.filename
    ? config.output.filename.replace("{module}", ctx.module.name)
    : `${ctx.module.name}.context.md`;

  const outPath = resolve(outputDir, filename);

  mkdirSync(outputDir, { recursive: true });
  writeFileSync(outPath, md, "utf-8");

  return outPath;
}
