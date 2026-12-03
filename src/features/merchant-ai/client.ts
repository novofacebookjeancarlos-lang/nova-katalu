import {studioMessages} from "./studio-rules";
import {apiError,UserError} from "../../lib/user-errors";
import type {SupabaseClient} from "@supabase/supabase-js";
export async function aiToken(db:SupabaseClient){
 const {data,error}=await db.auth.getSession();
 if(error||!data.session)throw new UserError("Entre novamente para usar a IA.");
 return data.session.access_token;
}
export async function aiRequest<T>(db:SupabaseClient,body:object,images:File[]=[]):Promise<T>{
 const headers:Record<string,string>={Authorization:"Bearer "+await aiToken(db)};
 let payload:BodyInit=JSON.stringify(body),url="/api/ai";
 if(images.length){const form=new FormData();form.append("payload",JSON.stringify(body));for(const image of images)form.append("image",image);payload=form;url+="?"+new URLSearchParams({shop:String((body as {shop?:string}).shop??"")});}
 else headers["Content-Type"]="application/json";
 const response=await fetch(url,{method:"POST",headers,body:payload});
 const data=await response.json().catch(()=>null);
 if(!response.ok)throw apiError(response.status,data?.message,{
   [studioMessages.brief]:studioMessages.brief,
   [studioMessages.metering]:studioMessages.metering,
   "Acesso não autorizado.":"Confira se sua loja está ativa e se o e-mail da conta foi confirmado.",
   "A Katálu IA ainda não foi ativada.":"A Katálu IA ainda não está disponível para a sua loja.",
   "Existe uma solicitação em processamento ou conciliação.":"Já há uma solicitação em andamento. Aguarde antes de enviar outra.",
   "Limite semanal atingido ou saldo insuficiente.":"Confira seu saldo de créditos e o limite de uso semanal.",
   "Limite temporário de utilização atingido.":"Você atingiu o limite temporário. Aguarde antes de tentar novamente.",
   "A categoria não existe mais. Prepare o cadastro novamente.":"A categoria foi removida. Peça à IA para preparar o cadastro novamente.",
   "Não foi possível cadastrar. Confira os dados ou se o nome já existe.":"Confira os dados e verifique se já existe um cadastro com esse nome.",
   "Envie até 4 imagens JPG, PNG ou WEBP de até 5 MB cada.":"Envie até 4 imagens JPG, PNG ou WEBP de até 5 MB cada.",
   "Mensagem ou imagens excedem o tamanho permitido.":"As imagens ou a mensagem excedem o tamanho permitido.",
   "Informe o nome exato de um produto do catálogo ou anexe uma foto. Nenhum crédito foi consumido.":"Informe o nome exato de um produto do catálogo ou anexe uma foto. Nenhum crédito foi consumido.",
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
   "Chave OpenAI não configurada.":"Chave OpenAI não configurada.",
   "Configuração de IA indisponível. Confira as migrações.":"Configuração de IA indisponível. Confira as migrações.",
 }, "Não foi possível concluir a solicitação na Katálu IA. Tente novamente.");
 return data as T;
}
