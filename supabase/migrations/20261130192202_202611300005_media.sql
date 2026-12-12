insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('vitrina-media','vitrina-media',true,5242880,array['image/jpeg','image/png','image/webp','image/avif'])
on conflict (id) do nothing;

create function public.owns_media_path(object_name text) returns boolean
language sql stable security definer set search_path=''
as $$
 select exists(select 1 from public.stores s
 where s.owner_id=(select auth.uid()) and s.id::text=split_part(object_name,'/',1)
 and split_part(object_name,'/',2) in ('logo','product'))
$$;
revoke all on function public.owns_media_path(text) from public;
grant execute on function public.owns_media_path(text) to authenticated;

create policy vitrina_media_insert on storage.objects for insert to authenticated
with check (bucket_id='vitrina-media' and public.owns_media_path(name));
create policy vitrina_media_owner_list on storage.objects for select to authenticated
using (bucket_id='vitrina-media' and public.owns_media_path(name));
create policy vitrina_media_owner_delete on storage.objects for delete to authenticated
using (bucket_id='vitrina-media' and public.owns_media_path(name));
