export interface ApictxConfig {
  sourceRoot: string;
  openapi?: string;
  structure: {
    controllers?: string;
    services?: string;
    routers?: string;
    dtos?: string;
  };
  prisma?: {
    schema?: string; // override auto-detection
  };
  output?: {
    dir?: string;
    filename?: string; // default: {module}.context.md
  };
}

export interface Route {
  method: string;
  path: string;
  operationId?: string;
  summary?: string;
  security?: string[];
  parameters?: Parameter[];
  requestBody?: RequestBodyInfo;
  responses?: Record<string, string>;
  tags?: string[];
}

export interface Parameter {
  name: string;
  in: "path" | "query" | "header" | "cookie";
  required: boolean;
  type: string;
  description?: string;
}

export interface RequestBodyInfo {
  required: boolean;
  contentType: string;
  schema?: string;
}

export interface CodeFile {
  path: string;
  content: string;
  exports: string[];
  methods: MethodSignature[];
}

export interface MethodSignature {
  name: string;
  params: string;
  returnType?: string;
  isAsync: boolean;
  decorators?: string[];
}

export interface PrismaModel {
  name: string;
  block: string;
  relations: string[]; // names of related models
}

export interface ModuleContext {
  module: {
    name: string;
    pascal: string;
    plural: string;
    camel: string;
  };
  openapi: {
    routes: Route[];
    schemas: Record<string, string>;
    specPath: string;
  };
  code: {
    controller?: CodeFile;
    service?: CodeFile;
    router?: CodeFile;
    dtos: CodeFile[];
    extra: CodeFile[]; // manually added files
  };
  database: {
    schemaPath?: string;
    model?: PrismaModel;
    relatedModels: PrismaModel[];
  };
  config: ApictxConfig;
}

export interface ResolvedPaths {
  controller?: string;
  service?: string;
  router?: string;
  dtos: string[];
}

export type Preset = "arkos" | "express" | "nestjs" | "custom";

export interface InitOptions {
  preset: Preset;
  force?: boolean;
}

export interface GenerateOptions {
  module: string;
  openapi: string;
  extra?: string[];
  output?: string;
  verbose?: boolean;
}
