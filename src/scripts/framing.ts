import { lerp } from './motion';

/** Hasta dónde llega el menú flotante en celular, más aire. */
export const NAV_SAFE_TOP = 86;
/** Margen inferior. */
export const BORDE = 10;

export interface Fit {
	s: number;
	cx: number;
	cy: number;
}

/**
 * Encuadre del material de video dentro del viewport.
 *
 * `open` va de 0 a 1:
 *   0 = cubre toda la pantalla (mientras hay cielo, sin franjas negras)
 *   1 = entra el cuadro completo (ya sobre negro, para ver el cohete entero)
 *
 * En celular sólo se cubre a lo ancho: cubrir también a lo alto obligaría a una
 * escala en la que el cohete no entra debajo del menú. Queda una banda negra
 * fina arriba, justo donde va el menú, y el cohete baja para no quedar tapado.
 *
 * Lo usan el engine y el despiece, así que la costura entre los dos no se
 * puede desalinear por tocar uno solo.
 */
export function mediaFit(
	vw: number,
	vh: number,
	mobile: boolean,
	W: number,
	H: number,
	open: number,
): Fit {
	if (mobile) {
		// El cohete vertical mide unos 600 px dentro del recuadro de 720.
		// Primero manda que entre entero y por debajo del menú; recién después,
		// cubrir a lo ancho. Al revés, en pantallas cortas la punta se metía
		// abajo del menú y la cola se salía por abajo.
		const ALTO_COHETE = 600;
		const disponible = vh - NAV_SAFE_TOP - BORDE;
		const cubrir = Math.max(vw / W, vh / H);
		const s = Math.min(cubrir, disponible / ALTO_COHETE);
		const medio = (ALTO_COHETE / 2) * s;
		const cy = Math.min(Math.max(vh / 2, NAV_SAFE_TOP + medio), vh - BORDE - medio);
		// Corrido a la derecha para dejar la columna del texto, sin destapar
		// el borde derecho ni empujar el cohete fuera de cuadro.
		const cx = Math.min(
			Math.max(vw * 0.66, vw - (W / 2) * s),
			vw - BORDE - 47 * s,
		);
		return { s, cx, cy };
	}
	const cover = Math.max(vw / W, vh / H);
	const contain = Math.min(vw / W, vh / H);
	return { s: lerp(cover, contain, open), cx: vw / 2, cy: vh / 2 };
}

/** La transformación CSS correspondiente, con origen en 0 0. */
export function fitTransform(f: Fit, W: number, H: number) {
	return `translate(${f.cx}px, ${f.cy}px) scale(${f.s}) translate(${-W / 2}px, ${-H / 2}px)`;
}
