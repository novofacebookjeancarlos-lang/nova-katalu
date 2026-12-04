type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
type Validity = Pick<ValidityState,"valueMissing"|"typeMismatch"|"tooShort"|"tooLong"|"rangeUnderflow"|"rangeOverflow"|"stepMismatch"|"patternMismatch"|"badInput"|"customError">;
type Constraints = { type: string; value: string; min?: string; max?: string; minLength?: number; maxLength?: number; postal?: boolean; customMessage?: string };
export function fieldValidationMessage(v:Validity, c:Constraints): string {
  if(v.valueMissing) return c.type==="checkbox"?"Marque esta opção para continuar.":c.type==="radio"||c.type==="select-one"?"Selecione uma opção para continuar.":"Preencha este campo obrigatório.";
  if(c.postal && c.value.replace(/\D/g,"").length!==8){const n=8-c.value.replace(/\D/g,"").length;return n===1?"Falta 1 número no CEP. Informe os 8 números.":n>1?`Faltam ${n} números no CEP. Informe os 8 números.`:"Informe exatamente 8 números no CEP.";}
  if(v.typeMismatch) return c.type==="email"?"Informe um e-mail válido, como nome@exemplo.com.":"Informe um endereço válido, incluindo https://.";
  if(v.tooShort) return `Informe pelo menos ${c.minLength} caracteres.`;
  if(v.tooLong) return `Use no máximo ${c.maxLength} caracteres.`;
  if(v.rangeUnderflow) return c.type==="date"?`Escolha uma data a partir de ${c.min}.`:`Informe um valor igual ou maior que ${c.min}.`;
  if(v.rangeOverflow) return c.type==="date"?`Escolha uma data até ${c.max}.`:`Informe um valor igual ou menor que ${c.max}.`;
  if(v.badInput) return "Informe um valor válido neste campo.";
  if(v.stepMismatch) return "Confira as casas decimais ou informe um valor permitido.";
  if(v.patternMismatch) return "Confira o formato indicado neste campo e corrija os dados.";
  if(v.customError&&c.customMessage) return c.customMessage;
  return "Confira este campo e corrija o valor informado.";
}

function isField(target:EventTarget|null):target is Field {
  return target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement;
}
function fieldMessage(field:Field){
  const input=field instanceof HTMLInputElement?field:undefined;
  const text=field instanceof HTMLSelectElement?undefined:field;
  return fieldValidationMessage(field.validity,{type:field.type,value:field.value,min:input?.min,max:input?.max,minLength:text?.minLength,maxLength:text?.maxLength,postal:field.getAttribute("autocomplete")==="postal-code",customMessage:field.validationMessage});
}
export function attachFieldFeedback(notify:(kind:"error",message:string)=>void){
  const active=new Map<Field,{node:HTMLElement;previousInvalid:string|null}>();
  let id=0, queued=false;
  function clear(field:Field){
    const item=active.get(field);if(!item)return;
    const ids=(field.getAttribute("aria-describedby")??"").split(/\s+/).filter(x=>x&&x!==item.node.id);
    if(ids.length)field.setAttribute("aria-describedby",ids.join(" "));else field.removeAttribute("aria-describedby");
    if(item.previousInvalid===null)field.removeAttribute("aria-invalid");else field.setAttribute("aria-invalid",item.previousInvalid);
    item.node.remove();active.delete(field);
  }
  function showField(field:Field){
    const message=fieldMessage(field);
    if(!active.has(field)){
      const node=document.createElement("span");node.id="kt-native-error-"+(++id);node.className="kt-field-error";node.dataset.ktNativeError="true";node.setAttribute("aria-hidden","true");
      const label=field.closest("label");
      if(label)label.append(node);else field.after(node);
      active.set(field,{node,previousInvalid:field.getAttribute("aria-invalid")});
      const ids=(field.getAttribute("aria-describedby")??"").split(/\s+/).filter(Boolean);field.setAttribute("aria-describedby",[...ids,node.id].join(" "));
      field.setAttribute("aria-invalid","true");
    }
    const node=active.get(field)!.node;node.textContent=message;return message;
  }
  function invalid(event:Event){
    const field=event.target;if(!isField(field)||!field.willValidate)return;
    const message=showField(field);
    if(!queued){queued=true;queueMicrotask(()=>{queued=false;});notify("error",message);}
  }
  function change(event:Event){
    const field=event.target;if(!isField(field))return;
    queueMicrotask(()=>{for(const [target,item] of active){if(target===field||(target.form&&target.form===field.form)){if(!target.willValidate||target.validity.valid)clear(target);else item.node.textContent=fieldMessage(target);}}});
  }
  function blur(event:Event){const field=event.target;if(!isField(field)||!field.willValidate||!field.form)return;if(!field.validity.valid)showField(field);else clear(field);}
  function reset(event:Event){const form=event.target;queueMicrotask(()=>{for(const field of active.keys())if(field.form===form)clear(field);});}
  const observer=new MutationObserver(()=>{for(const [field,item] of active)if(!field.isConnected||!item.node.isConnected)clear(field);});
  observer.observe(document.body,{childList:true,subtree:true});
  document.addEventListener("invalid",invalid,true);document.addEventListener("input",change,true);document.addEventListener("change",change,true);document.addEventListener("reset",reset,true);document.addEventListener("focusout",blur,true);
  return ()=>{observer.disconnect();document.removeEventListener("invalid",invalid,true);document.removeEventListener("input",change,true);document.removeEventListener("change",change,true);document.removeEventListener("reset",reset,true);document.removeEventListener("focusout",blur,true);for(const field of active.keys())clear(field);};
}
