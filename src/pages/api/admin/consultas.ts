import type { APIRoute } from "astro";
import { sesionValida, sameOrigin } from "../../../lib/admin-auth";
import { enviarAvisoRespuesta } from "../../../lib/aviso-respuesta";
import { consultarSupabase } from "../../../lib/supabase";

const crearSlug = (titulo: string, id: string) =>
  `${titulo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 120)}-${id.slice(0, 8)}`;

export const POST: APIRoute = async ({ request, cookies, redirect, site }) => {
  if (!sameOrigin(request)) return new Response('Solicitud inválida', { status: 403 });
  if (!(await sesionValida(cookies))) return redirect("/admin/login", 303);

  const datos = await request.formData();
  const id = String(datos.get("id") ?? "");
  const accion = String(datos.get("accion") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Solicitud inválida", { status: 400 });

  const registros = await consultarSupabase<Array<{
    titulo: string;
    correo: string;
    slug: string | null;
    estado: string;
    categorias: { slug: string } | null;
  }>>(`consultas?select=titulo,correo,slug,estado,categorias(slug)&id=eq.${encodeURIComponent(id)}&limit=1`);
  const consulta = registros[0];
  if (!consulta) return new Response("Consulta no encontrada", { status: 404 });

  if (accion === "responder" || accion === "reintentar_aviso") {
    const slug = consulta.slug ?? crearSlug(consulta.titulo, id);
    let respuestaId: string;
    if (accion === "responder") {
      const contenido = String(datos.get("contenido") ?? "").trim();
      if (contenido.length < 20 || contenido.length > 10000) {
        return new Response("La respuesta no tiene una extensión válida", { status: 400 });
      }
      const creada = await consultarSupabase<string | null>("rpc/publicar_respuesta_con_aviso", {
        method: "POST",
        body: JSON.stringify({ p_consulta: id, p_contenido: contenido, p_slug: slug }),
      });
      if (!creada) return new Response("Consulta no encontrada", { status: 404 });
      respuestaId = creada;
    } else {
      respuestaId = String(datos.get("respuesta_id") ?? "");
      if (consulta.estado !== "publicada" || !consulta.slug || !/^[0-9a-f-]{36}$/i.test(respuestaId)) {
        return new Response("Solicitud inválida", { status: 400 });
      }
      const pendientes = await consultarSupabase<unknown[]>(
        `respuestas?select=id&id=eq.${respuestaId}&consulta_id=eq.${id}&publicada=eq.true&aviso_estado=eq.pendiente&limit=1`,
      );
      if (!pendientes.length) return redirect("/admin/consultas?estado=publicada", 303);
    }
    const categoria = consulta.categorias?.slug;
    const enviado = Boolean(site && categoria && await enviarAvisoRespuesta(
      respuestaId, consulta.correo, new URL(`/consultas-juridicas/${encodeURIComponent(categoria)}/${encodeURIComponent(slug)}/`, site),
    ));
    return redirect(`/admin/consultas?estado=publicada&mensaje=${enviado ? "aviso_aceptado" : "aviso_pendiente"}`, 303);
  }

  if (accion === "publicar") {
    await consultarSupabase(`consultas?id=eq.${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        estado: "publicada",
        publicada_en: new Date().toISOString(),
        slug: consulta.slug ?? crearSlug(consulta.titulo, id),
        actualizada_en: new Date().toISOString(),
      }),
    });
  } else if (accion === "rechazar") {
    await consultarSupabase(`consultas?id=eq.${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ estado: "rechazada", actualizada_en: new Date().toISOString() }),
    });
  } else {
    return new Response("Acción inválida", { status: 400 });
  }

  return redirect(`/admin/consultas?estado=${accion === "rechazar" ? "rechazada" : "publicada"}&mensaje=1`, 303);
};

export const prerender = false;
