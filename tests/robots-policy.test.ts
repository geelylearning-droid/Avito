import assert from "node:assert/strict";
import test from "node:test";
import { evaluateRobotsPolicy } from "../src/integrations/property-collector/robots-policy.js";

test("uses product-specific groups instead of wildcard groups", () => {
  const body = `User-agent: *
Disallow: /

User-agent: AvitoContentStudio
Allow: /public
Disallow: /private
`;
  assert.equal(evaluateRobotsPolicy(body, new URL("https://example.org/public/page")).allowed, true);
  assert.equal(evaluateRobotsPolicy(body, new URL("https://example.org/private/page")).allowed, false);
  assert.equal(evaluateRobotsPolicy(body, new URL("https://example.org/other")).allowed, true);
});

test("combines multiple matching product-agent groups", () => {
  const body = `User-agent: AvitoContentStudio
Disallow: /private

User-agent: AvitoContentStudio
Disallow: /internal
`;
  assert.equal(evaluateRobotsPolicy(body, new URL("https://example.org/private")).allowed, false);
  assert.equal(evaluateRobotsPolicy(body, new URL("https://example.org/internal")).allowed, false);
});

test("uses longest matching rule and Allow wins equal-length ties", () => {
  const body = `User-agent: AvitoContentStudio
Disallow: /catalog
Allow: /catalog/public
Disallow: /same
Allow: /same
`;
  assert.equal(evaluateRobotsPolicy(body, new URL("https://example.org/catalog/private")).allowed, false);
  assert.equal(evaluateRobotsPolicy(body, new URL("https://example.org/catalog/public/item")).allowed, true);
  assert.equal(evaluateRobotsPolicy(body, new URL("https://example.org/same")).allowed, true);
});

test("supports wildcard and terminal end-anchor matching", () => {
  const body = `User-agent: AvitoContentStudio
Disallow: /*?preview=*
Disallow: /private$
`;
  assert.equal(evaluateRobotsPolicy(body, new URL("https://example.org/project?preview=1")).allowed, false);
  assert.equal(evaluateRobotsPolicy(body, new URL("https://example.org/private")).allowed, false);
  assert.equal(evaluateRobotsPolicy(body, new URL("https://example.org/private/child")).allowed, true);
});

test("empty Disallow is ignored and missing matching rules allow access", () => {
  assert.equal(evaluateRobotsPolicy("User-agent: *\nDisallow:\n", new URL("https://example.org/")).allowed, true);
  assert.equal(evaluateRobotsPolicy("User-agent: OtherBot\nDisallow: /\n", new URL("https://example.org/")).allowed, true);
});


test("selects the most-specific matching user-agent product token", () => {
  const body = `User-agent: Avito
Disallow: /

User-agent: AvitoContentStudio
Allow: /
`;
  assert.equal(evaluateRobotsPolicy(body, new URL("https://example.org/public")).allowed, true);
});


test("matches Cyrillic robots paths against percent-encoded URL paths", () => {
  const body = `User-agent: AvitoContentStudio
Disallow: /проект/закрытый
`;
  assert.equal(evaluateRobotsPolicy(body, new URL("https://example.org/проект/закрытый/лот-1")).allowed, false);
});
