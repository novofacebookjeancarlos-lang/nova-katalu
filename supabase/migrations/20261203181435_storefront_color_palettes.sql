do $migration$
declare
  definition text := pg_get_functiondef('public.normalize_storefront_theme(jsonb,text)'::regprocedure);
  anchor constant text := $anchor$'schemaVersion', 1,$anchor$;
  palette_entry constant text := $entry$
    'palette', (
      select jsonb_object_agg(color_key, lower(value #>> array['palette', color_key]))
      from unnest(array['background','surface','text','primary','promotion']) as keys(color_key)
      where value #>> array['palette', color_key] ~ '^#[0-9A-Fa-f]{6}$'
      having count(*) = 5
    ),
  $entry$;
  sample constant jsonb := '{"palette":{"background":"#F7F8FA","surface":"#FFFFFF","text":"#171717","primary":"#146C43","promotion":"#B42318","unexpected":"#000000"}}';
begin
  if strpos(definition, palette_entry) = 0 then
    if strpos(definition, anchor) = 0 then
      raise exception 'Não foi possível localizar a versão do tema da vitrine';
    end if;
    execute replace(definition, anchor, anchor || palette_entry);
  end if;
  if public.normalize_storefront_theme(sample, 'catalog')->'palette'
      is distinct from '{"background":"#f7f8fa","surface":"#ffffff","text":"#171717","primary":"#146c43","promotion":"#b42318"}'::jsonb
     or public.normalize_storefront_theme('{"palette":{"primary":"red"}}', 'storefront') ? 'palette'
     or public.normalize_storefront_theme('{"layoutId":"classico"}', 'catalog') ? 'palette' then
    raise exception 'Falha ao validar a paleta da vitrine';
  end if;
end
$migration$;
