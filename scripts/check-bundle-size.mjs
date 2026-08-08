import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../.next/static", import.meta.url));
const maximumBytes = 3 * 1024 * 1024;

async function totalJavaScript(directory) {
  let total = 0;
  for (const name of await readdir(directory)) {
    const path = join(directory, name);
    const value = await stat(path);
    if (value.isDirectory()) total += await totalJavaScript(path);
    else if (name.endsWith(".js")) total += value.size;
  }
  return total;
}

const total = await totalJavaScript(root);
if (total > maximumBytes) {
  throw new Error(`Production JavaScript is ${total} bytes; limit is ${maximumBytes} bytes.`);
}
process.stdout.write(`Production JavaScript: ${total} bytes (limit ${maximumBytes}).\n`);
