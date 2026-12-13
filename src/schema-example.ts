export interface ResolvedSchemaReference {
  value: unknown;
  file: string;
}

export type SchemaReferenceResolver = (
  reference: string,
  fromFile: string,
) => ResolvedSchemaReference | undefined;

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOwn(value: JsonObject, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

export function buildSchemaExample(
  schema: unknown,
  fromFile: string,
  resolveReference: SchemaReferenceResolver,
  visited = new Set<string>(),
  depth = 0,
): unknown {
  if (!isObject(schema) || depth >= 16) {
    return undefined;
  }

  if (hasOwn(schema, "example")) {
    return schema.example;
  }
  if (Array.isArray(schema.examples) && schema.examples.length > 0) {
    return schema.examples[0];
  }
  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    return schema.enum[0];
  }
  if (hasOwn(schema, "default")) {
    return schema.default;
  }

  const reference = typeof schema.$ref === "string" ? schema.$ref : undefined;
  if (reference !== undefined) {
    const key = `${fromFile}:${reference}`;
    if (visited.has(key)) {
      return undefined;
    }
    const resolved = resolveReference(reference, fromFile);
    if (resolved !== undefined) {
      const nextVisited = new Set(visited);
      nextVisited.add(key);
      return buildSchemaExample(
        resolved.value,
        resolved.file,
        resolveReference,
        nextVisited,
        depth + 1,
      );
    }
  }

  const result: JsonObject = {};
  let hasProperties = false;

  if (Array.isArray(schema.allOf)) {
    for (const variant of schema.allOf) {
      const example = buildSchemaExample(
        variant,
        fromFile,
        resolveReference,
        visited,
        depth + 1,
      );
      if (isObject(example)) {
        Object.assign(result, example);
        hasProperties = true;
      }
    }
  }

  if (isObject(schema.properties)) {
    const required = new Set(
      Array.isArray(schema.required)
        ? schema.required.filter(
            (property): property is string => typeof property === "string",
          )
        : [],
    );

    for (const [property, propertySchema] of Object.entries(
      schema.properties,
    )) {
      const example = buildSchemaExample(
        propertySchema,
        fromFile,
        resolveReference,
        visited,
        depth + 1,
      );
      if (example !== undefined) {
        result[property] = example;
        hasProperties = true;
      } else if (required.has(property) && !hasOwn(result, property)) {
        return undefined;
      }
    }
  }

  if (hasProperties) {
    return result;
  }

  if (
    schema.type === "array" ||
    (schema.items !== undefined && schema.items !== null)
  ) {
    const itemExample = buildSchemaExample(
      schema.items,
      fromFile,
      resolveReference,
      visited,
      depth + 1,
    );
    if (itemExample !== undefined) {
      return [itemExample];
    }
  }

  for (const composition of ["oneOf", "anyOf"] as const) {
    if (!Array.isArray(schema[composition])) {
      continue;
    }
    for (const variant of schema[composition]) {
      const example = buildSchemaExample(
        variant,
        fromFile,
        resolveReference,
        visited,
        depth + 1,
      );
      if (example !== undefined) {
        return example;
      }
    }
  }

  return schema.nullable === true ? null : undefined;
}
