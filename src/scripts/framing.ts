import { lerp } from './motion';

/** Alto que ocupa el menú flotante en celular, más un margen. */
export const NAV_SAFE = 34;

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
		const cx = vw * 0.62;
		const cy = vh / 2 + NAV_SAFE;
		const s = Math.max(cx / (W / 2), (vw - cx) / (W / 2)) * 1.02;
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
