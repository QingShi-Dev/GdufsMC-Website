import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import vm from "node:vm";
import { createImageConverter, getImageConversionFailure, recordImageConversionFailure } from "../cms/cms-image-converter.mjs";
if (!process.argv[2]) throw Error("Pass patched CMS source directory");
const source = readFileSync(resolve(process.argv[2], "src/lib/services/assets/process.js"), "utf8")
  .replace(/^import .*;\r?\n/gm, "").replaceAll("export const ", "const ");
const context = vm.createContext({
  File, console, Uint8Array, hasCachedThumbnail: async () => false,
  RASTER_IMAGE_TYPES: ["image/png", "image/gif"], sniffRasterImageFormat: async () => "png",
  getGitHash: async () => "hash", isValidImage: async () => false,
  formatFileName: (n) => n,
  recordImageConversionFailure,
  convertImage: createImageConverter({fetchImpl: async () => new Response("RIFF0000WEBP", {headers:{"content-type":"image/webp"}})}),
});
vm.runInContext(source + "\nglobalThis.processFile = processFile; globalThis.partition = partitionProcessedFiles;", context);
const file = new File([new Uint8Array([137,80,78,71,13,10,26,10])], "original.png", {type:"image/png"});
const result = await context.processFile(file);
assert.equal(result.file.name, "original.webp");
assert.equal(result.originalFile, undefined, "UI must not offer reverting to original");
assert.equal(context.partition([result]).validFiles.length, 1);
assert.equal(getImageConversionFailure(result.file), undefined);

const gif = new File(["damaged"], "damaged.gif", { type: "image/gif" });
const invalid = await context.processFile(gif);
assert.equal(invalid.invalid, true, "unconverted files still use the browser's validation");
assert.equal(getImageConversionFailure(invalid.file), undefined);

context.convertImage = async () => { throw Error("simulated 401"); };
const blocked = await context.processFile(file);
assert.equal(blocked.invalid, true);
assert.equal(context.partition([blocked]).validFiles.length, 0);
assert.equal(getImageConversionFailure(blocked.file), "simulated 401");
console.log("PASS: patched processFile uses server conversion for PNG/JPEG and retains diagnostics without uploading the original.");
