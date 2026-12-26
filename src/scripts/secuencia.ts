/* ---------------------------------------------------------------------------
   Secuencia de cuadros sobre <canvas>.

   En iOS un <video> puede no disparar nunca `loadeddata` (modo de bajo consumo
   o de datos reducidos) y quedarse sin pintar. Acá no hay decoder de video:
   son imágenes sueltas, que siempre cargan.

   Carga en tres pasadas (1 de cada 8, después 1 de cada 4, después el resto),
   y mientras falte el cuadro exacto dibuja el más cercano que ya esté. El
   canvas nunca queda vacío.
   --------------------------------------------------------------------------- */

export interface SecuenciaOpts {
	base: string;      // '/rocket/seq'
	count: number;     // 210
	w: number;
	h: number;
	onPrimero?: () => void;
}

export function createSecuencia(canvas: HTMLCanvasElement, o: SecuenciaOpts) {
	const ctx = canvas.getContext('2d', { alpha: false })!;
	const imgs: (HTMLImageElement | null)[] = new Array(o.count).fill(null);
	const listo: boolean[] = new Array(o.count).fill(false);
	let cargados = 0;
	let dibujado = -1;
	let hayCuadro = false;
	let dpr = 1;

	function medir() {
		dpr = Math.min(window.devicePixelRatio || 1, 2);
		const bw = Math.round(o.w * dpr);
		const bh = Math.round(o.h * dpr);
		if (canvas.width !== bw || canvas.height !== bh) {
			canvas.width = bw;
			canvas.height = bh;
			dibujado = -1;            // el backing se limpió: hay que repintar
		}
		canvas.style.width = `${o.w}px`;
		canvas.style.height = `${o.h}px`;
	}

	/** El cuadro cargado más cercano a `i`. */
	function cercano(i: number) {
		if (listo[i]) return i;
		for (let d = 1; d < o.count; d++) {
			if (i - d >= 0 && listo[i - d]) return i - d;
			if (i + d < o.count && listo[i + d]) return i + d;
		}
		return -1;
	}

	function dibujar(i: number, force = false) {
		const k = cercano(Math.min(Math.max(i, 0), o.count - 1));
		if (k < 0) return false;                       // todavía no hay ninguno
		if (k === dibujado && !force) return true;     // sólo se pinta si cambió
		const img = imgs[k]!;
		ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
		dibujado = k;
		if (!hayCuadro) { hayCuadro = true; o.onPrimero?.(); }
		return true;
	}

	function cargar(i: number): Promise<void> {
		if (imgs[i]) return Promise.resolve();
		return new Promise((res) => {
			const img = new Image();
			img.decoding = 'async';
			img.onload = () => {
				imgs[i] = img; listo[i] = true; cargados++;
				// Si todavía no se pintó nada, este sirve: el canvas no queda negro.
				if (!hayCuadro) dibujar(i, true);
				res();
			};
			img.onerror = () => res();
			img.src = `${o.base}/f${String(i).padStart(3, '0')}.webp`;
		});
	}

	async function enTandas(onProgreso?: (p: number) => void) {
		const pasadas = [8, 4, 1];
		const vistos = new Set<number>();
		const planes: number[][] = [];
		for (const paso of pasadas) {
			const lista: number[] = [];
			for (let i = 0; i < o.count; i += paso) if (!vistos.has(i)) { vistos.add(i); lista.push(i); }
			if (paso === 1) for (let i = 0; i < o.count; i++) if (!vistos.has(i)) { vistos.add(i); lista.push(i); }
			planes.push(lista);
		}
		for (const lista of planes) {
			// de a 8 en paralelo: no satura la conexión del teléfono
			for (let i = 0; i < lista.length; i += 8) {
				await Promise.all(lista.slice(i, i + 8).map(cargar));
				onProgreso?.(cargados / o.count);
			}
		}
		onProgreso?.(1);
	}

	medir();
	return {
		get hayCuadro() { return hayCuadro; },
		get cargados() { return cargados; },
		total: o.count,
		medir,
		dibujar,
		enTandas,
	};
}
