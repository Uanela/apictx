import { readFileSync, existsSync } from "node:fs";
import { resolve, extname } from "node:path";
import yaml from "js-yaml";
import type { Route, Parameter, RequestBodyInfo } from "../types.ts";

type OpenAPIDoc = {
  paths?: Record<string, Record<string, OpenAPIOperation>>;
  components?: {
    schemas?: Record<string, unknown>;
    securitySchemes?: Record<string, unknown>;
  };
};

type OpenAPIOperation = {
  operationId?: string;
  summary?: string;
  description?: string;
  tags?: string[];
  security?: Record<string, string[]>[];
  parameters?: OpenAPIParameter[];
  requestBody?: {
    required?: boolean;
    content?: Record<string, { schema?: unknown }>;
  };
  responses?: Record<string, { description?: string }>;
};

type OpenAPIParameter = {
  name: string;
  in: string;
  required?: boolean;
  schema?: { type?: string };
  description?: string;
};

export function loadOpenAPI(specPath: string, cwd: string): OpenAPIDoc {
  const full = resolve(cwd, specPath);
  if (!existsSync(full)) {
    throw new Error(`OpenAPI spec not found: ${full}`);
  }

  const content = readFileSync(full, "utf-8");
  const ext = extname(full).toLowerCase();

  if (ext === ".yaml" || ext === ".yml") {
    return yaml.load(content) as OpenAPIDoc;
  }

  return JSON.parse(content) as OpenAPIDoc;
}

export function filterRoutesByModule(
  doc: OpenAPIDoc,
  moduleName: string,
  extraPaths: string[] = []
): { routes: Route[]; schemas: Record<string, string> } {
  const lower = moduleName.toLowerCase();
  const paths = doc.paths ?? {};
  const routes: Route[] = [];

  // Build path matchers
  const matchPath = (path: string): boolean => {
    if (path.toLowerCase().includes(`/${lower}`)) return true;
    return extraPaths.some((ep) => path.startsWith(ep));
  };

  for (const [path, methods] of Object.entries(paths)) {
    if (!matchPath(path)) continue;

    for (const [method, operation] of Object.entries(methods)) {
      if (
        ["get", "post", "put", "patch", "delete", "options", "head"].indexOf(
          method
        ) === -1
      )
        continue;

      const op = operation as OpenAPIOperation;
      const security = op.security?.flatMap(Object.keys) ?? [];

      const parameters: Parameter[] = (op.parameters ?? []).map(
        (p: OpenAPIParameter) => ({
          name: p.name,
          in: p.in as Parameter["in"],
          required: p.required ?? false,
          type: (p.schema as any)?.type ?? "unknown",
          description: p.description,
        })
      );

      let requestBody: RequestBodyInfo | undefined;
      if (op.requestBody) {
        const contentTypes = Object.keys(op.requestBody.content ?? {});
        requestBody = {
          required: op.requestBody.required ?? false,
          contentType: contentTypes[0] ?? "application/json",
          schema: op.requestBody.content
            ? JSON.stringify(
                op.requestBody.content[contentTypes[0]]?.schema ?? {},
                null,
                2
              )
            : undefined,
        };
      }

      const responses: Record<string, string> = {};
      for (const [status, resp] of Object.entries(op.responses ?? {})) {
        responses[status] = (resp as any).description ?? status;
      }

      routes.push({
        method: method.toUpperCase(),
        path,
        operationId: op.operationId,
        summary: op.summary,
        tags: op.tags,
        security: security.length > 0 ? security : undefined,
        parameters: parameters.length > 0 ? parameters : undefined,
        requestBody,
        responses,
      });
    }
  }

  // Extract schemas referenced by module
  const schemas: Record<string, string> = {};
  const components = doc.components?.schemas ?? {};
  for (const [name, schema] of Object.entries(components)) {
    if (name.toLowerCase().includes(lower)) {
      schemas[name] = JSON.stringify(schema, null, 2);
    }
  }

  return { routes, schemas };
}
