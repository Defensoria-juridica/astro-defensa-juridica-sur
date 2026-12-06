import { createHmac, timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
import { consultarSupabase, supabaseConfigurado } from "./supabase";
import { FORUM_DEMO } from "./forum-demo";

const secreto = import.meta.env.VALORACIONES_SECRET ?? "";
export const claveCorreo = import.meta.env.RESEND_API_KEY;
export const correoRemitente = import.meta.env.RESEND_FROM_EMAIL || "contacto@defensajuridicasur.cl";
export const valoracionesActivas = !FORUM_DEMO && supabaseConfigurado && secreto.length >= 32 && Boolean(claveCorreo);
const duracionEnlace = 30 * 60 * 1000;

export interface Voto {
    respuesta: string;
    lector: string;
    estrellas: number;
    emitida: number;
}

export function huella(tipo: string, valor: string) {
    return createHmac("sha256", secreto).update(tipo + ":" + valor).digest("hex");
}

export function firmarVoto(voto: Voto) {
    const datos = Buffer.from(JSON.stringify(voto)).toString("base64url");
    return datos + "." + huella("enlace", datos);
}

export function leerVoto(token: string): Voto | null {
    if (!/^[\w-]{1,512}\.[0-9a-f]{64}$/.test(token)) return null;
    const [datos, firma] = token.split(".");
    if (!timingSafeEqual(Buffer.from(firma, "hex"), Buffer.from(huella("enlace", datos), "hex"))) return null;
    try {
        const voto = JSON.parse(Buffer.from(datos, "base64url").toString()) as Voto;
        const edad = Date.now() - voto.emitida;
        return edad >= 0 && edad <= duracionEnlace ? voto : null;
    } catch {
        return null;
    }
}

export function rpcValoraciones<T>(nombre: string, datos: Record<string, unknown>) {
    return consultarSupabase<T>("rpc/" + nombre, { method: "POST", body: JSON.stringify(datos) });
}
