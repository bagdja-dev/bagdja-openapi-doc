# Bagdja OpenAPI Docs

Build static API documentation with navigable Markdown guides, searchable operations, request/response details, and schemas from an OpenAPI specification.

The CLI validates local OpenAPI 3.0/3.1 specs and Markdown content, then writes a standalone documentation site. It does not need a running API service, browser-side OpenAPI fetch, external scripts, fonts, or runtime credentials.

## Requirements

- Node.js 22.13 or later
- npm

## Development

```bash
npm ci
npm run build
npm test
npm run lint
npm run typecheck
npm run format:check
```

## Configuration

```bash
cat > openapi-doc.config.json <<'JSON'
{
  "spec": "./openapi.yaml",
  "contentDir": "./docs",
  "outputDir": "./public/reference",
  "markdownOutput": "./api-reference.md",
  "basePath": "/reference",
  "uiLocale": "id",
  "navigation": [
    { "title": "Overview", "slug": "overview", "file": "overview.md" }
  ]
}
JSON
```

Config paths are relative to the config file. Navigation slugs must be unique, and page files must be `.md` files inside `contentDir`. Markdown page titles come from navigation, so use `##` or lower-level headings in page content.

OpenAPI `$ref` values may point to internal locations or local files beneath the config directory. Absolute paths and network references are rejected; the build does not make network requests. Raw HTML is rejected. Local Markdown paths and heading fragments are checked during validation. Heading fragments use lowercase Unicode letters/numbers, hyphens between words, and `-1`, `-2`, etc. for duplicate headings. Markdown is rendered with HTML disabled; image syntax is shown as alt text rather than loading external images.

The generated interface groups operations by tag and includes operation descriptions, authentication schemes, parameters, request bodies, responses, media types, schema relationships, and examples explicitly present in OpenAPI. When a media type has no explicit example, it can compose a clearly labeled sample from schema property examples, defaults, and enum values; it does not invent field values. Guides, operations, and schemas are searchable locally; hash routes provide stable deep links. Copy buttons use the browser clipboard API and report failures in the UI.

## CLI

```bash
node dist/cli.js validate --config openapi-doc.config.json
node dist/cli.js build --config openapi-doc.config.json
node dist/cli.js build --config openapi-doc.config.json --out ./public/reference
```

`validate` has no output side effects. `build` writes `index.html`, `app.js`, `schema-example.js`, `styles.css`, and `openapi-doc-data.json` to `outputDir`; when `markdownOutput` is configured, it also writes a structured Markdown API reference to that path. The Markdown contains operations, parameters, authentication, request/response media, examples, and component schemas. Generated files are replaced atomically; symbolic-link targets are refused. Relative `--out` paths are resolved from the config directory. Serve the output directory with any static web server; `basePath` must match the path where it is mounted.

The repository includes a full test fixture at `fixtures/openapi-ui.json` with example guides in `fixtures/ui-guides/`.

The package is published publicly under the MIT license.
