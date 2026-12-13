import assert from "node:assert/strict";
import test from "node:test";
import { buildSchemaExample } from "../dist/schema-example.js";

const schemas = {
  DocumentResponseDto: {
    type: "object",
    required: ["id", "status", "name"],
    properties: {
      id: { type: "number", example: 42 },
      status: { type: "string", enum: ["pending", "ready"], example: "ready" },
      name: { type: "string", example: "Guide.pdf" },
    },
  },
};

function resolveReference(reference) {
  const name = reference.split("/").at(-1);
  const value = schemas[name];
  return value === undefined ? undefined : { value, file: "openapi.json" };
}

test("builds examples from nested referenced schemas and allOf", () => {
  const schema = {
    type: "object",
    required: ["document", "duplicate"],
    properties: {
      document: {
        allOf: [{ $ref: "#/components/schemas/DocumentResponseDto" }],
      },
      duplicate: { type: "boolean", example: false },
    },
  };

  assert.deepEqual(
    buildSchemaExample(schema, "openapi.json", resolveReference),
    {
      document: { id: 42, status: "ready", name: "Guide.pdf" },
      duplicate: false,
    },
  );
});

test("uses explicit schema examples and enum values before composing fields", () => {
  assert.deepEqual(
    buildSchemaExample(
      { type: "object", example: { exact: true }, properties: {} },
      "openapi.json",
      resolveReference,
    ),
    { exact: true },
  );
  assert.equal(
    buildSchemaExample(
      { type: "string", enum: ["pending", "ready"] },
      "openapi.json",
      resolveReference,
    ),
    "pending",
  );
});

test("omits an object when a required property has no usable example", () => {
  assert.equal(
    buildSchemaExample(
      {
        type: "object",
        required: ["id", "secret"],
        properties: {
          id: { type: "number", example: 42 },
          secret: { type: "string" },
        },
      },
      "openapi.json",
      resolveReference,
    ),
    undefined,
  );
});

test("includes one item example for arrays and null for unexampled nullable fields", () => {
  assert.deepEqual(
    buildSchemaExample(
      {
        type: "object",
        required: ["items", "optionalValue"],
        properties: {
          items: { type: "array", items: { type: "number", example: 7 } },
          optionalValue: { type: "string", nullable: true },
        },
      },
      "openapi.json",
      resolveReference,
    ),
    { items: [7], optionalValue: null },
  );
});
