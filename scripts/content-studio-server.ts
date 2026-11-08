import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import type { Property, Provenance } from "../src/domain/model.js";
import type { VerifiedPropertyFact } from "../src/application/content/content-engine.js";
import { createReviewedVariants } from "../src/application/content/content-pipeline.js";
import { OpenAICopywriterModel } from "../src/integrations/openai/openai-copywriter-model.js";

const host = process.env.CONTENT_STUDIO_HOST ?? "127.0.0.1";
const port = Number(process.env.CONTENT_STUDIO_PORT ?? 4173);
const apiKey = process.env.OPENAI_API_KEY;
const modelName = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";

const html = String.raw\`<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Avito AI · Content Studio</title>
<style>
:root{font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#20231f;background:#f4f5f1;font-synthesis:none}
*{box-sizing:border-box}body{margin:0}.shell{max-width:1180px;margin:auto;padding:34px 24px 70px}
header{display:flex;justify-content:space-between;align-items:center;margin-bottom:32px}.brand{font-weight:800;letter-spacing:-.04em;font-size:21px}.brand span{color:#70836a}.status{font-size:12px;color:#52624c;background:#e5ebdf;padding:8px 12px;border-radius:99px}
h1{font-size:34px;letter-spacing:-.045em;margin:0 0 8px}.sub{color:#70776e;margin:0 0 28px;line-height:1.5}
.layout{display:grid;grid-template-columns:370px 1fr;gap:22px;align-items:start}.panel,.result{background:#fff;border:1px solid #e7e9e3;border-radius:18px;box-shadow:0 5px 22px #25301a08}
.panel{padding:22px;position:sticky;top:18px}.panel h2{font-size:16px;margin:0 0 18px}.field{margin-bottom:14px}.field label{display:block;font-size:12px;font-weight:650;color:#596057;margin-bottom:6px}.field input,.field textarea,.field select{width:100%;border:1px solid #dfe3da;border-radius:9px;padding:11px 12px;font:inherit;font-size:14px;background:#fff;color:#222}.field textarea{min-height:76px;resize:vertical}.twocol{display:grid;grid-template-columns:1fr 1fr;gap:10px}
button{border:0;border-radius:10px;padding:12px 16px;font-weight:700;font-size:14px;cursor:pointer}.primary{width:100%;background:#263b2c;color:white}.primary:disabled{opacity:.55;cursor:wait}
.hint{font-size:11px;color:#81877f;line-height:1.5;margin:12px 0 0}.results-head{display:flex;justify-content:space-between;align-items:center;margin:2px 0 14px}.results-head h2{font-size:17px;margin:0}.muted{font-size:12px;color:#858b82}
.empty{border:1px dashed #cfd5ca;border-radius:18px;padding:54px 28px;text-align:center;color:#7b8278;background:#fafbf8}.empty strong{display:block;color:#424b40;font-size:16px;margin-bottom:8px}
.cards{display:grid;gap:14px}.result{padding:20px}.result-top{display:flex;justify-content:space-between;gap:12px;align-items:center;margin-bottom:12px}.angle{font-size:11px;font-weight:800;letter-spacing:.06em;color:#53694d}.verdict{font-size:11px;padding:6px 9px;border-radius:99px;background:#edf0e9;color:#53604e}.verdict.review{background:#fff2d9;color:#88601b}.verdict.block{background:#fde8e6;color:#a33d35}
.result input,.result textarea{width:100%;border:1px solid #e5e8e1;border-radius:9px;padding:11px 12px;font:inherit;font-size:14px;margin-bottom:9px}.result input{font-weight:750;font-size:16px}.result textarea{min-height:155px;line-height:1.55;resize:vertical}.issues{font-size:12px;color:#866326;margin:2px 0 12px;padding-left:17px}.result-actions{display:flex;justify-content:space-between;align-items:center;gap:10px}.copy{background:#edf1e9;color:#344a35}.facts{font-size:11px;color:#899087;margin-top:12px}.notice{display:none;padding:12px 14px;background:#fff1dc;border-radius:10px;color:#805b1b;font-size:13px;margin-bottom:14px}
@media(max-width:850px){.layout{grid-template-columns:1fr}.panel{position:static}.shell{padding:22px 14px 50px}h1{font-size:28px}header{margin-bottom:24px}}
</style></head><body><main class="shell">
<header><div class="brand">AVITO <span>AI</span> / CONTENT STUDIO</div><div class="status">Черновики · без публикации</div></header>
<h1>Создание объявления</h1><p class="sub">Заполните характеристики объекта. AI подготовит три разных варианта текста, проверит опору на факты и покажет замечания редактора.</p>
<div class="layout"><section class="panel"><h2>Карточка объекта</h2>
<form id="property-form">
<div class="twocol"><div class="field"><label>Комнат</label><input name="rooms" type="number" min="0" max="20" placeholder="2"></div><div class="field"><label>Площадь, м²</label><input name="area" type="number" min="1" step=".1" placeholder="61.4"></div></div>
<div class="field"><label>Жилой комплекс</label><input name="complex" placeholder="Название ЖК"></div>
<div class="field"><label>Адрес / район</label><input name="address" placeholder="Улица, район, город"></div>
<div class="twocol"><div class="field"><label>Этаж</label><input name="floor" type="number" min="1" placeholder="7"></div><div class="field"><label>Этажей в доме</label><input name="floorsTotal" type="number" min="1" placeholder="17"></div></div>
<div class="twocol"><div class="field"><label>Цена, ₽</label><input name="price" type="number" min="1" placeholder="12500000"></div><div class="field"><label>Кухня, м²</label><input name="kitchenArea" type="number" min="1" step=".1" placeholder="12"></div></div>
<div class="field"><label>Особенности и преимущества</label><textarea name="features" placeholder="Например: кухня-гостиная, панорамное остекление, гардеробная. Каждая характеристика с новой строки."></textarea></div>
<div class="field"><label>Транспорт и инфраструктура</label><textarea name="transport" placeholder="Только подтверждённые факты: метро 10 минут пешком, школа рядом..."></textarea></div>
<div class="field"><label>Целевая аудитория</label><select name="audience"><option value="Покупатели квартир, которым важны планировка и практичность">Практичный покупатель</option><option value="Семьи, которым важны комфорт и инфраструктура">Семья</option><option value="Покупатели первого жилья">Первое жильё</option><option value="Покупатели, рассматривающие недвижимость для инвестиций">Инвестиционная аудитория</option></select></div>
<div class="field"><label>Лимит заголовка</label><select name="maxTitleLength"><option>50</option><option>45</option><option>40</option><option>60</option></select></div>
<button class="primary" id="generate" type="submit">Создать 3 варианта объявления</button>
<p class="hint">Используются только введённые сведения. Неизвестные характеристики не додумываются. Результаты требуют проверки сотрудником перед публикацией.</p>
</form></section>
<section><div class="results-head"><h2>Варианты объявления</h2><span class="muted" id="meta">Пока нет результатов</span></div>
<div class="notice" id="notice"></div><div class="empty" id="empty"><strong>Здесь появятся три варианта</strong>Заполните карточку объекта и нажмите «Создать».</div><div class="cards" id="cards"></div></section></div>
</main>
<script>
const form=document.getElementById("property-form"),button=document.getElementById("generate"),cards=document.getElementById("cards"),empty=document.getElementById("empty"),notice=document.getElementById("notice"),meta=document.getElementById("meta");
const labels={FACT_FIRST:"ФАКТЫ НА ПЕРВОМ МЕСТЕ",LIFESTYLE:"ОБРАЗ ЖИЗНИ",INVESTMENT:"ИНВЕСТИЦИОННЫЙ УГОЛ"};
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
form.addEventListener("submit",async e=>{e.preventDefault();button.disabled=true;button.textContent="Готовим варианты…";notice.style.display="none";cards.innerHTML="";empty.style.display="none";meta.textContent="AI анализирует объект";
const data=Object.fromEntries(new FormData(form).entries());
try{const response=await fetch("/api/draft",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});const result=await response.json();if(!response.ok)throw new Error(result.error||"Не удалось создать варианты");
cards.innerHTML=result.variants.map((v,i)=>{const status=v.complianceStatus;const cls=status==="BLOCKED"?"block":status==="REVIEW"||status==="PENDING"?"review":"";const issues=(v.critique?.issues||[]).map(x=>"<li>"+esc(x.message)+"</li>").join("");const facts=(v.usedFacts||[]).join(" · ");return '<article class="result"><div class="result-top"><span class="angle">'+esc(labels[v.angle]||v.angle)+'</span><span class="verdict '+cls+'">'+esc(status)+'</span></div><input aria-label="Заголовок" value="'+esc(v.title)+'"><textarea aria-label="Описание">'+esc(v.description)+'</textarea>'+(issues?'<ul class="issues">'+issues+'</ul>':'')+'<div class="result-actions"><button class="copy" type="button" data-copy="'+i+'">Копировать текст</button><span class="muted">Вариант '+(i+1)+'</span></div><div class="facts">Факты: '+esc(facts||"не указаны")+'</div></article>'}).join("");
meta.textContent=result.variants.length+" варианта · модель "+result.model;
cards.querySelectorAll("[data-copy]").forEach(btn=>btn.addEventListener("click",()=>{const card=btn.closest(".result");const title=card.querySelector("input").value;const desc=card.querySelector("textarea").value;navigator.clipboard.writeText(title+"\\n\\n"+desc).then(()=>{btn.textContent="Скопировано"}).catch(()=>{btn.textContent="Не удалось скопировать"})}));
if(result.variants.length<3){notice.textContent="Модель вернула меньше трёх вариантов. Проверьте данные и повторите запрос при необходимости.";notice.style.display="block"}
}catch(err){notice.textContent=err.message;notice.style.display="block";empty.style.display="block";empty.innerHTML="<strong>Не удалось подготовить варианты</strong>Исправьте данные или проверьте подключение API." ;meta.textContent="Ошибка"}
finally{button.disabled=false;button.textContent="Создать 3 варианта объявления"}});
</script></body></html>\`;

function sendJson(res: import("node:http").ServerResponse, status: number, value: unknown): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(value));
}
function readBody(req: import("node:http").IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk: Buffer) => {
      body += chunk.toString("utf8");
      if (body.length > 32_000) {
        reject(new Error("Request body too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try { resolve(JSON.parse(body)); } catch { reject(new Error("Invalid JSON request")); }
    });
    req.on("error", reject);
  });
}
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function optionalNumber(value: unknown, name: string): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) throw new Error(name + " должен быть положительным числом");
  return parsed;
}
function optionalText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const result = value.trim();
  return result || undefined;
}
function makeInput(raw: unknown): { property: Property; facts: VerifiedPropertyFact[]; audience: string; maxTitleLength: number } {
  if (!isObject(raw)) throw new Error("Некорректная карточка объекта");
  const rooms = optionalNumber(raw.rooms, "Комнатность");
  const area = optionalNumber(raw.area, "Площадь");
  const floor = optionalNumber(raw.floor, "Этаж");
  const floorsTotal = optionalNumber(raw.floorsTotal, "Этажность");
  const price = optionalNumber(raw.price, "Цена");
  const kitchenArea = optionalNumber(raw.kitchenArea, "Площадь кухни");
  if (floor && floorsTotal && floor > floorsTotal) throw new Error("Этаж не может быть выше этажности дома");
  const maxTitleLength = Number(raw.maxTitleLength ?? 50);
  if (!Number.isInteger(maxTitleLength) || maxTitleLength < 10 || maxTitleLength > 100) throw new Error("Некорректный лимит заголовка");
  const observedAt = new Date().toISOString();
  const provenance: Provenance = { source: "operator", sourceRecordId: "content-studio-form", observedAt, verifiedAt: observedAt };
  const facts: VerifiedPropertyFact[] = [];
  const add = (key: string, value: string | number | undefined): void => {
    if (value !== undefined && String(value).trim()) facts.push({ key, value, provenance });
  };
  add("rooms", rooms); add("areaM2", area); add("complex", optionalText(raw.complex));
  add("address", optionalText(raw.address)); add("floor", floor); add("floorsTotal", floorsTotal);
  add("priceRubles", price); add("kitchenAreaM2", kitchenArea);
  const features = typeof raw.features === "string" ? raw.features.split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, 20) : [];
  const transport = typeof raw.transport === "string" ? raw.transport.split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, 20) : [];
  features.forEach((value, i) => add("feature" + (i + 1), value));
  transport.forEach((value, i) => add("transport" + (i + 1), value));
  const id = randomUUID();
  const property: Property = {
    id, propertyType: "apartment", status: "UNKNOWN",
    ...(rooms !== undefined ? { rooms } : {}), ...(area !== undefined ? { areaM2: area } : {}),
    ...(kitchenArea !== undefined ? { kitchenAreaM2: kitchenArea } : {}),
    ...(floor !== undefined ? { floor } : {}), ...(floorsTotal !== undefined ? { floorsTotal } : {}),
    ...(price !== undefined ? { priceKopecks: Math.round(price * 100) } : {}),
    ...(optionalText(raw.complex) ? { complex: optionalText(raw.complex) } : {}),
    ...(optionalText(raw.address) ? { address: optionalText(raw.address) } : {}),
    features, advantages: [], disadvantages: [], infrastructureFacts: [], transportFacts: transport,
    targetAudiences: [String(raw.audience ?? "Покупатели квартир")], provenance: {},
    createdAt: observedAt, updatedAt: observedAt,
  };
  if (!facts.length) throw new Error("Добавьте хотя бы одну характеристику объекта");
  return { property, facts, audience: String(raw.audience ?? ""), maxTitleLength };
}

const server = createServer(async (req, res) => {
  try {
    if (req.method === "GET" && req.url === "/") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(html);
      return;
    }
    if (req.method === "GET" && req.url === "/health") {
      sendJson(res, 200, { status: "ok", openaiConfigured: !!apiKey, model: modelName });
      return;
    }
    if (req.method === "POST" && req.url === "/api/draft") {
      if (!apiKey) { sendJson(res, 503, { error: "На сервере не задан OPENAI_API_KEY" }); return; }
      const raw = await readBody(req);
      const input = makeInput(raw);
      const model = new OpenAICopywriterModel(apiKey, modelName);
      const variants = await createReviewedVariants(model, input);
      sendJson(res, 200, {
        model: modelName,
        generatedAt: new Date().toISOString(),
        variants: variants.map(({ angle, content, critique }) => ({
          angle, title: content.title, description: content.description,
          complianceStatus: content.complianceStatus, critique,
          usedFacts: content.claims.map(claim => claim.claim),
        })),
        publicationReady: variants.some(v => v.content.complianceStatus === "PASSED"),
        note: "Черновики не публикуются. Перед публикацией обязательна проверка сотрудником.",
      });
      return;
    }
    sendJson(res, 404, { error: "Not found" });
  } catch (error) {
    sendJson(res, 400, { error: error instanceof Error ? error.message : "Неизвестная ошибка" });
  }
});
server.listen(port, host, () => {
  process.stdout.write("Content Studio: http://" + host + ":" + port + "\n");
  if (!apiKey) process.stdout.write("Set OPENAI_API_KEY to enable generation.\n");
});
