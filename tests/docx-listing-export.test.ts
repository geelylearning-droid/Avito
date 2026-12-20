import assert from "node:assert/strict";
import test from "node:test";
import mammoth from "mammoth";
import { buildListingDocx } from "../src/integrations/content-export/docx-listing-export.js";

test("builds an editable DOCX with title, description and structured apartment characteristics", async () => {
  const document = buildListingDocx({
    title: "Двухкомнатная квартира · 61,4 м²",
    description: "Две отдельные спальни и кухня-гостиная.\\nНапишите в чат за презентацией ЖК.",
    displayedCharacteristics: ["Площадь: 61,4 м²", "Этаж: 8", "Срок сдачи: IV квартал 2027"],
  });
  assert.equal(document.readUInt32LE(0), 0x04034b50);
  const extracted = await mammoth.extractRawText({ buffer: document });
  assert.match(extracted.value, /Двухкомнатная квартира · 61,4 м²/);
  assert.match(extracted.value, /Две отдельные спальни и кухня-гостиная/);
  assert.match(extracted.value, /Напишите в чат за презентацией ЖК/);
  assert.match(extracted.value, /Площадь: 61,4 м²/);
  assert.match(extracted.value, /Этаж: 8/);
  assert.match(extracted.value, /Срок сдачи: IV квартал 2027/);
});

test("escapes XML metacharacters and preserves Russian text in DOCX", async () => {
  const document = buildListingDocx({
    title: "Квартира «А & Б» < 10 млн ₽",
    description: "Текст с символами <, > и & без повреждения документа.",
    displayedCharacteristics: [],
  });
  const extracted = await mammoth.extractRawText({ buffer: document });
  assert.match(extracted.value, /Квартира «А & Б» < 10 млн ₽/);
  assert.match(extracted.value, /символами <, > и &/);
});

test("rejects empty or oversized document content", () => {
  assert.throws(() => buildListingDocx({ title: " ", description: "Описание", displayedCharacteristics: [] }));
  assert.throws(() => buildListingDocx({ title: "Заголовок", description: "Описание", displayedCharacteristics: Array.from({length:101},(_,i)=>String(i)) }));
});
