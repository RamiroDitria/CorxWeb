/* ---------------------------------------------------------------------------
   Ritmo: que ande fluido en cualquier pantalla (60, 120, 144 Hz o más).

   El movimiento va por tiempo y no por cuadros, así que dura lo mismo en todas.
   Lo que se adapta es el detalle: si la placa no llega a la velocidad de la
   pantalla, baja la resolución de lo que se dibuja en vivo, sólo lo necesario.

   La clave es comprobar que sirva. Un celular en ahorro de batería o Safari
   limitan los cuadros a propósito, y ahí bajar la calidad no mejora nada: si
   después de bajar no anda más rápido, vuelve a como estaba.
   --------------------------------------------------------------------------- */

const ESCALONES = [1, 0.8, 0.62, 0.48];
const VENTANA = 24;               // cuadros que se miran juntos

export function createRitmo() {
	const ULTIMO = ESCALONES.length - 1;
	let nivel = 0, antes = 0, logrado = 0, esperar = 0;
	let mejor = Infinity;         // el intervalo más corto visto: el de la pantalla
	let fase: 'libre' | 'fondo' | 'subiendo' = 'libre';
	const v: number[] = [];

	return {
		get calidad() { return ESCALONES[nivel]; },
		/** Hz aproximados de la pantalla, para diagnóstico. */
		get hz() { return Number.isFinite(mejor) ? Math.round(1 / mejor) : 0; },
		/** Mide la pantalla al arrancar, antes de dibujar nada pesado. */
		medirPantalla() {
			const d: number[] = [];
			let l = 0;
			const paso = (t: number) => {
				if (l) d.push((t - l) / 1000);
				l = t;
				if (d.length < 24) { requestAnimationFrame(paso); return; }
				const m = d.sort((a, b) => a - b)[6];
				if (m > 1 / 400) mejor = Math.min(mejor, m);
			};
			requestAnimationFrame(paso);
		},
		/** Para las pruebas: fija el intervalo de la pantalla. */
		fijar(seg: number) { mejor = seg; },
		/** Se llama una vez por cuadro dibujado, con el tiempo real en segundos. */
		cuadro(dt: number) {
			if (dt <= 0 || dt > 0.25) { v.length = 0; return; }      // pestaña que vuelve
			v.push(dt);
			if (v.length < VENTANA) return;
			const m = v.sort((a, b) => a - b)[VENTANA >> 1];
			v.length = 0;
			mejor = Math.min(mejor, m);
			if (fase === 'fondo') {
				// Con lo mínimo, ¿anda más rápido? Si no, el límite es otro.
				if (m > antes * 0.88) { nivel = 0; fase = 'libre'; esperar = 40; return; }
				logrado = m; fase = 'subiendo'; nivel--;
				return;
			}
			if (fase === 'subiendo') {
				// Sube de a uno y se queda en el más alto que sostiene esa velocidad.
				if (m > logrado * 1.15) { nivel++; fase = 'libre'; esperar = 20; return; }
				if (nivel === 0) { fase = 'libre'; esperar = 20; } else nivel--;
				return;
			}
			if (esperar > 0) { esperar--; return; }
			const lento = m > mejor * 1.35 || m > 1 / 50;
			if (lento && nivel < ULTIMO) { antes = m; nivel = ULTIMO; fase = 'fondo'; }
		},
	};
}
