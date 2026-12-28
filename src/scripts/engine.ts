/* ---------------------------------------------------------------------------
   Capa del vuelo.

   No maneja scroll ni rAF: recibe el progreso global de la única pista y
   dibuja. El contenedor es quien tiene el sticky, así que esta capa nunca se
   desplaza, sólo cambia de opacidad.
   --------------------------------------------------------------------------- */

import { buildAdvanceCurve, smoothBand, lerp } from './motion';
import { mediaFit, fitTransform, esVertical } from './framing';
import { createSecuencia } from './secuencia';
import { createGiro, type Pose } from './giro';

export interface EngineCfg {
	t: { intro: number; parada: number; conns: number[]; crossfade: number; framesPorParada: number };
	launch: { fps: number; frames: number; srcFps: number };
	conn: { frames: number; fromSrc: number; toSrc: number }[];
	seq: { base: string; count: number; w: number; h: number };
	/** Por parada, los extremos del cohete que hay que dejar a la vista al
	 *  correr la capa. Vacío en las paradas que no se corren. */
	cajas: ({ x0: number; x1: number } | null)[];
	corte: { a: number; b: number; desde: number; negro: number; hasta: number; fin: number };
	giro: {
		piel: string; velocidad: number; frena: number; derecho: number; sale: number; fuera: number;
		desde: number; paso: number; ancho: number[][]; vertical: number[][];
	};
}

export function createEngine(root: HTMLElement, cfg: EngineCfg) {
	const T = cfg.t;
	const FPS = cfg.launch.fps;          // fps del archivo (48)
	const SRC_LAST = cfg.launch.frames - 1;

	const frame = root.querySelector('[data-frame]') as HTMLElement;
	const velo = root.querySelector('[data-velo]') as HTMLElement;
	const borde = root.querySelector('[data-borde]') as HTMLElement;
	const heroe = root.querySelector('[data-heroe]') as HTMLImageElement;
	const heroCopy = root.querySelector('[data-hero-copy]') as HTMLElement;
	const stills = [...root.querySelectorAll<HTMLImageElement>('[data-still]')];
	const conns = [...root.querySelectorAll<HTMLVideoElement>('[data-conn]')];
	const copies = [...root.querySelectorAll<HTMLElement>('[data-copy]')];
	const sombra = root.querySelector('[data-sombra]') as HTMLElement;
	const loadFill = root.querySelector('[data-loading-fill]') as HTMLElement;
	const loadPct = root.querySelector('[data-loading-pct]') as HTMLElement;
	const stage = root;

	const SCENE_W = 1280, SCENE_H = 720;
	const MOB = { w: 404, h: 720 };

	const isMobile = esVertical;
	let mobile = isMobile();

	/* En táctil no se usa <video>: en iOS puede no disparar nunca `loadeddata`
	   y quedarse sin pintar. Se dibuja una secuencia de imágenes en un canvas,
	   que además evita bajar los .mp4. En escritorio el video sigue, con la
	   secuencia como red de seguridad si no arranca. */
	let usaCanvas = mobile;
	// El respaldo de los 4 s es definitivo; el cambio por tamaño de ventana, no.
	let videoRoto = false;
	let secPedida = false, videosPedidos = false;
	// El despiece tiene que encuadrar igual que el vuelo, también cuando en
	// escritorio entra el respaldo: si no, la costura saltaría.
	const marcarModo = () => { document.documentElement.dataset.corxCanvas = usaCanvas ? '1' : '0'; };
	marcarModo();
	const lienzo = root.querySelector('[data-canvas]') as HTMLCanvasElement;
	const seq = createSecuencia(lienzo, { ...cfg.seq, onPrimero: () => { pedirDibujo(); } });
	let pedirDibujo: () => void = () => {};
	function setPedirDibujo(fn: () => void) { pedirDibujo = fn; }

	/* Una sola curva de avance: durante los textos el cohete no se congela,
	   sigue en cámara lenta. Una parada por texto y una corrida entre dos
	   paradas, con el largo que le toca a cada una. */
	const TRAMOS: { kind: 'stop' | 'run'; len: number }[] = [{ kind: 'stop', len: T.parada }];
	for (const len of T.conns) {
		TRAMOS.push({ kind: 'run', len });
		TRAMOS.push({ kind: 'stop', len: T.parada });
	}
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
		// La ventana pudo pasar de ancha a angosta (o al revés) sin recargar.
		const quiere = mobile || videoRoto;
		if (quiere !== usaCanvas) {
			usaCanvas = quiere;
			marcarModo();
			if (quiere ? !secPedida : !videosPedidos) loadVideos(pedirDibujo);
		}
		for (const img of [...stills, heroe]) {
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
			secPedida = true;
			await seq.enTandas((p) => setProgress(p));
			setTimeout(() => { stage.dataset.loadingOn = '0'; }, 240);
			onReady();
			return;
		}

		videosPedidos = true;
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
			if (!pintado && !usaCanvas) {
				videoRoto = true;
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
	/* El encuadre se guarda aparte del corrimiento de la parada inclinada: el
	   corrimiento cambia en cada cuadro y el encuadre sólo al abrirse o al
	   cambiar de tamaño la ventana. */
	let fit = mediaFit(innerWidth, innerHeight, comoCelular(), SCENE_W, SCENE_H, 0);
	let baseTransform = '';
	let corrido = 0;
	/** 0 a 1: cuánto se acuesta el cohete en celular durante su parada. */
	let ladeo = 0;

	function aplicarTransform() {
		if (ladeo) {
			// Los cuadros verticales tienen el cohete derecho y el fondo ya es
			// negro puro: se gira el recuadro entero y no se nota el borde.
			const s = fit.s * lerp(1, 0.86, ladeo);
			const cy = lerp(fit.cy, (stage.clientHeight || innerHeight) * 0.38, ladeo);
			frame.style.transform = `translate(${fit.cx}px, ${cy}px) rotate(${45 * ladeo}deg) scale(${s}) translate(${-MOB.w / 2}px, ${-MOB.h / 2}px)`;
			return;
		}
		frame.style.transform = corrido ? `translate(${corrido}px, 0) ${baseTransform}` : baseTransform;
	}

	function layout() {
		const vw = innerWidth, vh = stage.clientHeight || innerHeight;
		const W = comoCelular() ? MOB.w : SCENE_W;
		const H = comoCelular() ? MOB.h : SCENE_H;
		frame.style.width = `${W}px`;
		frame.style.height = `${H}px`;
		fit = mediaFit(vw, vh, comoCelular(), W, H, openFit);
		baseTransform = fitTransform(fit, W, H);
		aplicarTransform();
		frame.dataset.vertical = comoCelular() ? '1' : '0';
		borde.dataset.costados = W * fit.s < vw - 1 ? '1' : '0';
		if (usaCanvas) seq.medir();
	}

	/** Cuánto hay que correr la capa para dejar el cohete a la izquierda.
	 *
	 *  Dos condiciones: la punta no pasa del 56 % del ancho, y la cola no se
	 *  acerca al borde izquierdo más del 4 %. Si las dos no entran, manda la
	 *  segunda y el cohete queda un poco más al centro. */
	function corrimiento(caja: { x0: number; x1: number }) {
		const vw = innerWidth;
		const medio = (comoCelular() ? MOB.w : SCENE_W) / 2;
		const der = vw / 2 + (caja.x1 - medio) * fit.s;
		const izq = vw / 2 + (caja.x0 - medio) * fit.s;
		return Math.min(0, Math.max(0.56 * vw - der, 0.04 * vw - izq));
	}

	/* ---- el cohete que gira ------------------------------------------------ */
	const G = cfg.giro;
	const lienzoGiro = root.querySelector('[data-giro]') as HTMLCanvasElement;
	const pista = root.querySelector('[data-girar]') as HTMLElement | null;
	let giro: ReturnType<typeof createGiro> | undefined;   // undefined: sin pedir
	let ang = 0;                 // giro acumulado, en radianes
	let vel = G.velocidad;       // el arrastre la cambia y después vuelve sola
	let suelto = 0;              // 1: gira libre · 0: clavado como en el video
	let cuadroGiro = 0;          // cuadro del video en el que está parado
	let girando = false, agarrado = false;
	const RAD = Math.PI / 180, VUELTA = Math.PI * 2;

	function poseEn(f: number): Pose {
		const t = comoCelular() ? G.vertical : G.ancho;
		const x = Math.min(Math.max((f - G.desde) / G.paso, 0), t.length - 1.001);
		const i = Math.floor(x), u = x - i;
		const v = t[i].map((n, k) => lerp(n, t[i + 1][k], u));
		return { cola: [v[0], v[1]], punta: [v[2], v[3]] };
	}

	function dibujarGiro() {
		// Al soltarse del giro libre, va a la vuelta entera más cercana.
		const entero = Math.round(ang / VUELTA) * VUELTA;
		const g = lerp(entero, ang, suelto);
		// Las aletas están a 120°, pero en el video las dos de abajo se ven más
		// abiertas: se acomodan mientras vuelve a su lugar.
		const v = 1 - suelto;
		const aletas: [number, number, number] = [90 * RAD, lerp(-30, -47, v) * RAD, lerp(-150, -117, v) * RAD];
		const cuadro = comoCelular() ? MOB : { w: SCENE_W, h: SCENE_H };
		const escala = Math.min(fit.s * Math.min(devicePixelRatio || 1, 2), 2.25);
		giro!.dibujar(poseEn(cuadroGiro), g, aletas, cuadro, escala);
	}

	let antes = 0;
	function tick(t: number) {
		if (!girando) return;
		const dt = Math.min(0.05, (t - antes) / 1000 || 0);
		antes = t;
		if (suelto > 0.999 && !agarrado) {
			vel += (G.velocidad - vel) * (1 - Math.exp(-1.6 * dt));
			ang += vel * dt;
		}
		dibujarGiro();
		requestAnimationFrame(tick);
	}

	/** Se llama en cada cuadro de scroll con la posición sin recortar. */
	function actualizarGiro(crudo: number) {
		// Se prepara un rato antes, para que no se note la carga.
		if (giro === undefined && crudo > 60) giro = createGiro(lienzoGiro, G.piel);
		const K = cfg.corte;
		const op = giro?.listo && crudo >= (K.negro + K.hasta) / 2 ? 1 - smoothBand(crudo, G.sale, G.fuera) : 0;
		lienzoGiro.style.opacity = String(op);
		lienzoGiro.style.visibility = op > 0.001 ? 'visible' : 'hidden';
		suelto = 1 - smoothBand(crudo, G.frena, G.derecho);
		cuadroGiro = Math.max(crudo, K.b);
		lienzoGiro.dataset.agarrable = op > 0.99 && suelto > 0.999 && crudo > K.fin ? '1' : '0';
		if (pista) pista.hidden = !giro?.listo;
		if (op > 0.001 && !girando) { girando = true; antes = performance.now(); dibujarGiro(); requestAnimationFrame(tick); }
		else if (op <= 0.001) girando = false;
	}

	// Arrastre: el cohete está inclinado 45°, así que cuenta el movimiento
	// cruzado a su eje. Con el dedo, el gesto vertical sigue siendo scroll.
	let px = 0, py = 0, pt = 0;
	lienzoGiro.addEventListener('pointerdown', (e) => {
		if (lienzoGiro.dataset.agarrable !== '1') return;
		agarrado = true; px = e.clientX; py = e.clientY; pt = e.timeStamp; vel = 0;
		lienzoGiro.setPointerCapture(e.pointerId);
		lienzoGiro.dataset.agarrado = '1';
	});
	lienzoGiro.addEventListener('pointermove', (e) => {
		if (!agarrado) return;
		const d = -((e.clientX - px) + (e.clientY - py)) * 0.012;
		const dt = Math.max(1, e.timeStamp - pt) / 1000;
		if (suelto > 0.999) ang += d;
		vel = lerp(vel, Math.max(-9, Math.min(9, d / dt)), 0.4);
		px = e.clientX; py = e.clientY; pt = e.timeStamp;
	});
	const soltar = () => { agarrado = false; lienzoGiro.dataset.agarrado = '0'; };
	lienzoGiro.addEventListener('pointerup', soltar);
	lienzoGiro.addEventListener('pointercancel', soltar);

	/* ---- dibujo ----------------------------------------------------------- */
	function render(p: number, force = false) {
		// --- posición en el master, continua
		const crudo = curve.frameAt(Math.max(0, p - T.intro));
		// El fundido que trae el video se saltea detrás del corte a negro.
		const K = cfg.corte;
		const f = crudo < (K.negro + K.hasta) / 2 ? Math.min(crudo, K.a) : Math.max(crudo, K.b);

		// --- apertura: el cohete recortado va arriba de un velo negro. Al bajar
		// se va el velo y aparece el paisaje; el recorte es el mismo cuadro, en
		// el mismo lugar, así que cuando se apaga no se mueve nada.
		const abre = 1 - smoothBand(p, 0.15, T.intro * 0.82);
		const corte = smoothBand(crudo, K.desde, K.negro) * (1 - smoothBand(crudo, K.hasta, K.fin));
		velo.style.opacity = String(Math.max(abre, corte));
		// Sobre negro va un poco más iluminado; llega a su luz real con el paisaje.
		heroe.style.filter = abre > 0.004 ? `brightness(${(1 + 0.22 * abre).toFixed(3)})` : 'none';
		heroe.style.opacity = String(1 - smoothBand(p, T.intro * 0.86, T.intro));
		const h = 1 - smoothBand(p, 0.18, 0.62);
		heroCopy.style.opacity = String(h);
		heroCopy.style.visibility = h <= 0.001 ? 'hidden' : 'visible';
		// Los bordes del recuadro vertical se funden a negro mientras hay cielo.
		borde.style.opacity = f < K.b && comoCelular() ? '1' : '0';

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
		const vis = 1;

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
		let op = 0, corre = 0, lad = 0;
		for (let i = 0; i < copies.length; i++) {
			const [a, b] = stops[i];
			const o = smoothBand(p, a - 0.1, a + 0.3) * (1 - smoothBand(p, b - 0.35, b));
			copies[i].style.opacity = String(o);
			copies[i].style.visibility = o <= 0.001 ? 'hidden' : 'visible';
			op = Math.max(op, o);
			const caja = cfg.cajas[i];
			if (caja) {
				// La capa se corre (o se acuesta, en vertical) antes de que entre el
				// texto y vuelve a cero después: en la costura con el despiece vale 0.
				const u = smoothBand(p, a - 0.35, a + 0.1) * (1 - smoothBand(p, b - 0.1, b + 0.35));
				if (comoCelular()) lad = u;
				else corre = corrimiento(caja) * u;
			}
		}
		// Sobre negro no hace falta, y le apagaría la cola al cohete.
		sombra.style.opacity = String(f < K.b ? op : 0);

		const nuevo = Math.round(corre * 10) / 10;
		if (nuevo !== corrido || lad !== ladeo) { corrido = nuevo; ladeo = lad; aplicarTransform(); }

		actualizarGiro(crudo);

		root.dataset.f = f.toFixed(2);
	}

	return { total: TOTAL, stops, curve, layout, render, applySources, loadVideos, isMobile,
	         setPedirDibujo, get usaCanvas() { return usaCanvas; } };
}
