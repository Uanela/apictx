import type { PrismaModel as ApictxPrismaModel } from "../types.ts";
import { toPascalCase } from "./files.s";

// The parser uses process.cwd() to find the prisma folder — so we
// instantiate it fresh, scoped to the target project cwd.
export async function getPrismaContext(
  moduleName: string,
  verbose?: boolean
): Promise<{
  schemaFound: boolean;
  model: ApictxPrismaModel | null;
  relatedModels: ApictxPrismaModel[];
}> {
  const { PrismaSchemaParser } = await import("../prisma-parser/parser.ts");
  const parser = new PrismaSchemaParser();

  const schemaContent = parser.getPrismaSchemasContent();
  if (!schemaContent) {
    return { schemaFound: false, model: null, relatedModels: [] };
  }

  const pascal = toPascalCase(moduleName);
  const prismaModel = parser.models.find((m) => m.name === pascal);

  if (!prismaModel) {
    if (verbose) console.log(`[apictx] No Prisma model found for: ${pascal}`);
    return { schemaFound: true, model: null, relatedModels: [] };
  }

  const relationFields = parser.getModelRelations(pascal) ?? [];
  const relatedModelNames = relationFields
    .map((f) => f.type)
    .filter((t) => parser.isModel(t));

  const relatedModels: ApictxPrismaModel[] = relatedModelNames
    .map((name) => {
      const m = parser.models.find((pm) => pm.name === name);
      if (!m) return null;
      return modelToApictx(m, schemaContent);
    })
    .filter((m): m is ApictxPrismaModel => m !== null);

  return {
    schemaFound: true,
    model: modelToApictx(prismaModel, schemaContent),
    relatedModels,
  };
}

function modelToApictx(
  m: {
    name: string;
    fields: { name: string; type: string; isRelation: boolean }[];
  },
  schemaContent: string
): ApictxPrismaModel {
  const block = extractRawBlock(schemaContent, m.name);
  const relations = m.fields.filter((f) => f.isRelation).map((f) => f.type);

  return { name: m.name, block: block ?? `model ${m.name} { ... }`, relations };
}

function extractRawBlock(schema: string, modelName: string): string | null {
  const lines = schema.split("\n");
  let inside = false;
  let depth = 0;
  const collected: string[] = [];

  for (const line of lines) {
    if (!inside) {
      if (new RegExp(`^\\s*model\\s+${modelName}\\s*\\{`).test(line)) {
        inside = true;
        depth = 1;
        collected.push(line);
      }
      continue;
    }
    collected.push(line);
    for (const ch of line) {
      if (ch === "{") depth++;
      else if (ch === "}") depth--;
    }
    if (depth <= 0) break;
  }

  return inside ? collected.join("\n") : null;
}
