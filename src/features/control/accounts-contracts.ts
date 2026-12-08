import { z } from "zod";
const reason=z.string().trim().min(5).max(300);
const target=z.string().uuid();
const email=z.string().trim().email().max(254);
const password=z.string().min(12).max(128);
export const accountOperation=z.discriminatedUnion("op",[
 z.object({op:z.literal("invite"),email,reason}).strict(),
 z.object({op:z.literal("edit_name"),target,name:z.string().trim().min(2).max(120),reason}).strict(),
 z.object({op:z.literal("edit_email"),target,email,reason}).strict(),
 z.object({op:z.literal("reset_password"),target,password,reason}).strict(),
 z.object({op:z.literal("suspend"),target,reason}).strict(),
 z.object({op:z.literal("reactivate"),target,reason}).strict(),
 z.object({op:z.literal("revoke_sessions"),target,reason}).strict(),
 z.object({op:z.literal("delete"),target,reason}).strict(),
 z.object({op:z.literal("sandbox_status")}).strict(),
 z.object({op:z.literal("sandbox_confirm"),payment:z.string().regex(/^pay_[a-zA-Z0-9_]{1,145}$/),reason:z.string().trim().min(8).max(100),confirmed:z.literal(true),expectedAmountCents:z.number().int().positive().max(2147483647)}).strict(),
 z.object({op:z.literal("payment"),payment:z.string().min(1).max(150)}).strict(),
 z.object({op:z.literal("reconcile_payment"),payment:z.string().min(1).max(150),reason}).strict(),
]);
export type AccountOperation=z.infer<typeof accountOperation>;
export type AccountRow={id:string;email:string;name:string;created_at:string|null;last_sign_in_at:string|null;confirmed:boolean;administrator:boolean;blocked:boolean;block_reason:string|null;store_id:string|null;slug:string|null;sales_mode:string|null;suspended_at:string|null;subscription:string|null;paid_until:string|null;monthly_cents:number|null;provider_environment:string|null;store_status:string;sessions:number};
export type AccountPage={total:number;counts:{all:number;with_store:number;without_store:number;blocked:number};rows:AccountRow[]};
export const accountStatus:Record<string,string>={without_store:"Sem loja",suspended:"Loja suspensa",active:"Ativa",expired:"Vencida",pending:"Pendente"};
export const subscriptionLabel:Record<string,string>={active:"Ativa",pending:"Pendente",late:"Vencida",past_due:"Vencida",expired:"Vencida",suspended:"Suspensa",canceled:"Cancelada",cancelled:"Cancelada"};
export const operationsLabel:Record<string,string>={invite:"Convidar usuário",edit_name:"Alterar nome",edit_email:"Alterar e-mail",reset_password:"Redefinir senha",suspend:"Suspender conta",reactivate:"Reativar conta",revoke_sessions:"Encerrar sessões",delete:"Excluir conta",reconcile_payment:"Conciliar cobrança",edit_store:"Editar loja",suspended:"Suspender loja",reactivated:"Reativar loja",grant_admin:"Conceder acesso administrativo",revoke_admin:"Revogar acesso administrativo",grant_courtesy:"Conceder cortesia",revoke_courtesy:"Revogar cortesia",delete_empty_store:"Excluir loja vazia",refund:"Estorno de cobrança",support_note:"Nota de suporte"};
