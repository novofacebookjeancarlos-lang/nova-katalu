export const oauthMessages={
  "expired": "A autorização expirou ou a sessão mudou. Clique em Conectar novamente no mesmo navegador.",
  "denied": "A autorização não foi concluída. Confira as permissões no serviço e tente novamente.",
  "config": "A integração ainda precisa de configuração pela Katálu. Entre em contato com o suporte.",
  "token": "O serviço não entregou uma autorização válida. Tente novamente. Se persistir, contate o suporte.",
  "credentials": "O serviço recusou as credenciais do aplicativo. Entre em contato com o suporte da Katálu.",
  "identity": "Não foi possível verificar a conta autorizada. Confira a autorização e tente novamente.",
  "save": "A autorização foi recebida, mas não foi possível salvar a conexão. Entre em contato com o suporte.",
  "store": "Esta loja não está disponível para conexão."
} as const;
export type OAuthFailure=keyof typeof oauthMessages;
export function oauthFailure(value:unknown):OAuthFailure|undefined{return typeof value==="string"&&Object.hasOwn(oauthMessages,value)?value as OAuthFailure:undefined;}
