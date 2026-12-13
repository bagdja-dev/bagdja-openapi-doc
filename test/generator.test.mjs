import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import process from "node:process";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath, URL } from "node:url";

const cliPath = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const overview = "## Overview\n\nAPI guide.\n";
const linkedOverview = "## Overview\n\nSee [details](details.md#details).\n";

async function createProject(t, options = {}) {
  const root = await mkdtemp(join(tmpdir(), "bagdja-openapi-doc-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "docs"), { recursive: true });

  const specName = options.specName ?? "openapi.json";
  const specContent =
    options.specContent ??
    (await readFile(
      new URL("../fixtures/openapi-3.0.json", import.meta.url),
      "utf8",
    ));
  await writeFile(join(root, specName), specContent);
  await writeFile(
    join(root, "docs/overview.md"),
    options.guideContent ?? overview,
  );

  for (const [file, contents] of Object.entries(options.extraFiles ?? {})) {
    const target = join(root, file);
    await mkdir(join(target, ".."), { recursive: true });
    await writeFile(target, contents);
  }

  const configPath = join(root, "openapi-doc.config.json");
  await writeFile(
    configPath,
    JSON.stringify({
      spec: specName,
      contentDir: "./docs",
      outputDir: "./public/reference",
      basePath: "/reference",
      uiLocale: "id",
      navigation: [
        { title: "Overview", slug: "overview", file: "overview.md" },
      ],
    }),
  );
  return { root, configPath };
}

function runCli(root, ...args) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    cwd: root,
    encoding: "utf8",
  });
}

function validate(root, configPath) {
  return runCli(root, "validate", "--config", configPath);
}

test("validates and builds OpenAPI 3.0 JSON, 3.1 JSON, and 3.1 YAML", async (t) => {
  const cases = [
    [
      "3.0 JSON",
      new URL("../fixtures/openapi-3.0.json", import.meta.url),
      "openapi.json",
      "3.0.3",
    ],
    [
      "3.1 JSON",
      new URL("../fixtures/openapi-3.1.json", import.meta.url),
      "openapi.json",
      "3.1.0",
    ],
    [
      "3.1 YAML",
      new URL("../fixtures/openapi-3.1.yaml", import.meta.url),
      "openapi.yaml",
      "3.1.0",
    ],
  ];

  for (const [label, fixture, specName, expectedVersion] of cases) {
    await t.test(label, async (subtest) => {
      const specContent = await readFile(fixture, "utf8");
      const project = await createProject(subtest, { specName, specContent });
      const validation = validate(project.root, project.configPath);

      assert.equal(validation.status, 0, validation.stderr);
      assert.match(validation.stdout, /^Valid: /);
      const build = runCli(
        project.root,
        "build",
        "--config",
        project.configPath,
      );
      assert.equal(build.status, 0, build.stderr);
      const model = JSON.parse(
        await readFile(
          join(project.root, "public/reference/openapi-doc-data.json"),
          "utf8",
        ),
      );
      assert.equal(model.api.openapiVersion, expectedVersion);
    });
  }
});

test("build writes the documentation model and honors --out", async (t) => {
  const project = await createProject(t, {
    guideContent: linkedOverview,
    extraFiles: { "docs/details.md": "## Details\n" },
  });
  await mkdir(join(project.root, "generated/reference"), { recursive: true });
  await writeFile(
    join(project.root, "generated/reference/keep.txt"),
    "keep this file",
  );
  const result = runCli(
    project.root,
    "build",
    "--config",
    project.configPath,
    "--out",
    "generated/reference",
  );

  assert.equal(result.status, 0, result.stderr);
  const outputPath = join(
    project.root,
    "generated/reference/openapi-doc-data.json",
  );
  assert.match(result.stdout, /Built static documentation:/);
  const model = JSON.parse(await readFile(outputPath, "utf8"));
  const index = await readFile(
    join(project.root, "generated/reference/index.html"),
    "utf8",
  );
  assert.equal(model.basePath, "/reference");
  assert.equal(model.api.title, "Fixture API 3.0");
  assert.equal(model.operations[0].anchor, "getHealth");
  assert.equal(model.operations[0].summary, "Check service health");
  assert.equal(model.guides[0].content, linkedOverview);
  assert.equal(model.specPath, "openapi.json");
  assert.match(index, /<base href="\/reference\/">/);
  assert.match(index, /href="styles\.css"/);
  assert.match(index, /<script type="module" src="app\.js"><\/script>/);
  assert.match(index, /<!-- REFERENCE_WIDGET_SCRIPT -->/);
  assert.match(index, /<!-- REFERENCE_BRAND_LOGO -->/);
  assert.match(index, /<!-- REFERENCE_FAVICON -->/);
  assert.match(index, /style-src 'self' 'unsafe-inline'/);
  await readFile(join(project.root, "generated/reference/app.js"), "utf8");
  await readFile(
    join(project.root, "generated/reference/schema-example.js"),
    "utf8",
  );
  await readFile(join(project.root, "generated/reference/styles.css"), "utf8");
  assert.equal(
    await readFile(join(project.root, "generated/reference/keep.txt"), "utf8"),
    "keep this file",
  );
});

test("build generates a structured Markdown API reference when configured", async (t) => {
  const specification = await readFile(
    new URL("../fixtures/openapi-ui.json", import.meta.url),
    "utf8",
  );
  const project = await createProject(t, { specContent: specification });
  const config = JSON.parse(await readFile(project.configPath, "utf8"));
  config.markdownOutput = "./api-reference.md";
  await writeFile(project.configPath, JSON.stringify(config));

  const result = runCli(project.root, "build", "--config", project.configPath);
  assert.equal(result.status, 0, result.stderr);
  assert.match(
    result.stdout,
    /Generated OpenAPI Markdown: .*api-reference\.md/,
  );

  const markdown = await readFile(
    join(project.root, "api-reference.md"),
    "utf8",
  );
  assert.match(markdown, /^# API Reference: Field Notes API/m);
  assert.match(markdown, /^### GET \/v1\/items\/\{itemId\}$/m);
  assert.match(markdown, /Authentication:\*\* `BearerAuth`/);
  assert.match(markdown, /A saved item/);
  assert.match(markdown, /## Schemas/);
  assert.match(markdown, /Stable item identifier\./);
});

test("renders guide HTML safely and maps linked guides to stable routes", async (t) => {
  const project = await createProject(t, {
    guideContent:
      "## Overview\n\nSee [details](details.md#details). **Bold text.**\n\n![tracker](https://bad.invalid/pixel.png)\n",
    extraFiles: { "docs/details.md": "## Details\n" },
  });
  const config = JSON.parse(await readFile(project.configPath, "utf8"));
  config.navigation.push({
    title: "Details",
    slug: "details",
    file: "details.md",
  });
  await writeFile(project.configPath, JSON.stringify(config));

  const result = runCli(project.root, "build", "--config", project.configPath);
  assert.equal(result.status, 0, result.stderr);
  const model = JSON.parse(
    await readFile(
      join(project.root, "public/reference/openapi-doc-data.json"),
      "utf8",
    ),
  );
  assert.match(model.guides[0].html, /<h2 id="overview">Overview<\/h2>/);
  assert.match(model.guides[0].html, /href="#\/guide\/details#details"/);
  assert.match(model.guides[0].html, /<strong>Bold text\.<\/strong>/);
  assert.doesNotMatch(model.guides[0].html, /<img|bad\.invalid/);
});

test("keeps operation details, explicit examples, security, and schemas in the UI model", async (t) => {
  const specification = await readFile(
    new URL("../fixtures/openapi-ui.json", import.meta.url),
    "utf8",
  );
  const project = await createProject(t, {
    specContent: specification,
    guideContent: await readFile(
      new URL("../fixtures/ui-guides/quickstart.md", import.meta.url),
      "utf8",
    ),
    extraFiles: {
      "docs/authentication.md": await readFile(
        new URL("../fixtures/ui-guides/authentication.md", import.meta.url),
        "utf8",
      ),
    },
  });
  const config = JSON.parse(await readFile(project.configPath, "utf8"));
  config.navigation = [
    { title: "Quickstart", slug: "quickstart", file: "overview.md" },
    {
      title: "Authentication",
      slug: "authentication",
      file: "authentication.md",
    },
  ];
  await writeFile(project.configPath, JSON.stringify(config));

  const result = runCli(project.root, "build", "--config", project.configPath);
  assert.equal(result.status, 0, result.stderr);
  const model = JSON.parse(
    await readFile(
      join(project.root, "public/reference/openapi-doc-data.json"),
      "utf8",
    ),
  );
  assert.deepEqual(
    model.operations.map(({ anchor }) => anchor),
    ["getItem", "createItem", "health"],
  );
  assert.deepEqual(model.schemas, ["Item", "ItemInput"]);
  assert.equal(
    model.specification.paths["/v1/items/{itemId}"].get.security[0].BearerAuth
      .length,
    0,
  );
  assert.deepEqual(
    model.specification.paths["/v1/items/{itemId}"].get.responses["200"]
      .content["application/json"].examples.sample.value,
    { id: "item_42", name: "Field notebook" },
  );
  assert.match(
    model.guides[0].html,
    /href="#\/guide\/authentication#bearer-tokens"/,
  );
});

test("includes operations referenced by external OpenAPI Path Items", async (t) => {
  const project = await createProject(t, {
    specName: "openapi.yaml",
    specContent: `openapi: 3.1.0
info:
  title: Path Item API
  version: 1.0.0
paths:
  /external:
    $ref: ./paths/external.yaml
`,
    extraFiles: {
      "paths/external.yaml": `get:
  operationId: getExternal
  summary: Read an external path item
  responses:
    "200":
      description: Success
`,
    },
  });
  const result = runCli(project.root, "build", "--config", project.configPath);

  assert.equal(result.status, 0, result.stderr);
  const model = JSON.parse(
    await readFile(
      join(project.root, "public/reference/openapi-doc-data.json"),
      "utf8",
    ),
  );
  assert.equal(model.operations[0].anchor, "getExternal");
  assert.equal(model.operations[0].sourceFile, "paths/external.yaml");
  assert.equal(
    model.specification.paths["/external"].get.operationId,
    "getExternal",
  );
});

test("escapes OpenAPI-provided text in generated HTML", async (t) => {
  const specification = JSON.parse(
    await readFile(
      new URL("../fixtures/openapi-3.0.json", import.meta.url),
      "utf8",
    ),
  );
  specification.info.title = '<script>alert("x")</script>';
  const project = await createProject(t, {
    specContent: JSON.stringify(specification),
  });
  const result = runCli(project.root, "build", "--config", project.configPath);

  assert.equal(result.status, 0, result.stderr);
  const index = await readFile(
    join(project.root, "public/reference/index.html"),
    "utf8",
  );
  assert.match(index, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt;/);
  assert.doesNotMatch(index, /<script>alert/);
});

test("accepts local external refs and circular schema refs without recursion", async (t) => {
  const project = await createProject(t, {
    specName: "openapi.yaml",
    specContent: `openapi: 3.1.0
info:
  title: Ref API
  version: 1.0.0
paths: {}
components:
  schemas:
    Node:
      type: object
      properties:
        next:
          $ref: "#/components/schemas/Node"
        leaf:
          $ref: "./schemas/leaf.yaml#/Leaf"
`,
    extraFiles: {
      "schemas/leaf.yaml": "Leaf:\n  type: string\n",
    },
  });
  const result = runCli(project.root, "build", "--config", project.configPath);

  assert.equal(result.status, 0, result.stderr);
  const model = JSON.parse(
    await readFile(
      join(project.root, "public/reference/openapi-doc-data.json"),
      "utf8",
    ),
  );
  assert.equal(model.referenceDocuments[0].path, "schemas/leaf.yaml");
});

test("rejects missing and remote references with actionable errors", async (t) => {
  const missingSpec = JSON.parse(
    await readFile(
      new URL("../fixtures/openapi-3.1.json", import.meta.url),
      "utf8",
    ),
  );
  missingSpec.components = {
    schemas: { Missing: { $ref: "#/components/schemas/DoesNotExist" } },
  };
  const missingProject = await createProject(t, {
    specContent: JSON.stringify(missingSpec),
  });
  const missingResult = validate(
    missingProject.root,
    missingProject.configPath,
  );
  assert.equal(missingResult.status, 1);
  assert.match(missingResult.stderr, /missing target/);

  const remoteSpec = JSON.parse(JSON.stringify(missingSpec));
  remoteSpec.components.schemas.Missing.$ref =
    "https://example.invalid/schema.json";
  const remoteProject = await createProject(t, {
    specContent: JSON.stringify(remoteSpec),
  });
  const remoteResult = validate(remoteProject.root, remoteProject.configPath);
  assert.equal(remoteResult.status, 1);
  assert.match(
    remoteResult.stderr,
    /network and absolute references are not allowed/,
  );
});

test("rejects duplicate operation IDs", async (t) => {
  const specification = JSON.parse(
    await readFile(
      new URL("../fixtures/openapi-3.0.json", import.meta.url),
      "utf8",
    ),
  );
  specification.paths["/other"] = {
    get: {
      operationId: "getHealth",
      responses: { 200: { description: "OK" } },
    },
  };
  const project = await createProject(t, {
    specContent: JSON.stringify(specification),
  });
  const result = validate(project.root, project.configPath);

  assert.equal(result.status, 1);
  assert.match(result.stderr, /Duplicate operationId "getHealth"/);
});

test("generates a deterministic operation anchor when operationId is absent", async (t) => {
  const specification = JSON.parse(
    await readFile(
      new URL("../fixtures/openapi-3.0.json", import.meta.url),
      "utf8",
    ),
  );
  delete specification.paths["/health"].get.operationId;
  const project = await createProject(t, {
    specContent: JSON.stringify(specification),
  });
  const result = runCli(project.root, "build", "--config", project.configPath);

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /has no operationId; generated anchor/);
  const model = JSON.parse(
    await readFile(
      join(project.root, "public/reference/openapi-doc-data.json"),
      "utf8",
    ),
  );
  assert.match(model.operations[0].anchor, /^get-health-[a-f0-9]{8}$/);
});

test("rejects unsupported OpenAPI versions and invalid local references", async (t) => {
  const invalidSpec = await readFile(
    new URL("../fixtures/openapi-invalid.json", import.meta.url),
    "utf8",
  );
  const invalidProject = await createProject(t, { specContent: invalidSpec });
  const invalidResult = validate(
    invalidProject.root,
    invalidProject.configPath,
  );
  assert.equal(invalidResult.status, 1);
  assert.match(invalidResult.stderr, /3\.0\.x or 3\.1\.x/);

  const escapedRefProject = await createProject(t, {
    specName: "openapi.yaml",
    specContent: `openapi: 3.1.0
info:
  title: Ref API
  version: 1.0.0
paths: {}
components:
  schemas:
    Escaped:
      $ref: "../outside.yaml#/Schema"
`,
  });
  const escapedRefResult = validate(
    escapedRefProject.root,
    escapedRefProject.configPath,
  );
  assert.equal(escapedRefResult.status, 1);
  assert.match(
    escapedRefResult.stderr,
    /escapes the directory containing the config file/,
  );
});

test("rejects broken local Markdown links and unsafe navigation paths", async (t) => {
  const brokenLinkProject = await createProject(t, {
    guideContent: "See [missing](missing.md).\n",
  });
  const brokenLinkResult = validate(
    brokenLinkProject.root,
    brokenLinkProject.configPath,
  );
  assert.equal(brokenLinkResult.status, 1);
  assert.match(brokenLinkResult.stderr, /missing local path/);

  const unsafePathProject = await createProject(t);
  const config = JSON.parse(
    await readFile(unsafePathProject.configPath, "utf8"),
  );
  config.navigation[0].file = "../outside.md";
  await writeFile(unsafePathProject.configPath, JSON.stringify(config));
  const unsafePathResult = validate(
    unsafePathProject.root,
    unsafePathProject.configPath,
  );
  assert.equal(unsafePathResult.status, 1);
  assert.match(unsafePathResult.stderr, /escapes the content directory/);

  const unsafeLinkProject = await createProject(t, {
    guideContent: "See [outside](../secret.md).\n",
  });
  const unsafeLinkResult = validate(
    unsafeLinkProject.root,
    unsafeLinkProject.configPath,
  );
  assert.equal(unsafeLinkResult.status, 1);
  assert.match(unsafeLinkResult.stderr, /links outside the content directory/);

  const unsafeSchemeProject = await createProject(t, {
    guideContent: "See [unsafe](javascript:alert(1)).\n",
  });
  const unsafeSchemeResult = validate(
    unsafeSchemeProject.root,
    unsafeSchemeProject.configPath,
  );
  assert.equal(unsafeSchemeResult.status, 1);
  assert.match(
    unsafeSchemeResult.stderr,
    /unsupported URL scheme "javascript"/,
  );

  const missingAnchorProject = await createProject(t, {
    guideContent: "## Overview\n\nSee [missing](#missing).\n",
  });
  const missingAnchorResult = validate(
    missingAnchorProject.root,
    missingAnchorProject.configPath,
  );
  assert.equal(missingAnchorResult.status, 1);
  assert.match(missingAnchorResult.stderr, /links to missing heading/);

  const h1Project = await createProject(t, {
    guideContent: "# Overview\n",
  });
  const h1Result = validate(h1Project.root, h1Project.configPath);
  assert.equal(h1Result.status, 1);
  assert.match(h1Result.stderr, /must use headings at level 2 or below/);

  const rawHtmlProject = await createProject(t, {
    guideContent: "## Overview\n\n<script>alert(1)</script>\n",
  });
  const rawHtmlResult = validate(
    rawHtmlProject.root,
    rawHtmlProject.configPath,
  );
  assert.equal(rawHtmlResult.status, 1);
  assert.match(rawHtmlResult.stderr, /contains raw HTML/);
});

test("rejects an output directory that resolves into content through a symlink", async (t) => {
  const project = await createProject(t);
  await symlink(join(project.root, "docs"), join(project.root, "docs-link"));
  const config = JSON.parse(await readFile(project.configPath, "utf8"));
  config.outputDir = "./docs-link/generated";
  await writeFile(project.configPath, JSON.stringify(config));

  const result = runCli(project.root, "build", "--config", project.configPath);
  assert.equal(result.status, 1);
  assert.match(
    result.stderr,
    /must not resolve inside the Markdown content directory/,
  );
});

test("refuses to follow existing symlinks for generated output files", async (t) => {
  const project = await createProject(t);
  const output = join(project.root, "public/reference");
  const untouchedFile = join(project.root, "untouched.txt");
  await mkdir(output, { recursive: true });
  await writeFile(untouchedFile, "preserve");
  await symlink(untouchedFile, join(output, "openapi-doc-data.json"));

  const result = runCli(project.root, "build", "--config", project.configPath);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Refusing to overwrite symbolic link/);
  assert.equal(await readFile(untouchedFile, "utf8"), "preserve");
});

test("checks all UI assets for symlinks before writing any generated files", async (t) => {
  const project = await createProject(t);
  const output = join(project.root, "public/reference");
  const untouchedFile = join(project.root, "untouched.txt");
  await mkdir(output, { recursive: true });
  await writeFile(untouchedFile, "preserve");
  await symlink(untouchedFile, join(output, "schema-example.js"));

  const result = runCli(project.root, "build", "--config", project.configPath);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Refusing to overwrite symbolic link/);
  assert.equal(await readFile(untouchedFile, "utf8"), "preserve");
  await assert.rejects(readFile(join(output, "openapi-doc-data.json")));
  await assert.rejects(readFile(join(output, "index.html")));
});

test("refuses to overwrite a symlink configured as the Markdown export", async (t) => {
  const project = await createProject(t);
  const config = JSON.parse(await readFile(project.configPath, "utf8"));
  config.markdownOutput = "./api-reference.md";
  await writeFile(project.configPath, JSON.stringify(config));
  const untouchedFile = join(project.root, "untouched.txt");
  await writeFile(untouchedFile, "preserve");
  await symlink(untouchedFile, join(project.root, "api-reference.md"));

  const result = runCli(project.root, "build", "--config", project.configPath);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Refusing to overwrite symbolic link/);
  assert.equal(await readFile(untouchedFile, "utf8"), "preserve");
  await assert.rejects(
    readFile(join(project.root, "public/reference/openapi-doc-data.json")),
  );
});

test("validation does not create the configured output directory", async (t) => {
  const project = await createProject(t);
  const config = JSON.parse(await readFile(project.configPath, "utf8"));
  config.markdownOutput = "./api-reference.md";
  await writeFile(project.configPath, JSON.stringify(config));
  const result = validate(project.root, project.configPath);

  assert.equal(result.status, 0, result.stderr);
  await assert.rejects(readFile(join(project.root, "api-reference.md")));
  await assert.rejects(
    readFile(join(project.root, "public/reference/openapi-doc-data.json")),
  );
});
