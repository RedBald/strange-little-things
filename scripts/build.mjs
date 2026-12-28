import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const source = path.join(root, "src");
const output = path.join(root, "dist");

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await cp(source, output, { recursive: true });
if (process.env.CF_PAGES_BRANCH === "main") {
  const index = path.join(output, "index.html");
  const headers = path.join(output, "_headers");
  const html = await readFile(index, "utf8");
  const rules = await readFile(headers, "utf8");
  await writeFile(index, html
    .replace(/^  <meta name="robots".*\n/m, "")
    .replace(/^  <div class="demo-bar".*\n/m, "")
    .replace(">Privacy draft</a>", ">Privacy</a>"));
  await writeFile(headers, rules.replace(/^  X-Robots-Tag: noindex, nofollow, noarchive\n/m, ""));
  await writeFile(path.join(output, "robots.txt"), "User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /api/\n");
  await rm(path.join(output, "lisa"), { recursive: true, force: true });
}
console.log(`Built static site: ${output}`);
