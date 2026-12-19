import { readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
const root = resolve(process.argv[2] || "");
if (!process.argv[2]) throw new Error("Usage: node scripts/cms/patch-cms.mjs <isolated-sveltia-source>");
const sha256 = (s) => createHash("sha256").update(s).digest("hex");
if (JSON.parse(readFileSync(join(root, "package.json"))).version !== "0.227.0") throw new Error("Wrong CMS version");
if (sha256(readFileSync(join(root, "pnpm-lock.yaml"))) !== "0eafd2a8a2d214d84b42f682370d8dd42ac3cf8bfedfebc787e5754c4ca97b25") throw new Error("Upstream lockfile changed");
const marker = "GDUFSMC_IMAGE_API_V2";

function patch(path, expectedHash, edit, comment = "//") {
  const target = join(root, "src/lib", path);
  const original = readFileSync(target, "utf8");
  if (original.includes(marker)) return;
  if (sha256(original) !== expectedHash) throw new Error(`Upstream ${path} changed; use a fresh pinned source tree`);
  const updated = edit(original);
  if (updated === original) throw new Error(`Patch anchor missing: ${path}`);
  writeFileSync(target, comment === "<!--"
    ? `<!-- ${marker} -->\n${updated}`
    : `${comment} ${marker}\n${updated}`);
}

const helper = "$lib/services/assets/gdufsmc-image-converter.mjs";
patch("services/assets/process.js", "69adebf79ac59b3890b85de65f94b3f3927a9bb92e835754cc41621d5e159d80", (source) => {
  const start = source.indexOf("  const preTransformFile = file;");
  const end = source.indexOf("\n  return {", start);
  if (start < 0 || end < 0) throw new Error("Transformation block not found");
  source = source.slice(0, start) + source.slice(end + 1);
  // Keep the upstream browser check for files the server converter doesn't handle.
  source = source.replace("  const usable = await isUsableImage(file, canConvertHEIC(transformations));", `  const selectedFile = file;
  try {
    file = await convertImage(file);
  } catch (error) {
    console.error('Image conversion blocked', error);
    recordImageConversionFailure(file, error);
    return { file, originalFile: undefined, oversized: false, invalid: true };
  }

  const usable = file !== selectedFile || (await isUsableImage(file, false));`);
  // Never offer the upstream UI's revert-to-original action for server conversions.
  return `import { convertImage, recordImageConversionFailure } from './gdufsmc-image-converter.mjs';\n` + source
    .replace(/^import \{ canConvertHEIC, transformFile \}.*\n/m, "")
    .replace("    transformations,\n", "")
    .replace("originalFile: file !== preTransformFile ? preTransformFile : undefined,", "originalFile: undefined,");
});

patch("components/assets/shared/upload-assets-confirm-dialog.svelte", "e3b961307a9a4152cd433c2902ccfc2829e35cc2e5660bd7dd9ac03be5bf3281", (source) => source
  .replace("<script>\n", `<script>\n  import { getImageConversionFailure } from '${helper}';\n`)
  .replace("  {#if invalidFiles.length}", `  {#each invalidFiles as file}
    {@const reason = getImageConversionFailure(file)}
    {#if reason}
      <Alert status="warning">{file.name}: {reason}</Alert>
    {/if}
  {/each}
  {#if invalidFiles.some((file) => !getImageConversionFailure(file))}`)
  .replace("count: invalidFiles.length", "count: invalidFiles.filter((file) => !getImageConversionFailure(file)).length")
  .replace("files={invalidFiles}", "files={invalidFiles.filter((file) => !getImageConversionFailure(file))}"), "<!--");

patch("services/contents/fields/file/process.js", "38a8a69db862fda21884103e238f5e491a2c398d5c587dd89e31393e359c1895", (source) =>
  `import { getImageConversionFailure } from '${helper}';\n` + source.replace(
    "if (invalid) {\n        return { value: undefined, credit: '', oversizedFileName, invalidFileName: file.name };",
    "if (invalid) {\n        const reason = getImageConversionFailure(file);\n        const invalidFileName = reason ? file.name + ': ' + reason : file.name;\n        return { value: undefined, credit: '', oversizedFileName, invalidFileName };",
  ));

for (const [locale, hash, message] of [
  ["zh-CN", "63ebf98756399d84abea28717e738821128dd0eeea4dd77788c577a2edd00015", "以下文件无法处理或转换。请查看文件旁的提示；如无详细原因，请检查文件是否损坏或格式是否正确。"],
  ["en-US", "bd4340fa2235f38bf8360197c797e0d8e56c3f9e16c5badcb0b1eb67b50ca939", "The files below could not be processed or converted. Check the listed details or verify the file format and integrity."],
]) {
  patch(`locales/${locale}.yaml`, hash, (source) => source.replace(
    /^warning_invalid_files: \|\n(?:  .*\n)+/m,
    `warning_invalid_files: |\n  .input {$count :integer}\n  .match $count\n    * {{ ${message} }}\n`,
  ), "#");
}

patch("services/app/i18n.js", "5cf6d48c4245301bb7fa82cc12ad2c35a13509efe017d1df30059f9874f123fb", (source) => source
  .replace("import { UNPKG_BASE_URL, version }", "import { version }")
  .replace("const REMOTE_LOCALES_BASE_URL = `${UNPKG_BASE_URL}@${version}/locales`;",
    "const REMOTE_LOCALES_BASE_URL = '/admin/vendor/sveltia-0.227.0/locales';")
  .replace("'sveltia-cms.locale'", "'sveltia-cms.locale.gdufsmc-v2'"));

copyFileSync(join(dirname(fileURLToPath(import.meta.url)), "cms-image-converter.mjs"), join(root, "src/lib/services/assets/gdufsmc-image-converter.mjs"));
console.log("Patched Sveltia 0.227.0 (38d382dfc6b2c7ec471f6724f42c889df91396ae). Production admin unchanged.");
