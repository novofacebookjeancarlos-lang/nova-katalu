import {apiError,UserError} from "../../lib/user-errors";
import type {SupabaseClient} from "@supabase/supabase-js";
export async function aiToken(db:SupabaseClient){
 const {data,error}=await db.auth.getSession();
 if(error||!data.session)throw new UserError("Entre novamente para usar a IA.");
 return data.session.access_token;
}
export async function aiRequest<T>(db:SupabaseClient,body:object):Promise<T>{
 const response=await fetch("/api/ai",{method:"POST",headers:{Authorization:"Bearer "+await aiToken(db),"Content-Type":"application/json"},body:JSON.stringify(body)});
 const data=await response.json().catch(()=>null);
 if(!response.ok)throw apiError(response.status,data?.message,{
   "Acesso não autorizado.":"Confira se sua loja está ativa e se o e-mail da conta foi confirmado.",
   "A Katálu IA ainda não foi ativada.":"A Katálu IA ainda não está disponível para a sua loja.",
   "Existe uma solicitação em processamento ou conciliação.":"Já há uma solicitação em andamento. Aguarde antes de enviar outra.",
   "Limite semanal atingido ou saldo insuficiente.":"Confira seu saldo de créditos e o limite de uso semanal.",
   "Limite temporário de utilização atingido.":"Você atingiu o limite temporário. Aguarde antes de tentar novamente.",
   "A categoria não existe mais. Prepare o cadastro novamente.":"A categoria foi removida. Peça à IA para preparar o cadastro novamente.",
   "Não foi possível cadastrar. Confira os dados ou se o nome já existe.":"Confira os dados e verifique se já existe um cadastro com esse nome.",
   "Mensagem muito longa.":"Encurte a mensagem antes de enviar.",
   "Solicitação em conciliação. Não tente gerar novamente.":"Estamos verificando a solicitação. Aguarde antes de tentar novamente.",
   "Resultado em conciliação. Não envie outra solicitação.":"Estamos verificando o resultado. Aguarde antes de enviar outra solicitação.",
   "Não foi possível concluir. A reserva foi liberada.":"Não foi possível gerar o resultado. Os créditos reservados foram liberados.",
   "Saldo bloqueado para conciliação de uma recarga.":"Saldo bloqueado para conciliação de uma recarga.",
   "Pagador ainda não vinculado à assinatura.":"Pagador ainda não vinculado à assinatura.",
   "Valor da recarga inválido.":"Valor da recarga inválido.",
   "Recarga em conciliação. Atualize antes de tentar outra.":"Recarga em conciliação. Atualize antes de tentar outra.",
   "Recarga indisponível ou em conciliação. Atualize o saldo.":"Recarga indisponível ou em conciliação. Atualize o saldo.",
   "Limite de banners atingido. Remova um banner antes de aplicar.":"Limite de banners atingido. Remova um banner antes de aplicar.",
   "Produto indisponível ou limite de fotos atingido.":"Produto indisponível ou limite de fotos atingido.",
   "Imagem ou destino indisponível.":"Imagem ou destino indisponível.",
   "Não foi possível armazenar a imagem.":"Não foi possível armazenar a imagem.",
   "Registro ou destino indisponível.":"Registro ou destino indisponível.",
   "O registro mudou depois da proposta. Peça uma nova confirmação.":"O registro mudou depois da proposta. Peça uma nova confirmação.",
   "Estoque insuficiente ou quantidade inválida.":"Estoque insuficiente ou quantidade inválida.",
   "Pedido indisponível para essa operação.":"Pedido indisponível para essa operação.",
   "O novo preço é incompatível com a promoção atual.":"O novo preço é incompatível com a promoção atual.",
   "Não foi possível confirmar a alteração. Confira os dados antes de tentar novamente.":"Não foi possível confirmar a alteração. Confira os dados antes de tentar novamente.",
   "Chave OpenAI não configurada.":"Chave OpenAI não configurada.",
   "Configuração de IA indisponível. Confira as migrações.":"Configuração de IA indisponível. Confira as migrações.",
 }, "Não foi possível concluir a solicitação na Katálu IA. Tente novamente.");
 return data as T;
}
