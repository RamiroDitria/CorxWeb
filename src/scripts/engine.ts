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
import { createFuego } from './fuego';
import { createRitmo } from './ritmo';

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
	vuelo: {
		ancho: number[][]; vertical: number[][]; finAncho: number[]; finVertical: number[];
		enciende: number[]; apaga: number[]; humo: number[]; piso: number[]; rayas: number[]; rayasFin: number[];
		frena: number; derecho: number;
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

	/* El lanzamiento se dibuja en vivo. Si el navegador no puede (sin WebGL2),
	   queda la versión anterior, con video o con imágenes. */
	const V = cfg.vuelo;
	const lienzoGiro = root.querySelector('[data-giro]') as HTMLCanvasElement;
	const lienzoFuego = root.querySelector('[data-fuego]') as HTMLCanvasElement;
	const fuego = createFuego(lienzoFuego);
	const giro = fuego ? createGiro(lienzoGiro, cfg.giro.piel, () => { nacio = performance.now(); pedirDibujo(); }) : null;
	let vivo = !!giro;
	let nacio = 0;
	const seCayo = () => { if (!vivo) return; vivo = false; animando = false; piezas = null; lienzoGiro.style.display = lienzoFuego.style.display = 'none'; layout(); loadVideos(pedirDibujo); };
	lienzoGiro.addEventListener('webglcontextlost', seCayo);
	lienzoFuego.addEventListener('webglcontextlost', seCayo);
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
		// Con el lanzamiento en vivo no hay nada pesado que bajar.
		if (vivo) { stage.dataset.loadingOn = '0'; onReady(); return; }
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
	const apertura = () => (vivo ? 1 : openFit);
	/** Con canvas el material es el recuadro 9:16, así que se encuadra igual
	    que en celular aunque estemos en escritorio. */
	const comoCelular = () => mobile || usaCanvas;
	/* El encuadre se guarda aparte del corrimiento de la parada inclinada: el
	   corrimiento cambia en cada cuadro y el encuadre sólo al abrirse o al
	   cambiar de tamaño la ventana. */
	let fit = mediaFit(innerWidth, innerHeight, comoCelular(), SCENE_W, SCENE_H, 0);
	let baseTransform = '';
	let corrido = 0;
	/** 0 a 1: cuánto se corrió el cohete a la izquierda en vertical. */
	let ladeo = 0;

	function aplicarTransform() {
		if (ladeo) {
			// En vertical el cohete queda parado a la izquierda, con el texto al
			// lado. El fondo ya es negro puro, así que correrlo no descubre nada.
			const cx = lerp(fit.cx, innerWidth * 0.22, ladeo);
			const cy = lerp(fit.cy, (stage.clientHeight || innerHeight) * 0.54, ladeo);
			frame.style.transform = `translate(${cx}px, ${cy}px) scale(${fit.s}) translate(${-MOB.w / 2}px, ${-MOB.h / 2}px)`;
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
		fit = mediaFit(vw, vh, comoCelular(), W, H, apertura());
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

	/* ---- el lanzamiento en vivo -------------------------------------------- */
	const G = cfg.giro;
	const pista = root.querySelector('[data-girar]') as HTMLElement | null;
	let ang = 0;                 // giro acumulado, en radianes
	let vel = G.velocidad;       // el arrastre la cambia y después vuelve sola
	let suelto = 1;              // 1: gira libre · 0: de frente, para el despiece
	let cuadro = 0;              // en qué momento del vuelo está
	let animando = false, agarrado = false;
	const ritmo = createRitmo();
	ritmo.medirPantalla();
	const RAD = Math.PI / 180, VUELTA = Math.PI * 2;

	/** La lista completa de poses: despegue, vuelo inclinado y cohete armado. */
	const armar = (ini: number[][], tabla: number[][], fin: number[]) => [
		...ini, ...tabla.map((q, i) => [G.desde + i * G.paso, ...q]), [V.derecho, ...fin], [cfg.launch.frames, ...fin],
	];
	const POSES = { ancho: armar(V.ancho, G.ancho, V.finAncho), vertical: armar(V.vertical, G.vertical, V.finVertical) };

	/** Pose en coordenadas del cuadro, con la velocidad continua entre claves. */
	function poseEn(f: number) {
		const t = comoCelular() ? POSES.vertical : POSES.ancho;
		let i = 0;
		while (i < t.length - 2 && t[i + 1][0] <= f) i++;
		const a = t[i], b = t[i + 1], h = b[0] - a[0], u = Math.min(Math.max((f - a[0]) / h, 0), 1);
		const m = (j: number, k: number) => {
			if (j <= 0 || j >= t.length - 1) return 0;
			const d0 = (t[j][k] - t[j - 1][k]) / (t[j][0] - t[j - 1][0]), d1 = (t[j + 1][k] - t[j][k]) / (t[j + 1][0] - t[j][0]);
			return d0 * d1 <= 0 ? 0 : (2 * d0 * d1) / (d0 + d1);      // no se pasa de largo
		};
		const u2 = u * u, u3 = u2 * u;
		return [1, 2, 3, 4].map((k) => (2 * u3 - 3 * u2 + 1) * a[k] + (u3 - 2 * u2 + u) * h * m(i, k) + (3 * u2 - 2 * u3) * b[k] + (u3 - u2) * h * m(i + 1, k));
	}

	/** Del cuadro a la pantalla, con el mismo encuadre que usa el despiece. */
	function aPantalla(x: number, y: number): [number, number] {
		const W = comoCelular() ? MOB.w : SCENE_W, H = comoCelular() ? MOB.h : SCENE_H;
		const cx = ladeo ? lerp(fit.cx, innerWidth * 0.22, ladeo) : fit.cx + corrido;
		const cy = ladeo ? lerp(fit.cy, (stage.clientHeight || innerHeight) * 0.54, ladeo) : fit.cy;
		return [cx + (x - W / 2) * fit.s, cy + (y - H / 2) * fit.s];
	}

	function dibujarVivo(ahora: number, dt: number) {
		const f = cuadro, t = ahora / 1000;
		const vw = innerWidth, vh = stage.clientHeight || innerHeight;
		const q = poseEn(f);
		const prende = smoothBand(f, V.enciende[0], V.enciende[1]), apaga = smoothBand(f, V.apaga[0], V.apaga[1]);
		const fu = prende * (1 - apaga);
		// El motor hace vibrar al cohete mientras está cerca del piso.
		const tiembla = fu * (1 - smoothBand(f, 30, 60)) * 1.1;
		const dx = tiembla * Math.sin(t * 71), dy = tiembla * 0.6 * Math.sin(t * 93 + 1);
		const cola = aPantalla(q[0] + dx, q[1] + dy), punta = aPantalla(q[2] + dx, q[3] + dy);
		const pose: Pose = { cola, punta };
		const largo = Math.hypot(punta[0] - cola[0], punta[1] - cola[1]);
		// El piso se va para abajo a medida que sube.
		const sube = Math.max(0, f - V.piso[0]) / (V.piso[1] - V.piso[0]);
		const piso = aPantalla(0, V[comoCelular() ? 'vertical' : 'ancho'][0][2] + 2.5)[1] + sube * sube * largo * 2.6;

		// Al soltarse del giro libre va a la vuelta entera más cercana, para quedar
		// de frente. Las dos caras son iguales: gire como gire, es el mismo cohete.
		const frente = Math.round(ang / VUELTA + 0.2) * VUELTA;
		const g = lerp(frente, ang, suelto);
		const aletas: [number, number, number] = [90 * RAD, -30 * RAD, -150 * RAD];
		// El cohete es lo que se mira: baja mucho menos que el humo.
		const escala = Math.min(devicePixelRatio || 1, 2.5) * (0.6 + 0.4 * ritmo.calidad);

		// En el despiece es el mismo cohete, con las piezas corridas por el eje.
		if (piezas) {
			const clave = [piezas.cola, piezas.punta, piezas.sep, g, vw, vh, escala].join();
			if (clave === dibujado) return;
			dibujado = clave;
			giro!.dibujar(piezas, g, aletas, { w: vw, h: vh }, escala, 1e5, 0, piezas.sep);
			return;
		}
		dibujado = '';
		giro!.dibujar(pose, g, aletas, { w: vw, h: vh }, escala, piso, fu * (0.9 + 0.1 * Math.sin(t * 40)));
		if (f > V.derecho + 1) return;      // ya no queda fuego, humo ni luz de fondo
		fuego!.dibujar({
			cola, punta, piso, fuego: fu,
			humo: smoothBand(f, V.humo[0], V.humo[1]),
			estela: smoothBand(f, 34, 66) * (1 - apaga),
			vel: smoothBand(f, V.rayas[0], V.rayas[1]) * (1 - smoothBand(f, V.rayasFin[0], V.rayasFin[1])),
			luz: 1 - smoothBand(f, 176, 200),
		}, t, vw, vh, ritmo.calidad);
		ritmo.cuadro(dt);
	}

	/** El cohete según el despiece; `null` mientras vuela. */
	let piezas: (Pose & { sep: number[] }) | null = null;
	let dibujado = '';
	function despiezar(x: (Pose & { sep: number[] }) | null) { piezas = x; }

	let antes = 0;
	function tick(t: number) {
		if (!animando || !vivo) return;
		const dt = Math.min(0.3, (t - antes) / 1000 || 0);
		antes = t;
		if (suelto > 0.999 && !agarrado) {
			vel += (G.velocidad - vel) * (1 - Math.exp(-1.6 * dt));
			ang += vel * Math.min(dt, 0.1);
		}
		if (nacio) {
			const entra = smoothBand(t - nacio, 0, 1100);
			lienzoGiro.style.opacity = String(entra);
			// Al final el fondo ya es negro puro: se retira sin que se note.
			lienzoFuego.style.opacity = cuadro > V.derecho + 1 ? '0' : String(entra);
		}
		dibujarVivo(t, dt);
		requestAnimationFrame(tick);
	}

	/** Se llama en cada cuadro de scroll con la posición sin recortar. */
	function actualizarVivo(crudo: number) {
		cuadro = crudo;
		suelto = 1 - smoothBand(crudo, V.frena, V.derecho);
		lienzoGiro.dataset.agarrable = suelto > 0.999 ? '1' : '0';
		if (pista) pista.hidden = !giro!.listo;
		const ver = giro!.listo && enPantalla;
		if (ver && !animando) { animando = true; antes = performance.now(); requestAnimationFrame(tick); }
		else if (!ver) animando = false;
	}
	// Fuera de la vista no se dibuja nada.
	let enPantalla = true;
	new IntersectionObserver(([e]) => { enPantalla = e.isIntersecting; pedirDibujo(); }).observe(root);

	// Arrastre: cuenta el movimiento cruzado al eje, que está a 45° en pantalla
	// ancha y vertical en celular. Con el dedo, el gesto vertical sigue siendo scroll.
	let px = 0, py = 0, pt = 0;
	lienzoGiro.addEventListener('pointerdown', (e) => {
		if (lienzoGiro.dataset.agarrable !== '1') return;
		agarrado = true; px = e.clientX; py = e.clientY; pt = e.timeStamp; vel = 0;
		lienzoGiro.setPointerCapture(e.pointerId);
		lienzoGiro.dataset.agarrado = '1';
	});
	lienzoGiro.addEventListener('pointermove', (e) => {
		if (!agarrado) return;
		const d = -((e.clientX - px) + (comoCelular() ? 0 : e.clientY - py)) * 0.012;
		const dt = Math.max(1, e.timeStamp - pt) / 1000;
		if (suelto > 0.999) ang += d;
		vel = lerp(vel, Math.max(-9, Math.min(9, d / dt)), 0.4);
		px = e.clientX; py = e.clientY; pt = e.timeStamp;
	});
	const soltar = () => { agarrado = false; lienzoGiro.dataset.agarrado = '0'; };
	lienzoGiro.addEventListener('pointerup', soltar);
	lienzoGiro.addEventListener('pointercancel', soltar);

	/** Textos de las paradas y el corrimiento del cohete para dejarles lugar. */
	function textos(p: number, f: number) {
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
				// La capa se corre antes de que entre el
				// texto y vuelve a cero después: en la costura con el despiece vale 0.
				const u = smoothBand(p, a - 0.35, a + 0.1) * (1 - smoothBand(p, b - 0.1, b + 0.35));
				if (comoCelular()) lad = u;
				else corre = corrimiento(caja) * u;
			}
		}
		// Sobre negro no hace falta, y le apagaría la cola al cohete.
		sombra.style.opacity = String(f < cfg.corte.b && !(vivo && !comoCelular()) ? op : 0);

		const nuevo = Math.round(corre * 10) / 10;
		if (nuevo !== corrido || lad !== ladeo) { corrido = nuevo; ladeo = lad; aplicarTransform(); }
	}

	function renderVivo(p: number, crudo: number, force: boolean) {
		if (force) layout();
		for (const el of [velo, borde, heroe, lienzo, ...stills, ...conns]) el.style.opacity = '0';
		const h = 1 - smoothBand(p, 0.35, 0.95);
		heroCopy.style.opacity = String(h);
		heroCopy.style.visibility = h <= 0.001 ? 'hidden' : 'visible';
		textos(p, crudo);
		actualizarVivo(crudo);
		root.dataset.f = crudo.toFixed(2);
		root.dataset.ritmo = `${ritmo.hz} Hz, detalle ${ritmo.calidad}`;
	}

	/* ---- dibujo ----------------------------------------------------------- */
	function render(p: number, force = false) {
		// --- posición en el master, continua
		const crudo = curve.frameAt(Math.max(0, p - T.intro));
		// El fundido que trae el video se saltea detrás del corte a negro.
		const K = cfg.corte;
		const f = crudo < (K.negro + K.hasta) / 2 ? Math.min(crudo, K.a) : Math.max(crudo, K.b);

		if (vivo) { renderVivo(p, crudo, force); return; }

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

		textos(p, f);

		root.dataset.f = f.toFixed(2);
	}

	return { total: TOTAL, stops, curve, layout, render, applySources, loadVideos, isMobile,
	         setPedirDibujo, despiezar, get vivo() { return vivo; }, get usaCanvas() { return usaCanvas; } };
}
