import { hydrateRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { Field, TextInput, TextArea, SelectInput } from "../../src/ui/vitrina/primitives";
import "../../src/styles.css";

export function Harness(){
 useEffect(()=>{document.getElementById("root")!.dataset.hydrated="true";},[]);
 const [domain,setDomain]=useState("");
 const [invalid,setInvalid]=useState(true);
 return <main className="shell"><h1>Campos de teste</h1><form className="vt-form-stack">
  <Field label="Nome"><TextInput defaultValue="Loja"/></Field>
  <Field label="Código" hint="Informe o código."><TextInput/></Field>
  <Field label="Quantidade" error="Quantidade inválida."><TextInput type="number" defaultValue="0"/></Field>
  <p id="existing-description">Descrição existente.</p>
  <Field label="Domínio" hint="Informe o domínio." error={invalid?"Domínio inválido.":undefined}>
   <input id="existing-domain" aria-describedby="existing-description" aria-invalid={invalid} value={domain} onChange={event=>{setDomain(event.target.value);setInvalid(false);}}/>
  </Field>
  <Field label="Tipo"><SelectInput aria-invalid={false}><option value="catalog">Catálogo</option></SelectInput></Field>
  <Field label="Mensagem" hint="Informe a mensagem."><TextArea defaultValue="Olá"/></Field>
 </form></main>;
}
export function mount(onRecoverableError:(error:unknown)=>void){
 hydrateRoot(document.getElementById("root")!,<Harness/>,{identifierPrefix:"field-",onRecoverableError});
}
