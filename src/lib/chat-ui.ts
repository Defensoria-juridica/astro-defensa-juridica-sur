export interface Mensaje {
    id: number;
    autor: "visitante" | "equipo";
    texto: string;
}

export function pintarMensajes(lista: HTMLOListElement, mensajes: Mensaje[]) {
    const ultimo = String(mensajes[0]?.id ?? "");
    if (lista.dataset.ultimo === ultimo) return;
    lista.dataset.ultimo = ultimo;
    lista.replaceChildren(...mensajes.slice().reverse().map((mensaje) => {
        const item = document.createElement("li");
        item.className = "chat-mensaje";
        const autor = document.createElement("strong");
        autor.textContent = mensaje.autor === "equipo" ? "Equipo: " : "Visitante: ";
        item.append(autor, mensaje.texto);
        return item;
    }));
    lista.scrollTop = lista.scrollHeight;
}
