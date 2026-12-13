import { posix } from "node:path";
import { buildSchemaExample } from "./schema-example.js";
import type { DocumentationModel } from "./site.js";

type JsonObject = Record<string, unknown>;

interface ResolvedReference {
  value: unknown;
  file: string;
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== ""
    ? value.trim()
    : undefined;
}

function resolveReference(
  reference: string,
  fromFile: string,
  model: DocumentationModel,
): ResolvedReference | undefined {
  if (
    /^[A-Za-z][A-Za-z0-9+.-]*:/.test(reference) ||
    reference.startsWith("//") ||
    reference.includes("?")
  ) {
    return undefined;
  }

  const hashIndex = reference.indexOf("#");
  const rawPath = hashIndex < 0 ? reference : reference.slice(0, hashIndex);
  const rawFragment = hashIndex < 0 ? "" : reference.slice(hashIndex + 1);
  let file = fromFile;
  let fragment: string;
  try {
    if (rawPath !== "") {
      file = posix.normalize(
        posix.join(posix.dirname(fromFile), decodeURIComponent(rawPath)),
      );
    }
    fragment = decodeURIComponent(rawFragment);
  } catch {
    return undefined;
  }

  const source =
    file === model.specPath
      ? model.specification
      : model.referenceDocuments.find((document) => document.path === file)
          ?.document;
  if (source === undefined) {
    return undefined;
  }
  if (fragment === "") {
    return { value: source, file };
  }
  if (!fragment.startsWith("/")) {
    return undefined;
  }

  let value: unknown = source;
  for (const encodedPart of fragment.slice(1).split("/")) {
    if (/~(?![01])/.test(encodedPart)) {
      return undefined;
    }
    const part = encodedPart.replace(/~1/g, "/").replace(/~0/g, "~");
    if (Array.isArray(value) && /^(0|[1-9]\d*)$/.test(part)) {
      value = value[Number(part)];
    } else if (isObject(value) && Object.hasOwn(value, part)) {
      value = value[part];
    } else {
      return undefined;
    }
    if (value === undefined) {
      return undefined;
    }
  }
  return { value, file };
}

function resolveObject(
  value: unknown,
  fromFile: string,
  model: DocumentationModel,
): { value: JsonObject; file: string } | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  let current = value;
  let file = fromFile;
  const visited = new Set<string>();
  for (let depth = 0; depth < 16; depth += 1) {
    const reference = stringValue(current.$ref);
    if (reference === undefined) {
      return { value: current, file };
    }
    const key = `${file}:${reference}`;
    if (visited.has(key)) {
      return { value: current, file };
    }
    visited.add(key);
    const resolved = resolveReference(reference, file, model);
    if (resolved === undefined || !isObject(resolved.value)) {
      return { value: current, file };
    }
    const siblings = { ...current };
    delete siblings.$ref;
    current = { ...resolved.value, ...siblings };
    file = resolved.file;
  }
  return { value: current, file };
}

function inlineCode(value: string): string {
  const fence = "`".repeat(
    Math.max(
      1,
      ...[...value.matchAll(/`+/g)].map((match) => match[0].length + 1),
    ),
  );
  const padding = value.startsWith("`") || value.endsWith("`") ? " " : "";
  return `${fence}${padding}${value}${padding}${fence}`;
}

function codeBlock(value: unknown): string {
  const contents = JSON.stringify(value, null, 2) ?? String(value);
  const longestFence = Math.max(
    2,
    ...[...contents.matchAll(/`+/g)].map((match) => match[0].length),
  );
  const fence = "`".repeat(longestFence + 1);
  return `${fence}json\n${contents}\n${fence}`;
}

function description(value: unknown): string {
  const text = stringValue(value);
  return text === undefined
    ? ""
    : text.replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function schemaName(schema: unknown): string {
  if (!isObject(schema)) {
    return typeof schema === "boolean"
      ? schema
        ? "any"
        : "never"
      : "unspecified";
  }
  const reference = stringValue(schema.$ref);
  if (reference !== undefined) {
    return decodeURIComponent(reference.split("/").at(-1) ?? reference)
      .replace(/~1/g, "/")
      .replace(/~0/g, "~");
  }
  const type = Array.isArray(schema.type)
    ? schema.type.join(" | ")
    : stringValue(schema.type);
  if (type !== undefined) {
    const format = stringValue(schema.format);
    return format === undefined ? type : `${type} (${format})`;
  }
  for (const composition of ["allOf", "oneOf", "anyOf"] as const) {
    if (Array.isArray(schema[composition])) {
      return schema[composition]
        .map(schemaName)
        .join(composition === "allOf" ? " & " : " | ");
    }
  }
  if (isObject(schema.items)) {
    return `array<${schemaName(schema.items)}>`;
  }
  if (isObject(schema.properties)) {
    return "object";
  }
  return "unspecified";
}

function exampleEntries(
  media: JsonObject,
  schema: unknown,
  fromFile: string,
  model: DocumentationModel,
): Array<{ label: string; value: unknown }> {
  if (Object.hasOwn(media, "example")) {
    return [{ label: "Example", value: media.example }];
  }
  if (isObject(media.examples)) {
    const entries: Array<{ label: string; value: unknown }> = [];
    for (const [name, rawExample] of Object.entries(media.examples)) {
      const resolved = resolveObject(rawExample, fromFile, model);
      if (resolved !== undefined && Object.hasOwn(resolved.value, "value")) {
        entries.push({
          label: stringValue(resolved.value.summary) ?? name,
          value: resolved.value.value,
        });
      }
    }
    if (entries.length > 0) {
      return entries;
    }
  }
  if (isObject(schema)) {
    if (Object.hasOwn(schema, "example")) {
      return [{ label: "Example", value: schema.example }];
    }
    if (Array.isArray(schema.examples) && schema.examples.length > 0) {
      return schema.examples.map((value, index) => ({
        label: `Example ${index + 1}`,
        value,
      }));
    }
  }

  const derived = buildSchemaExample(
    schema,
    fromFile,
    (reference, sourceFile) => resolveReference(reference, sourceFile, model),
  );
  return derived === undefined
    ? []
    : [{ label: "Schema-derived example", value: derived }];
}

function renderMedia(
  mediaType: string,
  rawMedia: unknown,
  fromFile: string,
  model: DocumentationModel,
): string[] {
  const resolved = resolveObject(rawMedia, fromFile, model);
  if (resolved === undefined) {
    return [`- **${mediaType}**`];
  }
  const media = resolved.value;
  const lines = [
    `- **${mediaType}** — schema: ${inlineCode(schemaName(media.schema))}`,
  ];
  const examples = exampleEntries(media, media.schema, resolved.file, model);
  for (const example of examples) {
    lines.push(
      "",
      `  ${example.label}:`,
      "",
      codeBlock(example.value).replace(/^/gm, "  "),
    );
  }
  return lines;
}

function renderParameters(
  pathItem: JsonObject,
  operation: JsonObject,
  fromFile: string,
  model: DocumentationModel,
): string[] {
  const parameters = new Map<string, { value: JsonObject; file: string }>();
  for (const rawParameter of [
    ...(Array.isArray(pathItem.parameters) ? pathItem.parameters : []),
    ...(Array.isArray(operation.parameters) ? operation.parameters : []),
  ]) {
    const resolved = resolveObject(rawParameter, fromFile, model);
    if (resolved === undefined) {
      continue;
    }
    const name = stringValue(resolved.value.name);
    const location = stringValue(resolved.value.in);
    if (name !== undefined && location !== undefined) {
      parameters.set(`${location}:${name}`, resolved);
    }
  }
  if (parameters.size === 0) {
    return [];
  }

  const lines = ["#### Parameters"];
  for (const { value, file } of parameters.values()) {
    const name = stringValue(value.name) ?? "parameter";
    const location = stringValue(value.in) ?? "unknown";
    const required = value.required === true ? "required" : "optional";
    const schema = value.schema;
    const details = [
      `${location}; ${required}; ${schemaName(schema)}`,
      description(value.description),
    ].filter(Boolean);
    lines.push(`- ${inlineCode(name)} — ${details.join("; ")}`);
    const examples = exampleEntries(value, schema, file, model);
    for (const example of examples) {
      lines.push(
        `  - ${example.label}: ${inlineCode(JSON.stringify(example.value))}`,
      );
    }
  }
  return lines;
}

function renderRequestBody(
  rawRequestBody: unknown,
  fromFile: string,
  model: DocumentationModel,
): string[] {
  const resolved = resolveObject(rawRequestBody, fromFile, model);
  if (resolved === undefined) {
    return [];
  }
  const requestBody = resolved.value;
  const lines = ["#### Request body"];
  const requestDescription = description(requestBody.description);
  if (requestDescription !== "") {
    lines.push("", requestDescription);
  }
  if (requestBody.required === true) {
    lines.push("", "Required.");
  }
  if (!isObject(requestBody.content)) {
    return lines;
  }
  for (const [mediaType, media] of Object.entries(requestBody.content)) {
    lines.push(...renderMedia(mediaType, media, resolved.file, model));
  }
  return lines;
}

function renderResponses(
  rawResponses: unknown,
  fromFile: string,
  model: DocumentationModel,
): string[] {
  if (!isObject(rawResponses)) {
    return [];
  }
  const lines = ["#### Responses"];
  for (const [status, rawResponse] of Object.entries(rawResponses)) {
    const resolved = resolveObject(rawResponse, fromFile, model);
    if (resolved === undefined) {
      continue;
    }
    const response = resolved.value;
    const responseDescription = description(response.description);
    lines.push(
      "",
      `##### ${status}${responseDescription ? ` — ${responseDescription}` : ""}`,
    );
    if (isObject(response.content)) {
      for (const [mediaType, media] of Object.entries(response.content)) {
        lines.push(...renderMedia(mediaType, media, resolved.file, model));
      }
    }
    if (
      isObject(response.headers) &&
      Object.keys(response.headers).length > 0
    ) {
      lines.push("", "Headers:");
      for (const [name, rawHeader] of Object.entries(response.headers)) {
        const header = resolveObject(rawHeader, resolved.file, model);
        if (header === undefined) {
          continue;
        }
        const headerDescription = description(header.value.description);
        lines.push(
          `- ${inlineCode(name)} — ${schemaName(header.value.schema)}${headerDescription ? `; ${headerDescription}` : ""}`,
        );
      }
    }
  }
  return lines;
}

function renderOperation(
  method: string,
  path: string,
  pathItem: JsonObject,
  operation: JsonObject,
  model: DocumentationModel,
): string[] {
  const lines = [
    `### ${method.toUpperCase()} ${path}`,
    "",
    stringValue(operation.summary) ?? "No summary provided.",
  ];
  const operationDescription = description(operation.description);
  if (operationDescription !== "") {
    lines.push("", operationDescription);
  }
  const tags = Array.isArray(operation.tags)
    ? operation.tags.filter((tag): tag is string => typeof tag === "string")
    : [];
  const operationId = stringValue(operation.operationId);
  if (tags.length > 0) {
    lines.push("", `**Tags:** ${tags.map(inlineCode).join(", ")}`);
  }
  if (operationId !== undefined) {
    lines.push("", `**Operation ID:** ${inlineCode(operationId)}`);
  }
  if (operation.deprecated === true) {
    lines.push("", "**Deprecated:** Yes");
  }

  const security = operation.security ?? model.specification.security;
  if (Array.isArray(security)) {
    const requirements = security.map((requirement) =>
      isObject(requirement)
        ? Object.keys(requirement).map(inlineCode).join(" + ") || "No auth"
        : "No auth",
    );
    lines.push(
      "",
      `**Authentication:** ${requirements.length === 0 ? "Not required" : requirements.join(" OR ")}`,
    );
  }

  lines.push(
    "",
    ...renderParameters(pathItem, operation, model.specPath, model),
  );
  if (operation.requestBody !== undefined) {
    lines.push(
      "",
      ...renderRequestBody(operation.requestBody, model.specPath, model),
    );
  }
  if (operation.responses !== undefined) {
    lines.push(
      "",
      ...renderResponses(operation.responses, model.specPath, model),
    );
  }
  return lines;
}

function renderSchemas(model: DocumentationModel): string[] {
  const components = isObject(model.specification.components)
    ? model.specification.components
    : {};
  const schemas = isObject(components.schemas) ? components.schemas : {};
  const lines = ["## Schemas"];
  for (const [name, schema] of Object.entries(schemas)) {
    lines.push("", `### ${inlineCode(name)}`);
    if (!isObject(schema)) {
      lines.push(`Schema type: ${schemaName(schema)}.`);
      continue;
    }
    const schemaDescription = description(schema.description);
    if (schemaDescription !== "") {
      lines.push("", schemaDescription);
    }
    const properties = isObject(schema.properties) ? schema.properties : {};
    const required = new Set(
      Array.isArray(schema.required)
        ? schema.required.filter(
            (property): property is string => typeof property === "string",
          )
        : [],
    );
    if (Object.keys(properties).length === 0) {
      lines.push("", `Schema type: ${schemaName(schema)}.`);
      continue;
    }
    lines.push("", "Properties:");
    for (const [property, propertySchema] of Object.entries(properties)) {
      const propertyType = schemaName(propertySchema);
      const requirement = required.has(property) ? "required" : "optional";
      const propertyDescription = isObject(propertySchema)
        ? description(propertySchema.description)
        : "";
      const details = [
        `${propertyType}; ${requirement}`,
        propertyDescription,
      ].filter(Boolean);
      lines.push(`- ${inlineCode(property)} — ${details.join("; ")}`);
      if (isObject(propertySchema)) {
        const example = Object.hasOwn(propertySchema, "example")
          ? propertySchema.example
          : Array.isArray(propertySchema.examples)
            ? propertySchema.examples[0]
            : propertySchema.default;
        if (example !== undefined) {
          lines.push(`  - Example: ${inlineCode(JSON.stringify(example))}`);
        }
      }
    }
  }
  return lines;
}

function renderApiMetadata(model: DocumentationModel): string[] {
  const lines: string[] = [];
  const apiDescription = description(model.api.description);
  if (apiDescription !== "") {
    lines.push("", apiDescription);
  }

  const servers = Array.isArray(model.specification.servers)
    ? model.specification.servers.filter(isObject)
    : [];
  if (servers.length > 0) {
    lines.push("", "## Servers");
    for (const server of servers) {
      const url = stringValue(server.url);
      if (url !== undefined) {
        const serverDescription = description(server.description);
        lines.push(
          `- ${inlineCode(url)}${serverDescription ? ` — ${serverDescription}` : ""}`,
        );
      }
    }
  }

  const components = isObject(model.specification.components)
    ? model.specification.components
    : {};
  const securitySchemes = isObject(components.securitySchemes)
    ? components.securitySchemes
    : {};
  if (Object.keys(securitySchemes).length > 0) {
    lines.push("", "## Authentication schemes");
    for (const [name, value] of Object.entries(securitySchemes)) {
      if (!isObject(value)) {
        continue;
      }
      const details = [
        stringValue(value.type),
        stringValue(value.scheme),
        stringValue(value.bearerFormat)
          ? `format ${stringValue(value.bearerFormat)}`
          : undefined,
        stringValue(value.name)
          ? `parameter ${stringValue(value.name)}`
          : undefined,
        stringValue(value.in) ? `in ${stringValue(value.in)}` : undefined,
      ].filter((detail): detail is string => detail !== undefined);
      const schemeDescription = description(value.description);
      lines.push(
        `- ${inlineCode(name)} — ${details.join("; ") || "scheme"}${schemeDescription ? `; ${schemeDescription}` : ""}`,
      );
      if (isObject(value.flows)) {
        lines.push("", codeBlock(value.flows));
      }
    }
  }

  if (model.api.tags.length > 0) {
    lines.push("", "## Tags");
    for (const tag of model.api.tags) {
      lines.push(
        `- ${inlineCode(tag.name)}${tag.description ? ` — ${description(tag.description)}` : ""}`,
      );
    }
  }
  return lines;
}

export function renderOpenApiMarkdown(model: DocumentationModel): string {
  const lines = [
    `# API Reference: ${stringValue(model.api.title) ?? "API"}`,
    "",
    `- Version: ${model.api.version}`,
    `- OpenAPI: ${model.api.openapiVersion}`,
    `- Source specification: ${model.specPath}`,
    "> Generated from the OpenAPI specification. Examples marked as schema-derived are composed from schema examples, defaults, and enum values; they are illustrative, not captured runtime responses.",
    ...renderApiMetadata(model),
    "",
    "## Endpoints",
  ];
  const paths = isObject(model.specification.paths)
    ? model.specification.paths
    : {};
  const methods = new Set([
    "get",
    "put",
    "post",
    "delete",
    "options",
    "head",
    "patch",
    "trace",
  ]);
  for (const [path, rawPathItem] of Object.entries(paths)) {
    const pathItem = resolveObject(rawPathItem, model.specPath, model);
    if (pathItem === undefined) {
      continue;
    }
    for (const [method, operation] of Object.entries(pathItem.value)) {
      if (!methods.has(method) || !isObject(operation)) {
        continue;
      }
      lines.push(
        "",
        ...renderOperation(method, path, pathItem.value, operation, model),
      );
    }
  }
  lines.push("", ...renderSchemas(model), "");
  return `${lines.join("\n").replace(/\n{3,}/g, "\n\n")}\n`;
}
