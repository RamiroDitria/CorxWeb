/* Integrantes. Mientras la lista esté vacía, la página no muestra tarjetas.
   Ejemplo: { nombre: 'Nombre Apellido', rol: 'Aviónica', foto: '/equipo/nombre.webp' } */
export interface Integrante { nombre: string; rol: string; foto?: string }
export const EQUIPO: Integrante[] = [];
