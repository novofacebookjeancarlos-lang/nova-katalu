-- Acesso de leitura do plano apenas para a camada de servidor autenticada.
grant execute on function public.store_access_allowed(uuid) to service_role;
