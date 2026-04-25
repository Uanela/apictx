import { readFileSync } from "node:fs";
import type { CodeFile, MethodSignature } from "../types.ts";

export function parseTypeScriptFile(filePath: string): CodeFile {
  const content = readFileSync(filePath, "utf-8");
  const exports = extractExports(content);
  const methods = extractMethods(content);

  return { path: filePath, content, exports, methods };
}

function extractExports(content: string): string[] {
  const exports: string[] = [];

  // export function foo / export async function foo
  const fnMatches = content.matchAll(
    /^export\s+(?:async\s+)?function\s+(\w+)/gm
  );
  for (const m of fnMatches) exports.push(m[1]);

  // export const foo = / export const foo: Type =
  const constMatches = content.matchAll(/^export\s+const\s+(\w+)/gm);
  for (const m of constMatches) exports.push(m[1]);

  // export class Foo
  const classMatches = content.matchAll(
    /^export\s+(?:abstract\s+)?class\s+(\w+)/gm
  );
  for (const m of classMatches) exports.push(m[1]);

  // export default
  if (/^export\s+default/m.test(content)) exports.push("default");

  // export { foo, bar }
  const namedMatches = content.matchAll(/^export\s+\{([^}]+)\}/gm);
  for (const m of namedMatches) {
    const names = m[1].split(",").map((n) =>
      n
        .trim()
        .split(/\s+as\s+/)
        .pop()!
        .trim()
    );
    exports.push(...names.filter(Boolean));
  }

  return [...new Set(exports)];
}

function extractMethods(content: string): MethodSignature[] {
  const methods: MethodSignature[] = [];

  // Class methods: [decorators] [async] methodName(params): returnType
  const methodRegex =
    /(?:((?:\s*@\w+(?:\([^)]*\))?\s*)+)\n\s*)?(?:public\s+|private\s+|protected\s+)?(?:static\s+)?(async\s+)?(\w+)\s*\(([^)]*)\)\s*(?::\s*([^{;]+?))?(?:\s*\{|\s*=>)/gm;

  let match: RegExpExecArray | null;
  while ((match = methodRegex.exec(content)) !== null) {
    const decoratorsRaw = match[1] ?? "";
    const isAsync = !!match[2];
    const name = match[3];
    const params = match[4].replace(/\s+/g, " ").trim();
    const returnType = match[5]?.trim();

    // Skip common non-method keywords
    if (["if", "for", "while", "switch", "catch"].includes(name)) continue;

    const decorators = decoratorsRaw
      .trim()
      .split("\n")
      .map((d) => d.trim())
      .filter((d) => d.startsWith("@"));

    methods.push({ name, params, returnType, isAsync, decorators });
  }

  // Arrow function methods as class properties
  const arrowPropRegex =
    /(?:public\s+|private\s+|protected\s+)?(?:readonly\s+)?(async\s+)?(\w+)\s*(?::[^=]+)?\s*=\s*(?:async\s+)?\(([^)]*)\)\s*(?::\s*([^=>{]+))?\s*=>/gm;

  while ((match = arrowPropRegex.exec(content)) !== null) {
    const isAsync = !!match[1];
    const name = match[2];
    const params = match[3].replace(/\s+/g, " ").trim();
    const returnType = match[4]?.trim();

    if (["if", "for", "while", "switch", "catch"].includes(name)) continue;
    if (methods.find((m) => m.name === name)) continue;

    methods.push({ name, params, returnType, isAsync, decorators: [] });
  }

  return methods;
}
