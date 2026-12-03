import assert from "node:assert/strict";
import {test} from "node:test";
import {withBrowserHeaders} from "../src/lib/browser-headers.ts";

test("HTML recebe proteção contra frames e CSP candidata sem quebrar a política existente", async () => {
  const response = new Response("<h1>Preview</h1>", {headers: {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": "default-src 'self'",
    "Set-Cookie": "test=1; Secure; HttpOnly; SameSite=Lax",
  }});
  const result = withBrowserHeaders(new Request("https://preview.example.invalid/"), response, "https://auth.example.invalid/rest/v1");
  assert.match(result.headers.get("Content-Security-Policy"), /default-src 'self'.*frame-ancestors 'none'/);
  assert.equal(result.headers.get("X-Frame-Options"), "DENY");
  assert.equal(result.headers.get("Strict-Transport-Security"), "max-age=31536000");
  assert.match(result.headers.get("Content-Security-Policy-Report-Only"), /connect-src 'self' https:\/\/auth\.example\.invalid;/);
  assert.match(result.headers.get("Set-Cookie"), /HttpOnly/);
  assert.equal(await result.text(), "<h1>Preview</h1>");
});

test("JSON e redirects preservam estado, cache e referrer sem HSTS no loopback HTTP", async () => {
  const request = new Request("http://127.0.0.1:3000/api/health");
  const response = withBrowserHeaders(request, Response.json({status:"unavailable"}, {
    status:503, headers:{"Cache-Control":"no-store"},
  }));
  assert.equal(response.status,503);
  assert.equal(response.headers.get("Cache-Control"),"no-store");
  assert.equal(response.headers.get("X-Content-Type-Options"),"nosniff");
  assert.equal(response.headers.get("Strict-Transport-Security"),null);
  assert.equal(response.headers.get("Content-Security-Policy"),null);
  assert.deepEqual(await response.json(),{status:"unavailable"});

  const redirect = withBrowserHeaders(request,new Response(null,{status:302,headers:{
    Location:"https://preview.example.invalid/painel", "Referrer-Policy":"no-referrer",
  }}));
  assert.equal(redirect.status,302);
  assert.equal(redirect.headers.get("Location"),"https://preview.example.invalid/painel");
  assert.equal(redirect.headers.get("Referrer-Policy"),"no-referrer");
});
