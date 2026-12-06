import type { APIRoute } from "astro";
import { createHmac } from "node:crypto";
import { sameOrigin } from "../../lib/admin-auth";
import { consultarSupabase } from "../../lib/supabase";
import { estadoChat, listarMensajes, respuestaChat, uuid } from "../../lib/chat";

const cookie = "djs_chat";

export const GET: APIRoute = async ({ cookies }) => {
    try {
        const id = cookies.get(cookie)?.value ?? "";
        const estado = await estadoChat();
        const mensajes = uuid.test(id) ? await listarMensajes(id) : [];
        const tieneCorreo = uuid.test(id) && Boolean((await consultarSupabase<Array<{ correo: string | null }>>(
            "chat_conversaciones?select=correo&id=eq." + id,
        ))[0]?.correo);
        return respuestaChat({ ...estado, mensajes, tieneCorreo });
    } catch {
        return respuestaChat({ error: "El chat no está disponible en este momento." }, 503);
    }
};

export const POST: APIRoute = async (context) => {
    const { request, cookies } = context;
    if (!sameOrigin(request)) return respuestaChat({ error: "Solicitud inválida." }, 403);
    try {
        const datos = await request.json().catch(() => null);
        const texto = typeof datos?.texto === "string" ? datos.texto.trim() : "";
        const correo = typeof datos?.correo === "string" ? datos.correo.trim() : "";
        if (!texto || texto.length > 2000) return respuestaChat({ error: "Escribe un mensaje de hasta 2.000 caracteres." }, 400);
        const estado = await estadoChat();
        const id = cookies.get(cookie)?.value ?? "";
        const conversacion = uuid.test(id) ? id : null;
        const registrado = conversacion && (await consultarSupabase<Array<{ correo: string | null }>>(
            "chat_conversaciones?select=correo&id=eq." + conversacion,
        ))[0]?.correo;
        if ((!estado.disponible && !registrado && !correo) ||
            (correo && (correo.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)))) {
            return respuestaChat({ error: "Ingresa un correo para que podamos responderte.", ...estado }, 400);
        }

        const origen = createHmac("sha256", import.meta.env.SUPABASE_SERVICE_ROLE_KEY)
            .update("chat:" + context.clientAddress).digest("hex");
        const creada = await consultarSupabase<string | null>("rpc/enviar_chat_publico", {
            method: "POST",
            body: JSON.stringify({ p_id: conversacion, p_origen: origen, p_correo: correo || null, p_texto: texto }),
        });
        if (!creada) return respuestaChat({ error: "Espera un momento antes de enviar otro mensaje." }, 429);
        cookies.set(cookie, creada, {
            path: "/api/chat", httpOnly: true, sameSite: "strict", secure: import.meta.env.PROD, maxAge: 86400 * 7,
        });
        return respuestaChat({ ...estado, tieneCorreo: Boolean(correo || registrado), mensajes: await listarMensajes(creada) });
    } catch {
        return respuestaChat({ error: "No se pudo enviar el mensaje. Inténtalo más tarde." }, 503);
    }
};
