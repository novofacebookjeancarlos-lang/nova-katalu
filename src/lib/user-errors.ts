/** Only messages authored by the application may cross into the interface. */
export class UserError extends Error {}

const errorsByCode: Record<string, string> = {
  "42501": "Sua conta não tem permissão para concluir esta ação.",
  "23505": "Já existe um registro com esses dados. Confira as informações e tente novamente.",
  "23503": "Este registro está vinculado a outros dados. Confira os vínculos antes de continuar.",
  "PGRST301": "Sua sessão expirou. Entre novamente para continuar.",
  "PGRST303": "Sua sessão expirou. Entre novamente para continuar.",
  "session_not_found": "Sua sessão expirou. Entre novamente para continuar.",
  "session_expired": "Sua sessão expirou. Entre novamente para continuar.",
  "over_request_rate_limit": "Você fez várias tentativas. Aguarde um pouco antes de tentar novamente.",
  "over_email_send_rate_limit": "Já enviamos um e-mail há pouco. Aguarde antes de pedir outro.",
  "email_exists": "O endereço informado já está em uso. Use outro e-mail.",
  "same_password": "Escolha uma senha diferente da atual.",
  "otp_expired": "O link expirou. Solicite um novo link e tente novamente.",
  "email_address_invalid": "Confira o endereço de e-mail e tente novamente.",
};

const knownDatabaseMessages: Record<string, string> = {
  "Variação indisponível ou saldo insuficiente": "A variação não está disponível ou o estoque é insuficiente. Confira a quantidade.",
  "Informe quantidade e motivo": "Preencha a quantidade e o motivo da movimentação.",
  "Conclua a configuração da loja": "Conclua a configuração da sua loja antes de publicar.",
  "Cadastre o primeiro produto visível": "Cadastre pelo menos um produto visível antes de publicar.",
  "Confirme o pagamento real da assinatura antes de publicar": "Aguarde a confirmação do pagamento da assinatura antes de publicar.",
  "Fotos de categorias inválidas": "Confira as fotos das categorias no arquivo de backup.",
  "Foto de categoria inválida": "Confira o arquivo da foto da categoria.",
  "Limite de fotos de categorias": "O arquivo tem fotos de categorias demais. Reduza a quantidade e tente novamente.",
  "Plano não pode ser alterado após a publicação": "A loja já foi publicada. Fale com o suporte para alterar o plano.",
  "Assinatura iniciada: alteração de plano requer suporte": "Sua assinatura já começou. Fale com o suporte para mudar de plano.",
};

export const approvedMessage = (messages: Readonly<Record<string, string>>, key: unknown) =>
  typeof key === "string" && Object.hasOwn(messages, key) ? messages[key] : undefined;

export function userErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof UserError) return error.message;
  if (typeof error !== "object" || error === null) return fallback;
  const { code, message } = error as { code?: unknown; message?: unknown };
  return approvedMessage(knownDatabaseMessages, message) ?? approvedMessage(errorsByCode, code) ?? fallback;
}

export function apiError(status: number, message: unknown, approved: Readonly<Record<string, string>>, fallback: string) {
  if (status === 401) return new UserError("Sua sessão expirou. Entre novamente para continuar.");
  if (status === 429) return new UserError("Você fez várias tentativas. Aguarde um pouco antes de tentar novamente.");
  return new UserError(approvedMessage(approved, message) ?? fallback);
}
