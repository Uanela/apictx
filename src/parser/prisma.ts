import path from "node:path";
import {
  PrismaSchema,
  PrismaModel,
  PrismaEnum,
  PrismaField,
} from "./types/prisma.types";
import fs from "node:fs";

function camelCase(str: string): string {
  return str
    .replace(/[-_\s]+(.)?/g, (_, c) => (c ? c.toUpperCase() : ""))
    .replace(/^(.)/, (c) => c.toLowerCase());
}

function pascalCase(str: string): string {
  const cc = camelCase(str);
  return cc.charAt(0).toUpperCase() + cc.slice(1);
}

interface SchemaConfig {
  generatorProvider: string;
  datasourceProvider: string;
  datasourceUrl: string;
}

export class PrismaSchemaParser {
  compositeTypes: PrismaModel[] = [];
  enums: PrismaEnum[] = [];
  models: PrismaModel[] = [];
  prismaSchemasContent: string = "";
  parsed: boolean = false;
  config: SchemaConfig;
  warningNotLogged = true;

  constructor() {
    this.parse();
    this.config = this.parseSchemaConfig();
  }

  parse(
    { override }: { override: boolean } = { override: false }
  ): PrismaSchema {
    if (!this.parsed || override) {
      this.compositeTypes = this.extractCompositeTypes();
      this.enums = this.extractEnums();
      this.models = this.extractModels();
      this.parsed = true;
    }

    return {
      models: this.models,
      enums: this.enums,
    };
  }

  private extractCompositeTypes(): PrismaModel[] {
    const typeRegex = /type\s+\w+\s*\{((?:[^{}]*(?:\{[^{}]*\}[^{}]*)*)*)\}/g;
    const schema = this.getPrismaSchemasContent() || "";
    const blocks = schema.match(typeRegex) || [];
    return blocks
      .map((block) => this.parseModelBlock(block, /type\s+(\w+)/))
      .filter(Boolean) as PrismaModel[];
  }

  private extractEnums(): PrismaEnum[] {
    const enums: PrismaEnum[] = [];
    const schema = this.getPrismaSchemasContent() || "";
    const enumBlocks = schema.match(/enum\s+\w+\s*\{[^}]*\}/g) || [];

    for (const block of enumBlocks) {
      const enumObj = this.parseEnumBlock(block);
      if (enumObj) {
        enums.push(enumObj);
      }
    }

    return enums;
  }

  private parseEnumBlock(block: string): PrismaEnum | null {
    const nameMatch = block.match(/enum\s+(\w+)/);
    if (!nameMatch) return null;

    const name = nameMatch[1];
    const values = block
      .split("\n")
      .map((line) => line.trim())
      .filter(
        (line) =>
          line &&
          !line.startsWith("enum") &&
          !line.startsWith("{") &&
          !line.startsWith("}")
      )
      .map((line) => line.replace(/,$/, ""));

    return { name, values };
  }

  private extractModels(): PrismaModel[] {
    const models: PrismaModel[] = [];
    const modelBlocks = this.extractModelBlocks();

    for (const block of modelBlocks) {
      const model = this.parseModelBlock(block);
      if (model) {
        models.push(model);
      }
    }

    return models;
  }

  private extractModelBlocks(): string[] {
    const modelRegex = /model\s+\w+\s*\{((?:[^{}]*(?:\{[^{}]*\}[^{}]*)*)*)\}/g;
    const schema = this.getPrismaSchemasContent() || "";
    return schema.match(modelRegex) || [];
  }

  private parseModelBlock(
    block: string,
    reg: RegExp = /model\s+(\w+)/
  ): PrismaModel | null {
    const nameMatch = block.match(reg);
    if (!nameMatch) return null;

    const name = nameMatch[1];
    const fields = this.parseFields(block);

    const mapMatch = block.match(/@@map\s*\(\s*"([^"]+)"\s*\)/);
    const mapName = mapMatch ? mapMatch[1] : undefined;

    return { name, fields, mapName };
  }

  private parseFields(block: string): PrismaField[] {
    const fields: PrismaField[] = [];
    const fieldLines = block
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("{") && !line.startsWith("}"));

    for (const line of fieldLines) {
      if (line.startsWith("//") || line.startsWith("@@")) continue;
      if (/^model\s+\w+\s*\{/.test(line)) continue;
      if (/^type\s+\w+\s*\{/.test(line)) continue;

      const field = this.parseFieldLine(line);
      if (field) {
        fields.push(field);
      }
    }

    return fields;
  }

  private parseFieldLine(line: string): PrismaField | null {
    const fieldMatch = line.match(/^(\w+)\s+(\w+(?:\[\])?)\??\s*(.*)/);
    if (!fieldMatch) return null;

    const [, name, typeWithArray, attributesStr] = fieldMatch;
    const isArray = typeWithArray.endsWith("[]");
    const type = isArray ? typeWithArray.slice(0, -2) : typeWithArray;
    const isOptional = line.includes("?");

    const attributes = attributesStr
      .split(/\s+/)
      .filter((attr) => attr.startsWith("@"));

    let defaultValue: any = undefined;
    const defaultMatch = attributesStr.match(/@default\(([^)]+)\)/);
    if (defaultMatch) {
      defaultValue = this.parseDefaultValue(defaultMatch[1]);
    }

    let foreignKeyField = "";
    const relationMatch = attributesStr.match(
      /@relation\([^)]*fields:\s*\[([^\]]+)\]/
    );
    if (relationMatch)
      foreignKeyField = relationMatch[1].trim().replace(/['"]/g, "");

    let foreignReferenceField = "";
    const foreignReferenceFieldMatch = attributesStr.match(
      /@relation\([^)]*references:\s*\[([^\]]+)\]/
    );
    if (foreignReferenceFieldMatch)
      foreignReferenceField = foreignReferenceFieldMatch[1]
        .trim()
        .replace(/['"]/g, "");

    const isId = attributes.some((attr) => attr.startsWith("@id"));
    const isUnique = attributes.some((attr) => attr.startsWith("@unique"));
    const models = this.models;

    return {
      name,
      type,
      isOptional,
      isRelation:
        models.map((model) => model.name).includes(type) ||
        this.getPrismaSchemasContent().includes(`model ${type} {`),
      isCompositeType: this.compositeTypes.map((t) => t.name).includes(type),
      isArray,
      foreignKeyField,
      foreignReferenceField,
      defaultValue,
      isId,
      isUnique,
      attributes,
      rawLine: line.trim(),
    };
  }

  private parseDefaultValue(defaultStr: string): any {
    defaultStr = defaultStr.trim();
    if (defaultStr.startsWith("[")) {
      return defaultStr.replace("[", "").replace("]", "").split(",");
    }
    if (defaultStr.startsWith('"') && defaultStr.endsWith('"'))
      return defaultStr.slice(1, -1);
    if (defaultStr === "true") return true;
    if (defaultStr === "false") return false;
    if (/^-?\d+$/.test(defaultStr)) return parseInt(defaultStr, 10);
    if (/^-?\d+\.\d+$/.test(defaultStr)) return parseFloat(defaultStr);
    if (!defaultStr.includes("(")) return defaultStr;
    if (defaultStr.includes("(")) return undefined;
    return defaultStr;
  }

  getPrismaSchemasContent(): string {
    if (this.prismaSchemasContent) return this.prismaSchemasContent;

    const models: string[] = [];
    const modelRegex = /model\s+(\w+)\s*{/g;

    const prismaContent: string[] = [];
    const prismaPath = path.resolve(process.cwd(), "prisma");

    const files = this.getAllPrismaFiles(prismaPath);

    for (const file of files) {
      const content = fs.readFileSync(file, "utf-8");
      if (!prismaContent?.includes?.(content)) prismaContent.push(content);
    }

    const content = prismaContent
      .join("\n")
      .replace(modelRegex, (_, modelName) => {
        if (!models?.includes?.(modelName))
          models.push(camelCase(modelName.trim()));
        return `model ${modelName} {`;
      });

    return content;
  }

  generatePrismaModel(options: {
    modelName: { pascal: string; camel: string; kebab: string };
  }): string {
    const { modelName } = options;
    if (!modelName)
      throw new Error("Model name is required for Prisma model template");

    const allModels = prismaSchemaParser.models;
    if (allModels.length === 0)
      throw new Error("No models found in Prisma schema for reference.");

    const timestampFields = [
      "id",
      "createdAt",
      "updatedAt",
      "create_at",
      "update_at",
      "deletedAt",
      "deleted_at",
    ];

    const commonFieldsMap = new Map<string, PrismaField>();
    let allModelsHaveMap = allModels.length > 0;

    if (allModels.length === 1) {
      const singleModel = allModels[0];
      if (!singleModel.mapName) allModelsHaveMap = false;

      for (const field of singleModel.fields) {
        if (timestampFields.includes(field.name)) {
          commonFieldsMap.set(field.name, field);
        }
      }
    } else if (allModels.length > 0) {
      const firstModel = allModels[0];
      if (!firstModel.mapName) allModelsHaveMap = false;

      for (const field of firstModel.fields) {
        commonFieldsMap.set(field.name, field);
      }

      for (let i = 1; i < allModels.length; i++) {
        const currentModel = allModels[i];
        if (!currentModel.mapName) allModelsHaveMap = false;
        const currentFieldNames = new Set(
          currentModel.fields.map((f) => f.name)
        );

        for (const fieldName of commonFieldsMap.keys()) {
          if (!currentFieldNames.has(fieldName)) {
            commonFieldsMap.delete(fieldName);
          }
        }
      }
    }

    const fields = Array.from(commonFieldsMap.values());
    const fieldDefinitions = fields
      .map((field) => (field.rawLine ? `  ${field.rawLine}` : null))
      .filter(Boolean)
      .join("\n");

    const mapDirective = allModelsHaveMap
      ? `\n\n  @@map("${modelName.kebab}")`
      : "";

    return `model ${modelName.pascal} {\n${fieldDefinitions}${mapDirective}\n}\n`;
  }

  private getAllPrismaFiles(dirPath: string, fileList: string[] = []) {
    try {
      const files = fs.readdirSync(dirPath);

      files?.forEach((file) => {
        const filePath = path.join(dirPath, file);
        const stat = fs.statSync(filePath);

        if (stat.isDirectory() && file !== "migrations") {
          fileList = this.getAllPrismaFiles(filePath, fileList);
        } else if (stat.isFile() && file.endsWith(".prisma")) {
          fileList.push(filePath);
        }
      });

      return fileList;
    } catch {
      return [];
    }
  }

  parseSchemaConfig(): SchemaConfig {
    const config: SchemaConfig = {
      generatorProvider: "",
      datasourceProvider: "",
      datasourceUrl: "",
    };

    const lines = this.getPrismaSchemasContent().split("\n");
    let inGenerator = false;
    let inDatasource = false;
    let braceCount = 0;

    for (const line of lines) {
      const trimmed = line.trim();

      if (trimmed.startsWith("//") || trimmed.startsWith("#")) continue;

      if (trimmed.startsWith("generator")) {
        inGenerator = true;
        continue;
      }

      if (trimmed.startsWith("datasource")) {
        inDatasource = true;
        continue;
      }

      if (trimmed.includes("{")) braceCount++;
      if (trimmed.includes("}")) braceCount--;

      if (braceCount === 0) {
        if (inGenerator && trimmed.includes("}")) inGenerator = false;
        if (inDatasource && trimmed.includes("}")) inDatasource = false;
      }

      if (inGenerator && trimmed.includes("provider")) {
        const match = trimmed.match(/provider\s*=\s*"([^"]+)"/);
        if (match) config.generatorProvider = match[1];
      }

      if (inDatasource && trimmed.includes("provider")) {
        const match = trimmed.match(/provider\s*=\s*"([^"]+)"/);
        if (match) config.datasourceProvider = match[1];
      }

      if (inDatasource && trimmed.includes("url")) {
        const match = trimmed.match(/url\s*=\s*(env\("([^"]+)"\)|"([^"]+)")/);
        if (match) config.datasourceUrl = match[1];
      }
    }

    return config;
  }

  isEnum(typeName: string): boolean {
    return this.enums.some((e) => e.name === typeName);
  }

  isModel(typeName: string): boolean {
    return this.models.some((m) => m.name === typeName);
  }

  getModelUniqueFields(modelName: string) {
    return this.models
      .find(({ name }) => pascalCase(name) === pascalCase(modelName))
      ?.fields.filter(({ isUnique }) => isUnique);
  }

  getModelRelations(modelName: string) {
    return this.models
      .find((model) => pascalCase(model.name) === pascalCase(modelName))
      ?.fields.filter((field) => field.isRelation);
  }

  getModelsAsArrayOfStrings() {
    return this.models.map(({ name }) => name);
  }

  getField(criteria: Partial<PrismaField>): PrismaField | undefined {
    return this.models
      .reduce((acc, model) => {
        acc.push(...model.fields);
        return acc;
      }, [] as PrismaField[])
      .find((field) => {
        return Object.keys(criteria).every((key) => {
          return (
            field[key as keyof PrismaField] ===
            criteria[key as keyof PrismaField]
          );
        });
      });
  }
}

const prismaSchemaParser = new PrismaSchemaParser();

export default prismaSchemaParser;
