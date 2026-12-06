import type { APIRoute } from "astro";
import { obtenerAdmin, sameOrigin } from "../../../lib/admin-auth";
import { consultarSupabase } from "../../../lib/supabase";
import { enHorario, estadoChat, listarMensajes, respuestaChat, uuid } from "../../../lib/chat";

export const GET: APIRoute = async ({ url, cookies }) => {
    const admin = await obtenerAdmin(cookies);
    if (!admin || admin.app_metadata.force_password_change) return respuestaChat({ error: "Vuelve a iniciar sesión." }, 401);
    try {
        const id = url.searchParams.get("id") ?? "";
        const conversaciones = await consultarSupabase("chat_conversaciones?select=id,correo,actualizada_en&order=actualizada_en.desc&limit=100");
        return respuestaChat({
            conversaciones, mensajes: uuid.test(id) ? await listarMensajes(id) : [],
            ...await estadoChat(),
        });
    } catch {
        return respuestaChat({ error: "No se pudo cargar el chat." }, 503);
    }
};

export const POST: APIRoute = async ({ request, cookies }) => {
    if (!sameOrigin(request)) return respuestaChat({ error: "Solicitud inválida." }, 403);
    const admin = await obtenerAdmin(cookies);
    if (!admin || admin.app_metadata.force_password_change) return respuestaChat({ error: "Vuelve a iniciar sesión." }, 401);
    try {
        const datos = await request.json().catch(() => null);
        if (typeof datos?.disponible === "boolean") {
            if (datos.disponible) {
                if (!enHorario()) return respuestaChat({ error: "El horario de atención ya terminó." }, 400);
                await consultarSupabase("chat_disponibilidad?on_conflict=agente", {
                    method: "POST", headers: { Prefer: "resolution=merge-duplicates" },
                    body: JSON.stringify({ agente: admin.id, hasta: new Date(Date.now() + 90000).toISOString() }),
                });
            } else {
                await consultarSupabase("chat_disponibilidad?agente=eq." + admin.id, { method: "DELETE" });
            }
            return respuestaChat(await estadoChat());
        }

        const id = typeof datos?.id === "string" ? datos.id : "";
        const texto = typeof datos?.texto === "string" ? datos.texto.trim() : "";
        if (!uuid.test(id) || !texto || texto.length > 2000) return respuestaChat({ error: "Revisa el mensaje." }, 400);
        await consultarSupabase("chat_mensajes", {
            method: "POST", body: JSON.stringify({ conversacion_id: id, autor: "equipo", texto }),
        });
        return respuestaChat({ mensajes: await listarMensajes(id) });
    } catch {
        return respuestaChat({ error: "No se pudo completar la operación." }, 503);
    }
};
