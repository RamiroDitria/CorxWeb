/* ---------------------------------------------------------------------------
   Capa del vuelo.

   No maneja scroll ni rAF: recibe el progreso global de la única pista y
   dibuja. El contenedor es quien tiene el sticky, así que esta capa nunca se
   desplaza, sólo cambia de opacidad.
   --------------------------------------------------------------------------- */

import { buildAdvanceCurve, smoothBand } from './motion';
import { mediaFit, fitTransform } from './framing';
import { createSecuencia } from './secuencia';

export interface EngineCfg {
	t: { intro: number; parada: number; conn: number; crossfade: number; framesPorParada: number };
	launch: { fps: number; frames: number; srcFps: number };
	conn: { frames: number; fromSrc: number; toSrc: number }[];
	seq: { base: string; count: number; w: number; h: number };
}

export function createEngine(root: HTMLElement, cfg: EngineCfg) {
	const T = cfg.t;
	const FPS = cfg.launch.fps;          // fps del archivo (48)
	const SRC_LAST = cfg.launch.frames - 1;

	const frame = root.querySelector('[data-frame]') as HTMLElement;
	const intro = root.querySelector('[data-intro]') as HTMLElement;
	const stills = [...root.querySelectorAll<HTMLImageElement>('[data-still]')];
	const conns = [...root.querySelectorAll<HTMLVideoElement>('[data-conn]')];
	const copies = [...root.querySelectorAll<HTMLElement>('[data-copy]')];
	const scrimSide = root.querySelector('[data-scrim-side]') as HTMLElement;
	const scrimBelow = root.querySelector('[data-scrim-below]') as HTMLElement;
	const loadFill = root.querySelector('[data-loading-fill]') as HTMLElement;
	const loadPct = root.querySelector('[data-loading-pct]') as HTMLElement;
	const stage = root;

	const SCENE_W = 1280, SCENE_H = 720;
	const MOB = { w: 404, h: 720 };

	const coarse = matchMedia('(hover: none) and (pointer: coarse)');
	const smallMQ = matchMedia('(max-width: 860px)');
	const isMobile = () => coarse.matches || smallMQ.matches;
	let mobile = isMobile();

	/* En táctil no se usa <video>: en iOS puede no disparar nunca `loadeddata`
	   y quedarse sin pintar. Se dibuja una secuencia de imágenes en un canvas,
	   que además evita bajar los .mp4. En escritorio el video sigue, con la
	   secuencia como red de seguridad si no arranca. */
	const tactil = coarse.matches || smallMQ.matches;
	let usaCanvas = tactil;
	// El despiece tiene que encuadrar igual que el vuelo, también cuando en
	// escritorio entra el respaldo: si no, la costura saltaría.
	const marcarModo = () => { document.documentElement.dataset.corxCanvas = usaCanvas ? '1' : '0'; };
	marcarModo();
	const lienzo = root.querySelector('[data-canvas]') as HTMLCanvasElement;
	const seq = createSecuencia(lienzo, { ...cfg.seq, onPrimero: () => { pedirDibujo(); } });
	let pedirDibujo: () => void = () => {};
	function setPedirDibujo(fn: () => void) { pedirDibujo = fn; }

	/* Una sola curva de avance: durante los textos el cohete no se congela,
	   sigue en cámara lenta. */
	const TRAMOS = [
		{ kind: 'stop' as const, len: T.parada },
		{ kind: 'run' as const, len: T.conn },
		{ kind: 'stop' as const, len: T.parada },
		{ kind: 'run' as const, len: T.conn },
		{ kind: 'stop' as const, len: T.parada },
	];
	const curve = buildAdvanceCurve({
		tramos: TRAMOS,
		frames: SRC_LAST,
		framesPorParada: T.framesPorParada,
	});

	/** Alturas de viewport que consume el vuelo, sin contar el fundido. */
	const TOTAL = T.intro + curve.total;

	const stops: [number, number][] = [];
	{
		let acc = T.intro;
		for (const t of TRAMOS) {
			if (t.kind === 'stop') stops.push([acc, acc + t.len]);
			acc += t.len;
		}
	}

	/* ---- fuentes --------------------------------------------------------- */
	function applySources() {
		mobile = isMobile();
		for (const img of stills) {
			const src = mobile ? img.dataset.srcMobile! : img.dataset.srcDesktop!;
			if (img.getAttribute('src') !== src) img.setAttribute('src', src);
		}
	}

	/* ---- carga de los tramos como blob ------------------------------------ */
	const videos = conns.map((v) => ({ el: v, ready: false, pintado: false, seeking: false, want: null as number | null }));

	function setProgress(p: number) {
		const pct = Math.round(p * 100);
		if (loadFill) loadFill.style.width = `${pct}%`;
		if (loadPct) loadPct.textContent = `${pct}%`;
	}

	async function loadVideos(onReady: () => void) {
		stage.dataset.loadingOn = '1';
		setProgress(0);

		if (usaCanvas) {
			// Táctil: ni se tocan los .mp4.
			await seq.enTandas((p) => setProgress(p));
			setTimeout(() => { stage.dataset.loadingOn = '0'; }, 240);
			onReady();
			return;
		}

		const sizes = new Array(videos.length).fill(0);
		const got = new Array(videos.length).fill(0);
		await Promise.all(videos.map(async (slot, i) => {
			const url = conns[i].dataset.srcDesktop!;
			try {
				const res = await fetch(url);
				const len = Number(res.headers.get('content-length')) || 0;
				sizes[i] = len;
				let blob: Blob;
				if (res.body && len) {
					const reader = res.body.getReader();
					const chunks: Uint8Array[] = [];
					for (;;) {
						const { done, value } = await reader.read();
						if (done) break;
						chunks.push(value); got[i] += value.length;
						const tot = sizes.reduce((a, b) => a + b, 0) || 1;
						setProgress(Math.min(0.99, got.reduce((a, b) => a + b, 0) / tot));
					}
					blob = new Blob(chunks, { type: 'video/mp4' });
				} else blob = await res.blob();
				slot.el.src = URL.createObjectURL(blob);
			} catch { slot.el.src = url; }

			// Sin esperar `loadeddata`: se fuerza load() y un play()/pause() que
			// puede ser rechazado sin romper nada.
			try { slot.el.load(); } catch {}
			slot.el.play().then(() => slot.el.pause()).catch(() => {});
			if (slot.el.readyState >= 2) slot.ready = true;
			else slot.el.addEventListener('loadeddata', () => { slot.ready = true; }, { once: true });
		}));

		// Red de seguridad: si a los 4 s no hay un cuadro real, se pasa a canvas.
		setTimeout(() => {
			const pintado = videos.some((v) => v.pintado);
			if (!pintado) {
				usaCanvas = true;
				marcarModo();
				for (const v of videos) { try { v.el.removeAttribute('src'); v.el.load(); } catch {} }
				lienzo.hidden = false;
				layout();
				seq.enTandas((p) => setProgress(p)).then(onReady);
			}
		}, 4000);

		setProgress(1);
		setTimeout(() => { stage.dataset.loadingOn = '0'; }, 240);
		onReady();
	}

	for (const slot of videos) {
		const marcar = () => { slot.pintado = true; slot.ready = true; };
		// rVFC avisa cuando hay un cuadro realmente presentado.
		const rvfc = (slot.el as any).requestVideoFrameCallback?.bind(slot.el);
		if (rvfc) rvfc(marcar);
		slot.el.addEventListener('loadeddata', marcar, { once: true });
		slot.el.addEventListener('seeked', marcar, { once: true });
		slot.el.addEventListener('seeking', () => { slot.seeking = true; });
		slot.el.addEventListener('seeked', () => {
			slot.seeking = false;
			if (slot.want != null) { const t = slot.want; slot.want = null; seek(slot, t); }
		});
	}
	function seek(slot: typeof videos[number], t: number) {
		if (!slot.ready) return;
		if (slot.seeking) { slot.want = t; return; }
		if (Math.abs(slot.el.currentTime - t) < 1 / (FPS * 4)) return;
		slot.el.currentTime = t;
	}

	/* ---- encuadre --------------------------------------------------------- */
	let openFit = 0;
	/** Con canvas el material es el recuadro 9:16, así que se encuadra igual
	    que en celular aunque estemos en escritorio. */
	const comoCelular = () => mobile || usaCanvas;
	function layout() {
		const vw = innerWidth, vh = stage.clientHeight || innerHeight;
		const W = comoCelular() ? MOB.w : SCENE_W;
		const H = comoCelular() ? MOB.h : SCENE_H;
		frame.style.width = `${W}px`;
		frame.style.height = `${H}px`;
		frame.style.transform = fitTransform(mediaFit(vw, vh, comoCelular(), W, H, openFit), W, H);
		if (usaCanvas) seq.medir();
	}

	/* ---- dibujo ----------------------------------------------------------- */
	function render(p: number, force = false) {
		// --- intro
		const introOp = 1 - smoothBand(p, T.intro - T.crossfade, T.intro + T.crossfade);
		intro.style.opacity = String(introOp);
		intro.style.visibility = introOp <= 0.001 ? 'hidden' : 'visible';

		// --- posición en el master, continua
		const f = curve.frameAt(Math.max(0, p - T.intro));

		// Ya sobre negro, se abre el encuadre para que entre el cohete entero.
		const want = smoothBand(f, 150, 186);
		if (Math.abs(want - openFit) > 0.0015 || force) { openFit = want; layout(); }

		// --- material: canvas o video
		let pintado = false;
		if (usaCanvas) {
			seq.dibujar(Math.round(f));
			pintado = seq.hayCuadro;
		} else {
			for (let i = 0; i < videos.length; i++) {
				const c = cfg.conn[i];
				// Se mapea contra la cantidad real de cuadros del archivo, no contra
				// 48/24: minterpolate no devuelve exactamente el doble.
				const local = ((f - c.fromSrc) * (c.frames - 1)) / (c.toSrc - c.fromSrc);
				const q = Math.min(Math.max(Math.round(local), 0), c.frames - 1);
				seek(videos[i], (q + 0.5) / FPS);
			}
			pintado = videos.some((v) => v.pintado);
		}

		const JOIN = cfg.conn[1].fromSrc;
		const toB = smoothBand(f, JOIN - 2, JOIN + 2);
		const endStill = smoothBand(f, SRC_LAST - 2.5, SRC_LAST - 0.4);
		const vis = introOp >= 0.999 ? 0 : 1;

		// El still de la rampa se queda hasta que haya un cuadro real dibujado:
		// si el material no arrancó, nunca se ve negro.
		if (!pintado) {
			stills[0].style.opacity = String(vis);
			stills[1].style.opacity = '0';
			conns[0].style.opacity = '0';
			conns[1].style.opacity = '0';
			lienzo.style.opacity = '0';
		} else if (usaCanvas) {
			lienzo.style.opacity = String(vis * (1 - endStill));
			stills[0].style.opacity = '0';
			stills[1].style.opacity = String(vis * endStill);
			conns[0].style.opacity = '0';
			conns[1].style.opacity = '0';
		} else {
			lienzo.style.opacity = '0';
			stills[0].style.opacity = String(vis * (1 - smoothBand(f, 0, 1.5)));
			conns[0].style.opacity = String(vis * (1 - toB));
			conns[1].style.opacity = String(vis * toB * (1 - endStill));
			stills[1].style.opacity = String(vis * endStill);
		}

		// --- textos: se leen durante las paradas
		let sideOp = 0, belowOp = 0;
		for (let i = 0; i < copies.length; i++) {
			const [a, b] = stops[i];
			const o = smoothBand(p, a - 0.1, a + 0.3) * (1 - smoothBand(p, b - 0.3, b + 0.1));
			copies[i].style.opacity = String(o);
			copies[i].style.visibility = o <= 0.001 ? 'hidden' : 'visible';
			const below = !mobile && copies[i].dataset.pos === 'below';
			if (below) belowOp = Math.max(belowOp, o); else sideOp = Math.max(sideOp, o);
		}
		scrimSide.style.opacity = String(sideOp);
		scrimBelow.style.opacity = String(belowOp);

		root.dataset.f = f.toFixed(2);
	}

	return { total: TOTAL, stops, curve, layout, render, applySources, loadVideos, isMobile,
	         setPedirDibujo, get usaCanvas() { return usaCanvas; } };
}
