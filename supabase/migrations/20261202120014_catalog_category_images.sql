-- Compatibilidade: mantém a RPC de importação legada, acrescenta imagem opcional à categoria.
alter table public.categories add column photo text check (photo is null or length(photo) <= 2048);

create function public.import_catalog_backup_with_category_images(
  shop uuid, backup_digest text, category_names text[], products jsonb, category_photos jsonb
) returns boolean language plpgsql security invoker set search_path = ''
as $$
declare item record;
begin
  if not public.owns_store(shop) then raise exception 'Loja indisponível'; end if;
  if coalesce(jsonb_typeof(category_photos),'') <> 'array' then
    raise exception 'Fotos de categorias inválidas';
  end if;
  if jsonb_array_length(category_photos) > 100 then raise exception 'Limite de fotos de categorias'; end if;
  for item in select * from jsonb_to_recordset(category_photos) as c(name text, photo text)
  loop
    if item.name is null or not coalesce(item.name = any(category_names),false)
      or item.photo is null or length(item.photo) > 2048
      or item.photo !~ ('^https?://[^/?#]+/api/media[?]key=vitrina-media(%2[Ff]|/)' || shop::text ||
        '(%2[Ff]|/)product(%2[Ff]|/)[0-9a-fA-F-]{36}[.](jpg|png|webp|avif)$') then
      raise exception 'Foto de categoria inválida';
    end if;
  end loop;
  if not public.import_catalog_backup(shop, backup_digest, category_names, products) then return false; end if;
  for item in select * from jsonb_to_recordset(category_photos) as c(name text, photo text)
  loop
    update public.categories set photo = item.photo
      where store_id = shop and name = item.name and photo is null;
  end loop;
  return true;
end
$$;
revoke all on function public.import_catalog_backup_with_category_images(uuid,text,text[],jsonb,jsonb) from public;
grant execute on function public.import_catalog_backup_with_category_images(uuid,text,text[],jsonb,jsonb) to authenticated;
