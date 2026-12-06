import type { APIRoute } from "astro";
import { ADMIN_EMAILS, sameOrigin } from "../../lib/admin-auth";
import { consultarSupabase } from "../../lib/supabase";
import {
    claveCorreo, correoRemitente, firmarVoto, huella, leerVoto, rpcValoraciones, valoracionesActivas,
} from "../../lib/valoraciones";

const responder = (status: number, mensaje: string) => Response.json({ mensaje }, {
    status, headers: { "Cache-Control": "no-store" },
});

export const POST: APIRoute = async (context) => {
    const { request, site } = context;
    if (!sameOrigin(request)) return responder(403, "Solicitud inválida.");
    if (!valoracionesActivas || !site) return responder(503, "Las valoraciones aún no están disponibles.");
    const datos = await request.json().catch(() => null);
    if (!datos || typeof datos !== "object") return responder(400, "Solicitud inválida.");

    try {
        if (typeof datos.token === "string") {
            const voto = leerVoto(datos.token);
            if (!voto) return responder(400, "El enlace venció o es inválido. Solicita uno nuevo desde la respuesta.");
            const actualizado = await rpcValoraciones<boolean>("guardar_valoracion", {
                p_respuesta: voto.respuesta, p_lector: voto.lector,
                p_estrellas: voto.estrellas, p_emitida: voto.emitida,
            });
            return actualizado
                ? responder(200, "Tu valoración quedó guardada.")
                : responder(409, "Este enlace ya se usó, fue reemplazado o la respuesta dejó de estar disponible.");
        }

        const correo = typeof datos.correo === "string" ? datos.correo.trim().toLowerCase() : "";
        const { respuesta, estrellas } = datos;
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) || correo.length > 254) {
            return responder(400, "Ingresa un correo electrónico válido.");
        }
        if (correo === ADMIN_EMAILS.owner || correo === ADMIN_EMAILS.lawyer) {
            return responder(403, "Las cuentas que publican las respuestas del equipo no pueden valorarlas.");
        }
        if (typeof respuesta !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(respuesta)
            || !Number.isInteger(estrellas) || estrellas < 1 || estrellas > 5) {
            return responder(400, "Selecciona entre 1 y 5 estrellas.");
        }
        const publicadas = await consultarSupabase<Array<{ id: string }>>(
            `respuestas?select=id,consultas!inner(id)&id=eq.${respuesta}&publicada=eq.true&consultas.estado=eq.publicada&limit=1`,
        );
        if (!publicadas.length) return responder(404, "La respuesta dejó de estar disponible.");

        const lector = huella("lector", correo);
        const permitido = await rpcValoraciones<boolean>("reservar_envio_valoracion", {
            p_lector: lector, p_origen: huella("origen", context.clientAddress),
        });
        if (!permitido) return responder(429, "Se alcanzó el límite de envíos. Inténtalo más tarde.");

        const enlace = new URL("/confirmar-valoracion/", site);
        enlace.hash = firmarVoto({ respuesta, lector, estrellas, emitida: Date.now() });
        const envio = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: { Authorization: `Bearer ${claveCorreo}`, "Content-Type": "application/json" },
            body: JSON.stringify({
                from: correoRemitente, to: [correo], subject: "Confirma tu valoración en Defensa Jurídica Sur",
                text: `Elegiste ${estrellas} de 5 estrellas. Abre este enlace para confirmar tu valoración:\n${enlace}\n\nEl enlace vence en 30 minutos. Si no lo solicitaste, puedes ignorar este correo.`,
            }),
            signal: AbortSignal.timeout(15000),
        });
        if (!envio.ok) {
            console.error("Error al enviar el enlace de valoración", envio.status);
            return responder(502, "No pudimos enviar el correo. Inténtalo más tarde.");
        }
        return responder(200, "Revisa tu correo y abre el enlace para confirmar tu valoración.");
    } catch {
        console.error("Error al procesar la valoración.");
        return responder(500, "No pudimos procesar la valoración. Inténtalo más tarde.");
    }
};
