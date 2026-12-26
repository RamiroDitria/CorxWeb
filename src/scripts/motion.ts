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

/**
 * La curva de la marca. Para cosas que arrancan y terminan solas: la intro,
 * los botones, los reveals. NO para movimientos atados al scroll: es
 * asimétrica, así que al subir se siente distinta que al bajar.
 */
export const BRAND_EASE = cubicBezier(0.32, 0.72, 0, 1);

/**
 * Curva simétrica para todo lo que maneja el scroll. Entra y sale igual, y
 * tiene derivada cero en los dos extremos, así que al encadenar tramos la
 * velocidad nunca cambia de golpe.
 */
export const smootherstep = (x: number) => {
	const t = clamp01(x);
	return t * t * t * (t * (t * 6 - 15) + 10);
};

/** Rampa suave entre dos bordes, con la misma curva simétrica. */
export const smoothBand = (x: number, a: number, b: number) =>
	b === a ? (x < a ? 0 : 1) : smootherstep((x - a) / (b - a));

/** Inercia del scroll: más alta en escritorio, más corta en el celular. */
export const TAU = { desktop: 0.16, mobile: 0.1 } as const;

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

export interface Tramo {
	/** `stop` = se lee un texto, `run` = el cohete avanza rápido. */
	kind: 'stop' | 'run';
	/** Largo en alturas de viewport. */
	len: number;
}

/**
 * Construye el mapeo scroll → frame del despegue.
 *
 * La versión anterior congelaba el video en cada parada: avanzaba, frenaba en
 * seco, volvía a arrancar. Eso es lo que se sentía trabado.
 *
 * Acá hay una sola curva continua para los dos tramos. En vez de velocidad
 * cero durante los textos, la velocidad baja a un mínimo (el cohete sigue en
 * cámara lenta) y vuelve a subir con rampas suaves, así que la aceleración
 * nunca da un salto. Se resuelven las dos incógnitas de
 *
 *     v(s) = lenta + rapida · w(s)
 *
 * con dos condiciones: cada parada avanza `framesPorParada`, y el total de
 * todo el recorrido es `frames`. Después se integra numéricamente, lo que
 * garantiza que el resultado sea monótono: el cohete nunca retrocede.
 */
export function buildAdvanceCurve(opts: {
	tramos: Tramo[];
	frames: number;
	framesPorParada: number;
	ramp?: number;
	samples?: number;
}) {
	const { tramos, frames, framesPorParada } = opts;
	const ramp = opts.ramp ?? 0.42;
	const N = opts.samples ?? 4096;

	const bordes: number[] = [0];
	for (const t of tramos) bordes.push(bordes[bordes.length - 1] + t.len);
	const total = bordes[bordes.length - 1];

	// w(s): 0 en las paradas, 1 en los tramos, con rampas simétricas en cada borde.
	const w = (s: number) => {
		let v = 0;
		for (let i = 0; i < tramos.length; i++) {
			if (tramos[i].kind !== 'run') continue;
			const a = bordes[i];
			const b = bordes[i + 1];
			const sube = smoothBand(s, a - ramp / 2, a + ramp / 2);
			const baja = 1 - smoothBand(s, b - ramp / 2, b + ramp / 2);
			v = Math.max(v, Math.min(sube, baja));
		}
		return v;
	};

	// Integrales de 1 y de w, sobre todo el recorrido y sobre una parada.
	const h = total / N;
	const wv = new Float64Array(N + 1);
	for (let i = 0; i <= N; i++) wv[i] = w(i * h);

	let W = 0;
	for (let i = 0; i < N; i++) W += ((wv[i] + wv[i + 1]) / 2) * h;

	// Una parada representativa: la del medio, que tiene rampa de los dos lados.
	const idxStop = tramos.findIndex((t, i) => t.kind === 'stop' && i > 0);
	const sa = bordes[idxStop];
	const sb = bordes[idxStop + 1];
	let Wstop = 0;
	for (let i = 0; i < N; i++) {
		const s0 = i * h;
		if (s0 < sa || s0 >= sb) continue;
		Wstop += ((wv[i] + wv[i + 1]) / 2) * h;
	}
	const Lstop = sb - sa;

	// lenta·Lstop + rapida·Wstop = framesPorParada
	// lenta·total + rapida·W     = frames
	const det = Lstop * W - Wstop * total;
	let rapida = (framesPorParada * total - frames * Lstop) / (Wstop * total - Lstop * W || 1);
	let lenta = (framesPorParada - rapida * Wstop) / Lstop;
	if (!Number.isFinite(rapida) || !Number.isFinite(lenta) || lenta < 0 || rapida < 0 || det === 0) {
		lenta = 0;
		rapida = frames / (W || 1);
	}

	// Integral acumulada → tabla monótona.
	const lut = new Float64Array(N + 1);
	let acc = 0;
	for (let i = 0; i < N; i++) {
		const v0 = lenta + rapida * wv[i];
		const v1 = lenta + rapida * wv[i + 1];
		acc += ((v0 + v1) / 2) * h;
		lut[i + 1] = acc;
	}
	const k = acc > 0 ? frames / acc : 0;
	for (let i = 0; i <= N; i++) lut[i] *= k;

	return {
		total,
		/** Velocidad en frames por pantalla, para diagnóstico. */
		lenta: lenta * k,
		rapida: (lenta + rapida) * k,
		/** scroll (en alturas de viewport) → posición de frame, continua. */
		frameAt(s: number) {
			const x = Math.min(Math.max(s, 0), total) / h;
			const i = Math.min(N - 1, Math.floor(x));
			return lerp(lut[i], lut[i + 1], x - i);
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
