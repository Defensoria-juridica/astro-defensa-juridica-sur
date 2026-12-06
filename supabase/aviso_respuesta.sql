begin;
alter table public.respuestas add column aviso_estado text
  check (aviso_estado in ('pendiente', 'aceptado'));

create function public.publicar_respuesta_con_aviso(p_consulta uuid, p_contenido text, p_slug text)
returns uuid language plpgsql security invoker set search_path = ''
as $$
declare respuesta uuid;
begin
  update public.consultas
    set estado = 'publicada', slug = coalesce(slug, p_slug),
        publicada_en = now(), actualizada_en = now()
    where id = p_consulta;
  if not found then return null; end if;
  insert into public.respuestas (consulta_id, contenido, publicada, aviso_estado)
    values (p_consulta, p_contenido, true, 'pendiente')
    returning id into respuesta;
  return respuesta;
end;
$$;
revoke all on function public.publicar_respuesta_con_aviso(uuid,text,text) from public, anon, authenticated;
grant execute on function public.publicar_respuesta_con_aviso(uuid,text,text) to service_role;
commit;
