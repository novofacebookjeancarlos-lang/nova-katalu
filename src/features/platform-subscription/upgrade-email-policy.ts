export type UpgradeNotice={kind:"contracted"|"invoice"|"late"|"suspended"|"reactivated";label:string;amount:number;dueOn:string|null};
export function upgradeNotice(item:UpgradeNotice){
 const amount=(item.amount/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
 const due=item.dueOn?.split("-").reverse().join("/")??"Consulte no painel";
 const label=item.label.replace(/[\r\n]/g," ").slice(0,100);
 const templates={
  contracted:["Contratação registrada","Sua contratação foi registrada. O acesso depende do pagamento confirmado."],
  invoice:["Cobrança disponível","Uma mensalidade foi gerada. Confira o vencimento e o Pix na sua conta."],
  late:["Mensalidade em atraso","Regularize a cobrança para evitar suspensão do upgrade."],
  suspended:["Upgrade suspenso","O acesso a este upgrade foi suspenso. O plano principal tem sua própria vigência."],
  reactivated:["Upgrade reativado","O pagamento foi reconhecido e a vigência foi atualizada."]
 };
 const [subject,body]=templates[item.kind];
 return {subject:"Katálu | "+label+" — "+subject,text:body+"\nUpgrade: "+label+"\nMensalidade: "+amount+"\nVencimento: "+due+"\nConsulte sua conta: https://app.kataluu.com.br/"};
}
