import { consultarSupabase } from "./supabase";

export const horarioTexto = "Lunes a viernes, 09:00 a 18:00 · hora de Chile continental";
export const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const reloj = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Santiago", weekday: "short", hour: "2-digit", hourCycle: "h23",
});

export function enHorario(fecha = new Date()) {
    const partes = reloj.formatToParts(fecha);
    const dia = partes.find(({ type }) => type === "weekday")?.value;
    const hora = Number(partes.find(({ type }) => type === "hour")?.value);
    return Boolean(dia && dia !== "Sat" && dia !== "Sun" && hora >= 9 && hora < 18);
}

export async function estadoChat() {
    const abierto = enHorario();
    const disponible = abierto && Boolean((await consultarSupabase<unknown[]>(
        `chat_disponibilidad?select=agente&hasta=gt.${encodeURIComponent(new Date().toISOString())}&limit=1`,
    )).length);
    return { abierto, disponible };
}

export function listarMensajes(id: string) {
    return consultarSupabase("chat_mensajes?select=id,autor,texto&order=id.desc&limit=100&conversacion_id=eq." + id);
}

export function respuestaChat(datos: unknown, status = 200) {
    return Response.json(datos, { status, headers: { "Cache-Control": "no-store" } });
}
