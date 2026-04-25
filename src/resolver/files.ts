import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { glob } from "glob";
import type { ApictxConfig, ResolvedPaths } from "../types.ts";

function interpolate(pattern: string, moduleName: string): string {
  return pattern.replace(/\{module\}/g, moduleName);
}

function resolvePattern(
  cwd: string,
  sourceRoot: string,
  pattern: string,
  moduleName: string
): string | undefined {
  const interpolated = interpolate(pattern, moduleName);
  const full = resolve(cwd, sourceRoot, interpolated);

  if (existsSync(full)) return full;

  // Try case variations
  const variations = [
    moduleName,
    moduleName.toLowerCase(),
    moduleName.toUpperCase(),
    toPascalCase(moduleName),
  ];

  for (const v of variations) {
    const p = resolve(cwd, sourceRoot, interpolate(pattern, v));
    if (existsSync(p)) return p;
  }

  return undefined;
}

async function resolveDir(
  cwd: string,
  sourceRoot: string,
  pattern: string,
  moduleName: string
): Promise<string[]> {
  const interpolated = interpolate(pattern, moduleName);
  const full = resolve(cwd, sourceRoot, interpolated);

  if (!existsSync(full)) return [];

  // It's a directory — get all .ts files inside
  if (
    full.endsWith("/") ||
    (existsSync(full) && readdirSync(full).length > 0)
  ) {
    const files = await glob("**/*.ts", { cwd: full, absolute: true });
    return files;
  }

  return [];
}

export async function resolvePaths(
  cwd: string,
  config: ApictxConfig,
  moduleName: string
): Promise<ResolvedPaths> {
  const { sourceRoot, structure } = config;
  const result: ResolvedPaths = { dtos: [] };

  if (structure.controllers) {
    result.controller = resolvePattern(
      cwd,
      sourceRoot,
      structure.controllers,
      moduleName
    );
  }

  if (structure.services) {
    result.service = resolvePattern(
      cwd,
      sourceRoot,
      structure.services,
      moduleName
    );
  }

  if (structure.routers) {
    result.router = resolvePattern(
      cwd,
      sourceRoot,
      structure.routers,
      moduleName
    );
  }

  if (structure.dtos) {
    const pattern = structure.dtos;
    if (pattern.endsWith("/")) {
      result.dtos = await resolveDir(cwd, sourceRoot, pattern, moduleName);
    } else {
      const single = resolvePattern(cwd, sourceRoot, pattern, moduleName);
      if (single) result.dtos = [single];
    }
  }

  return result;
}

export async function fuzzyFindModule(
  cwd: string,
  sourceRoot: string,
  moduleName: string
): Promise<ResolvedPaths> {
  const root = resolve(cwd, sourceRoot);
  const lower = moduleName.toLowerCase();
  const pascal = toPascalCase(moduleName);

  const patterns = [
    `**/*${lower}*.controller.ts`,
    `**/*${pascal}*.controller.ts`,
    `**/*${lower}*.service.ts`,
    `**/*${pascal}*.service.ts`,
    `**/*${lower}*.router.ts`,
    `**/*${lower}*.route.ts`,
    `**/*${lower}*.routes.ts`,
    `**/*${pascal}*.router.ts`,
  ];

  const allFiles = await glob(patterns, { cwd: root, absolute: true });

  const result: ResolvedPaths = { dtos: [] };

  for (const file of allFiles) {
    const base = file.toLowerCase();
    if (base.includes("controller") && !result.controller) {
      result.controller = file;
    } else if (base.includes("service") && !result.service) {
      result.service = file;
    } else if (base.includes("router") || base.includes("route")) {
      if (!result.router) result.router = file;
    }
  }

  // Find dtos
  const dtoPatterns = [
    `**/${lower}/dto*/**/*.ts`,
    `**/${lower}/dtos/**/*.ts`,
    `**/dto*/*${lower}*.ts`,
    `**/*${lower}*dto*.ts`,
  ];
  result.dtos = await glob(dtoPatterns, { cwd: root, absolute: true });

  return result;
}

export function toPascalCase(str: string): string {
  return str
    .split(/[-_\s]/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join("");
}

export function toCamelCase(str: string): string {
  const pascal = toPascalCase(str);
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}

export function toPlural(str: string): string {
  const lower = str.toLowerCase();
  if (lower.endsWith("y")) return lower.slice(0, -1) + "ies";
  if (lower.endsWith("s") || lower.endsWith("x") || lower.endsWith("z"))
    return lower + "es";
  return lower + "s";
}
