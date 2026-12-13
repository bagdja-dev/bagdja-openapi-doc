import { copyFile, mkdir } from "node:fs/promises";
import { URL, fileURLToPath } from "node:url";

const source = new URL("../src/styles.css", import.meta.url);
const target = new URL("../dist/styles.css", import.meta.url);

await mkdir(fileURLToPath(new URL("../dist/", import.meta.url)), {
  recursive: true,
});
await copyFile(source, target);
