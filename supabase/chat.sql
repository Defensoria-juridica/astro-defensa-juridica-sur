begin;
create table public.chat_conversaciones (
  id uuid primary key default gen_random_uuid(),
  origen text not null,
  correo text,
  actualizada_en timestamptz not null default now()
);
create index chat_conversaciones_origen_idx on public.chat_conversaciones (origen, actualizada_en);
create index chat_conversaciones_recientes_idx on public.chat_conversaciones (actualizada_en desc);
create table public.chat_mensajes (
  id bigint generated always as identity primary key,
  conversacion_id uuid not null references public.chat_conversaciones(id) on delete cascade,
  autor text not null check (autor in ('visitante', 'equipo')),
  texto text not null check (char_length(texto) between 1 and 2000),
  creado_en timestamptz not null default now()
);
create index chat_mensajes_conversacion_idx on public.chat_mensajes (conversacion_id, id);
create table public.chat_disponibilidad (
  agente uuid primary key,
  hasta timestamptz not null
);
alter table public.chat_conversaciones enable row level security;
alter table public.chat_mensajes enable row level security;
alter table public.chat_disponibilidad enable row level security;
revoke all on public.chat_conversaciones, public.chat_mensajes, public.chat_disponibilidad from public, anon, authenticated;
grant select, insert, update on public.chat_conversaciones, public.chat_mensajes to service_role;
grant select, insert, update, delete on public.chat_disponibilidad to service_role;
grant usage on sequence public.chat_mensajes_id_seq to service_role;

create function public.enviar_chat_publico(p_id uuid, p_origen text, p_correo text, p_texto text)
returns uuid language plpgsql security invoker set search_path = ''
as $$
declare v_id uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_origen, 961));
  if (select count(*) from public.chat_mensajes m
      join public.chat_conversaciones c on c.id=m.conversacion_id
      where c.origen=p_origen and c.actualizada_en > now()-interval '1 hour'
      and m.autor='visitante' and m.creado_en > now()-interval '1 hour') >= 60 then
    return null;
  end if;
  if p_id is not null then
    select id into v_id from public.chat_conversaciones where id=p_id for update;
  end if;
  if v_id is null then
    if (select count(*) from public.chat_conversaciones where origen=p_origen
        and actualizada_en > now()-interval '1 hour') >= 10 then return null; end if;
    insert into public.chat_conversaciones(origen, correo) values(p_origen,p_correo) returning id into v_id;
  else
    update public.chat_conversaciones set actualizada_en=now(), correo=coalesce(p_correo,correo) where id=v_id;
  end if;
  insert into public.chat_mensajes(conversacion_id,autor,texto) values(v_id,'visitante',p_texto);
  return v_id;
end;
$$;
revoke all on function public.enviar_chat_publico(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.enviar_chat_publico(uuid,text,text,text) to service_role;
commit;
