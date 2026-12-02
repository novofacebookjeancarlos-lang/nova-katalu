import * as Dialog from "@radix-ui/react-dialog";
import { MailCheck, ArrowRight, X } from "lucide-react";
import {motion,useReducedMotion} from "motion/react";
import {RippleButton} from "../../ui/vitrina/motion/ripple-button";

export function EmailConfirmation({email,onClose}:{email:string;onClose:()=>void}){
 const reduce=useReducedMotion();
 return <Dialog.Root open onOpenChange={open=>{if(!open)onClose();}}><Dialog.Portal>
  <Dialog.Overlay className="access-confirmation-overlay"/>
  <Dialog.Content className="access-confirmation">
   <div className="access-confirmation-top"><Dialog.Close asChild><button type="button" aria-label="Fechar confirmação"><X size={20}/></button></Dialog.Close></div>
   <motion.div className="access-confirmation-art" aria-hidden="true" initial={reduce?false:{scale:.8}} animate={{scale:1}} transition={reduce?{duration:0}:{type:"spring",bounce:.25,duration:.5}}><MailCheck size={38} strokeWidth={1.7}/></motion.div>
   <div className="access-confirmation-body"><Dialog.Title>Confira seu e-mail</Dialog.Title><Dialog.Description>Enviamos um link de confirmação para o endereço abaixo. Confirme seu e-mail para acessar o painel.</Dialog.Description><strong className="access-confirmation-email">{email}</strong><p className="access-confirmation-hint">Se não encontrar a mensagem, confira a pasta de spam ou lixo eletrônico.</p></div>
   <div className="access-confirmation-actions"><Dialog.Close asChild><RippleButton className="access-submit" type="button">Entendi <ArrowRight size={16}/></RippleButton></Dialog.Close></div>
  </Dialog.Content>
 </Dialog.Portal></Dialog.Root>;
}
