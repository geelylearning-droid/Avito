const assert = require("node:assert/strict");
const path = require("node:path");
const wasm = require(path.resolve("artifacts/rtf-wasm/content_studio_rtf_wasm.js"));

const cp1251 = Buffer.concat([
  Buffer.from("{\\rtf1\\ansi\\ansicpg1251 ", "ascii"),
  Buffer.from([0xcf, 0xf0, 0xe8, 0xe2, 0xe5, 0xf2]),
  Buffer.from("}", "ascii"),
]);
const cp1251Document = JSON.parse(wasm.parse_rtf_bytes(cp1251));
assert.equal(cp1251Document.body.map((block) => block.text).join(""), "Привет");

const table = Buffer.from(
  "{\\rtf1\\ansi Заголовок\\par\\trowd\\cellx1000\\cellx2000\\pard\\intbl Цена\\cell 12500000 руб.\\cell\\row\\trowd\\cellx1000\\cellx2000\\pard\\intbl Площадь\\cell 82 м2\\cell\\row}",
  "utf8",
);
const tableDocument = JSON.parse(wasm.parse_rtf_bytes(table));
const tableText = tableDocument.body.map((block) => block.text).join("");
assert.match(tableText, /Цена\t12500000 руб.\n/);
assert.match(tableText, /Площадь\t82 м2\n/);

const binary = Buffer.from("{\\rtf1\\ansi before\\bin3 abc after}", "ascii");
const binaryText = JSON.parse(wasm.parse_rtf_bytes(binary)).body.map((block) => block.text).join("");
assert.match(binaryText, /before/);
assert.match(binaryText, /after/);
assert.doesNotMatch(binaryText, /abc/);

assert.throws(() => wasm.parse_rtf_bytes(Buffer.from("{\\rtf1\\ansi \\'zz}", "ascii")));
process.stdout.write("RTF WASM smoke tests passed.\n");
