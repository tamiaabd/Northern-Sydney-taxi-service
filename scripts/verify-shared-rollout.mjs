import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const other = process.argv.find((arg) => arg.startsWith("--other-repo="))?.slice(13);
const files = [path.join(root, "src/features/websites/websites.ts")];
for (const repo of [root, ...(other ? [path.resolve(other)] : [])]) {
  if (repo !== root) files.push(path.join(repo, "src/features/websites/websites.ts"));
  const server = path.join(repo, "functions/src/websites.ts");
  if (existsSync(server)) files.push(server);
}
const sources = files.map((file) => readFileSync(file, "utf8").replace(/\r/g, ""));
const body = (source) => source.slice(source.indexOf("export const WEBSITE_IDS"));
if (sources.some((source) => !source.includes("export const WEBSITE_IDS") || body(source) !== body(sources[0]))) {
  throw new Error("Website registries differ. Synchronize the browser and shared Functions copies.");
}
const mode = sources[0].match(/WEBSITE_CLASSIFICATION_MODE = "([^"]*)"/)?.[1];
const cutoff = sources[0].match(/WEBSITE_TAGGING_CUTOFF_ISO(?:: string)? = "([^"]*)"/)?.[1];
if (mode !== "explicit_tags_only" || cutoff !== "") {
  throw new Error("Deployment blocked: require explicit_tags_only classification and an empty legacy cutoff. Historical origins must remain Unspecified.");
}
console.log(`Registry parity passed (${files.length} copies). Classification: ${mode}; historical origin inference disabled.`);
