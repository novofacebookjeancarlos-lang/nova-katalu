import test from "node:test";
import assert from "node:assert/strict";
import { fieldValidationMessage } from "../src/ui/vitrina/field-feedback.ts";
const validity={valueMissing:false,typeMismatch:false,tooShort:false,tooLong:false,rangeUnderflow:false,rangeOverflow:false,stepMismatch:false,patternMismatch:false,badInput:false,customError:false};
test("CEP incompleto explica quantidade faltante",()=>{assert.match(fieldValidationMessage({...validity,patternMismatch:true},{type:"text",value:"7615000",postal:true}),/Falta 1 número/);});
test("campos obrigatórios, e-mail, limites e seleção têm orientação específica",()=>{assert.match(fieldValidationMessage({...validity,valueMissing:true},{type:"text",value:""}),/obrigatório/);assert.match(fieldValidationMessage({...validity,typeMismatch:true},{type:"email",value:"a"}),/nome@exemplo/);assert.match(fieldValidationMessage({...validity,rangeUnderflow:true},{type:"number",value:"0",min:"1"}),/maior que 1/);assert.match(fieldValidationMessage({...validity,valueMissing:true},{type:"checkbox",value:"on"}),/Marque/);});
