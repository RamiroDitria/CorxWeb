/* ---------------------------------------------------------------------------
   Utilidades de movimiento compartidas por el engine y el despiece.
   Una sola implementación para que los dos se sientan igual.
   --------------------------------------------------------------------------- */

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Resuelve una curva cubic-bezier de CSS.
 * La dirección de arte pide cubic-bezier(0.32, 0.72, 0, 1).
 */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
	const cx = 3 * x1;
	const bx = 3 * (x2 - x1) - cx;
	const ax = 1 - cx - bx;
	const cy = 3 * y1;
	const by = 3 * (y2 - y1) - cy;
	const ay = 1 - cy - by;

	const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
	const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;
	const slopeX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;

	return (x: number) => {
		if (x <= 0) return 0;
		if (x >= 1) return 1;
		// Newton-Raphson, y bisección como red de seguridad.
		let t = x;
		for (let i = 0; i < 6; i++) {
			const dx = sampleX(t) - x;
			if (Math.abs(dx) < 1e-5) return sampleY(t);
			const d = slopeX(t);
			if (Math.abs(d) < 1e-6) break;
			t -= dx / d;
		}
		let lo = 0;
		let hi = 1;
		t = x;
		for (let i = 0; i < 20; i++) {
			const v = sampleX(t);
			if (Math.abs(v - x) < 1e-5) break;
			if (v > x) hi = t;
			else lo = t;
			t = (lo + hi) / 2;
		}
		return sampleY(t);
	};
}

/** La curva de la marca. */
export const BRAND_EASE = cubicBezier(0.32, 0.72, 0, 1);

/**
 * Seguidor amortiguado, independiente de los FPS.
 *
 * El scroll llega en saltos (una muesca de rueda son ~100 px de golpe). Si se
 * dibuja ese valor en crudo, la animación hereda cada escalón. Esto lo persigue
 * con un decaimiento exponencial, así que el movimiento siempre es continuo
 * aunque la entrada no lo sea.
 *
 * `tau` es el tiempo característico en segundos: más alto, más suave y más
 * "pesado"; más bajo, más pegado al dedo.
 */
export function createFollower(tau = 0.09, epsilon = 1e-4) {
	let value = NaN;
	let settled = true;

	return {
		get value() {
			return value;
		},
		get settled() {
			return settled;
		},
		/** Salta al valor sin animar (primer dibujo, resize, cambio de fuente). */
		reset(target: number) {
			value = target;
			settled = true;
			return value;
		},
		/** Avanza hacia `target` con el tiempo real transcurrido. */
		step(target: number, dt: number) {
			if (!Number.isFinite(value)) return this.reset(target);
			// Un dt gigante (pestaña en segundo plano) no debe pegar un salto raro.
			const d = Math.min(Math.max(dt, 0), 0.05);
			const a = 1 - Math.exp(-d / tau);
			value += (target - value) * a;
			const diff = Math.abs(target - value);
			settled = diff < epsilon;
			if (settled) value = target;
			return value;
		},
	};
}

/** Reloj de rAF que entrega delta en segundos. */
export function createClock() {
	let last = 0;
	return (now: number) => {
		if (!last) {
			last = now;
			return 1 / 60;
		}
		const dt = (now - last) / 1000;
		last = now;
		return dt;
	};
}
