begin;

create table if not exists public.valoraciones_respuesta (
  respuesta_id uuid not null references public.respuestas(id) on delete cascade,
  lector text not null,
  estrellas smallint not null check (estrellas between 1 and 5),
  emitida_en bigint not null,
  primary key (respuesta_id, lector)
);

create table if not exists public.envios_valoracion (
  lector text not null,
  origen text not null,
  creado_en timestamptz not null default now()
);

alter table public.valoraciones_respuesta enable row level security;
alter table public.envios_valoracion enable row level security;
revoke all on public.valoraciones_respuesta, public.envios_valoracion from public, anon, authenticated;

create or replace function public.resumen_valoraciones(p_respuestas uuid[])
returns table (respuesta_id uuid, cantidad integer, promedio numeric)
language sql stable security definer set search_path = ''
as $$
  select v.respuesta_id, count(*)::integer, round(avg(v.estrellas), 1)
  from public.valoraciones_respuesta v
  join public.respuestas r on r.id = v.respuesta_id
  join public.consultas c on c.id = r.consulta_id
  where v.respuesta_id = any(p_respuestas) and r.publicada and c.estado = 'publicada'
  group by v.respuesta_id;
$$;

create or replace function public.reservar_envio_valoracion(p_lector text, p_origen text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(57012061);
  delete from public.envios_valoracion where creado_en < now() - interval '1 day';
  if (select count(*) from public.envios_valoracion where lector = p_lector and creado_en > now() - interval '1 hour') >= 5
    or (select count(*) from public.envios_valoracion where origen = p_origen and creado_en > now() - interval '1 hour') >= 20
    or (select count(*) from public.envios_valoracion) >= 100 then
    return false;
  end if;
  insert into public.envios_valoracion (lector, origen) values (p_lector, p_origen);
  return true;
end;
$$;

create or replace function public.guardar_valoracion(p_respuesta uuid, p_lector text, p_estrellas smallint, p_emitida bigint)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.respuestas r join public.consultas c on c.id = r.consulta_id
  where r.id = p_respuesta and r.publicada and c.estado = 'publicada'
  for share of r, c;
  if not found then return false; end if;

  insert into public.valoraciones_respuesta as v (respuesta_id, lector, estrellas, emitida_en)
  values (p_respuesta, p_lector, p_estrellas, p_emitida)
  on conflict (respuesta_id, lector) do update
  set estrellas = excluded.estrellas, emitida_en = excluded.emitida_en
  where v.emitida_en < excluded.emitida_en;
  return found;
end;
$$;

revoke all on function public.resumen_valoraciones(uuid[]),
  public.reservar_envio_valoracion(text, text),
  public.guardar_valoracion(uuid, text, smallint, bigint) from public, anon, authenticated;
grant execute on function public.resumen_valoraciones(uuid[]),
  public.reservar_envio_valoracion(text, text),
  public.guardar_valoracion(uuid, text, smallint, bigint) to service_role;

commit;
