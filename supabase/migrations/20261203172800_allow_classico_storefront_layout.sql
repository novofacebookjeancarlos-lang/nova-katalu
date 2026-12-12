do $migration$
declare
  target regprocedure;
  definition text;
  previous_ids constant text := $ids$'geral','colecoes','fitness','sneakers','rituais'$ids$;
  supported_ids constant text := $ids$'geral','colecoes','fitness','sneakers','rituais','classico'$ids$;
begin
  foreach target in array array[
    'public.normalize_storefront_layout_options(jsonb)'::regprocedure,
    'public.normalize_storefront_theme(jsonb,text)'::regprocedure
  ] loop
    definition := pg_get_functiondef(target);
    if strpos(definition, supported_ids) > 0 then
      continue;
    end if;
    if strpos(definition, previous_ids) = 0 then
      raise exception 'Lista de layouts não encontrada em %', target;
    end if;
    execute replace(definition, previous_ids, supported_ids);
  end loop;
  if public.normalize_storefront_theme('{"layoutId":"classico","settingsByLayout":{"classico":{"columns":4}}}'::jsonb, 'catalog')#>>'{settingsByLayout,classico,columns}' is distinct from '4'
     or public.normalize_storefront_theme('{"layoutId":"classico"}'::jsonb, 'catalog')->>'layoutId' is distinct from 'classico'
     or public.normalize_storefront_theme('{"layoutId":"desconhecido"}'::jsonb, 'catalog')->>'layoutId' is distinct from 'geral' then
    raise exception 'Falha ao validar a normalização do Catálogo clássico';
  end if;
end
$migration$;
