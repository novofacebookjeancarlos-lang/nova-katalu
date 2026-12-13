import test from "node:test";
import assert from "node:assert/strict";
import { validPartnerCode } from "../src/features/resale/partner-code.server.ts";

test("revenda: aceita código secreto com exatamente 10 caracteres", () => {
  assert.equal(validPartnerCode("aB3#xY8!m2", "aB3#xY8!m2"), true);
  assert.equal(validPartnerCode("aB3#xY8!m1", "aB3#xY8!m2"), false);
});

test("revenda: rejeita códigos secretos com menos de 10 caracteres", () => {
  assert.equal(validPartnerCode("xY8!m2abc", "xY8!m2abc"), false);
  assert.equal(validPartnerCode("", ""), false);
  assert.equal(validPartnerCode("qualquer", undefined), false);
});

test("revenda: mantém suporte a códigos de 24 ou mais caracteres", () => {
  const code = "A1q9W8x7E6r5T4y3U2i1O0p9";
  assert.equal(validPartnerCode(code, code), true);
  assert.equal(validPartnerCode("errado", code), false);
});

test("revenda: rejeita entradas inválidas e excessivamente longas", () => {
  const code = "aB3#xY8!m2";
  assert.equal(validPartnerCode(null, code), false);
  assert.equal(validPartnerCode(1234567890, code), false);
  assert.equal(validPartnerCode("x".repeat(257), code), false);
});
