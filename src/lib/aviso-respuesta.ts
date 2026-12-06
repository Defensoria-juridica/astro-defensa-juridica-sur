import { consultarSupabase } from "./supabase";

export async function enviarAvisoRespuesta(respuesta: string, correo: string, enlace: URL) {
    const clave = import.meta.env.RESEND_API_KEY;
    const remitente = import.meta.env.RESEND_FROM_EMAIL || "contacto@defensajuridicasur.cl";
    if (!clave || !correo) return false;

    try {
        const envio = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
                Authorization: `Bearer ${clave}`,
                "Content-Type": "application/json",
                "Idempotency-Key": `foro-respuesta/${respuesta}`,
            },
            body: JSON.stringify({
                from: remitente,
                to: [correo],
                subject: "Tu consulta ya tiene respuesta | Defensa Jurídica Sur",
                text: `Hola,\n\nEl equipo de Defensa Jurídica Sur publicó una respuesta a tu consulta. Puedes leerla aquí:\n\n${enlace.href}\n\nEquipo Defensa Jurídica Sur`,
            }),
            signal: AbortSignal.timeout(10000),
        });
        if (!envio.ok) {
            console.error("El proveedor rechazó el aviso de respuesta", envio.status);
            return false;
        }
        await consultarSupabase(`respuestas?id=eq.${respuesta}&aviso_estado=eq.pendiente`, {
            method: "PATCH",
            headers: { Prefer: "return=minimal" },
            body: JSON.stringify({ aviso_estado: "aceptado" }),
        });
        return true;
    } catch {
        console.error("No se pudo completar el aviso de respuesta.");
        return false;
    }
}
