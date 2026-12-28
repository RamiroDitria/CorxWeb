import { lerp } from './motion';

/** Aire arriba para la marca, en celular. */
export const TOPE = 88;
/** Margen inferior. */
export const BORDE = 10;

/** Pantallas que usan la secuencia vertical 9:16: las táctiles y las ventanas
 *  angostas más altas que anchas. */
export const MQ_TACTIL = '(hover: none) and (pointer: coarse)';
export const MQ_ANGOSTA = '(max-width: 860px) and (max-aspect-ratio: 1/1)';
export const esVertical = () => matchMedia(MQ_TACTIL).matches || matchMedia(MQ_ANGOSTA).matches;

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
		// El cohete vertical mide unos 600 px dentro del recuadro de 720. Va
		// centrado, con lugar abajo para el título. Si cubrir el ancho no lo
		// agranda demasiado, cubre; si no, los costados se funden a negro.
		const ALTO_COHETE = 600;
		const texto = Math.min(Math.max(vh * 0.24, 150), 230);
		const comodo = (vh - TOPE - texto) / ALTO_COHETE;
		const cubrir = Math.min(vw / W, (vh - TOPE - BORDE) / ALTO_COHETE);
		const s = vw / W <= comodo * 1.3 ? Math.max(comodo, cubrir) : comodo;
		return { s, cx: vw / 2, cy: TOPE + (ALTO_COHETE / 2) * s };
	}
	const cover = Math.max(vw / W, vh / H);
	const contain = Math.min(vw / W, vh / H);
	return { s: lerp(cover, contain, open), cx: vw / 2, cy: vh / 2 };
}

/** La transformación CSS correspondiente, con origen en 0 0. */
export function fitTransform(f: Fit, W: number, H: number) {
	return `translate(${f.cx}px, ${f.cy}px) scale(${f.s}) translate(${-W / 2}px, ${-H / 2}px)`;
}
