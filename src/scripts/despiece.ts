/* ---------------------------------------------------------------------------
   Capa del despiece.

   Igual que la del vuelo: no maneja scroll ni rAF. Recibe el progreso ya
   descontado (0 = cohete armado, justo cuando termina el fundido) y dibuja.
   Nunca se desplaza: el sticky lo tiene el contenedor.
   --------------------------------------------------------------------------- */

import { smootherstep, clamp01, lerp } from './motion';
import { mediaFit, esVertical } from './framing';

const NS = 'http://www.w3.org/2000/svg';
const TRAZO = '#8b9199';

/* El cohete armado en la escena, de la cola a la punta, y sus piezas en orden. */
const COLA = 292.5, LARGO = 700, EJE = 363;
const TUBOS = ['aletas', 'tubo-intermedio', 'tubo-bandera', 'tubo-corx', 'ojiva'];

export function createDespiece(root: HTMLElement, DP: any) {
	const scene = root.querySelector('[data-dp-scene]') as HTMLElement;
	const svg = root.querySelector('[data-dp-arrows]') as SVGElement;
	const copy = root.querySelector('[data-dp-copy]') as HTMLElement;
	const elCount = root.querySelector('[data-dp-count]') as HTMLElement;
	const elTitle = root.querySelector('[data-dp-title]') as HTMLElement;
	const tabs = [...root.querySelectorAll('[data-dp-tab]')] as HTMLElement[];
	const rellenos = tabs.map((t) => t.querySelector('i') as HTMLElement);

	const steps = DP.steps;
	const HOLD = DP.timing.hold;
	const stepStart: number[] = [];
	{
		let acc = 0;
		for (const s of steps) { stepStart.push(acc); acc += s.scroll; }
	}
	/** Alturas de viewport que consume el despiece. */
	const TOTAL = steps.reduce((a: number, s: any) => a + s.scroll, 0) + HOLD;

	// Incluye el caso de escritorio con respaldo en canvas: ahí el vuelo usa el
	// recuadro 9:16 y el despiece tiene que seguirlo para que la costura cierre.
	const isMobile = () => esVertical()
		|| document.documentElement.dataset.corxCanvas === '1';

	const todas = [...DP.parts, ...DP.extras];
	const partEls = new Map<string, HTMLElement>();
	for (const p of DP.parts) partEls.set(p.id, root.querySelector(`[data-part="${p.id}"]`)!);
	const labelEls = new Map<string, HTMLElement>();
	for (const p of todas) labelEls.set(p.id, root.querySelector(`[data-label="${p.id}"]`)!);

	// Flechas: tallo y punta. Se crean acá, así que el estilo va por atributo
	// (el CSS con scope de Astro no alcanza a los nodos hechos en JS).
	const lineEls = new Map<string, SVGElement>();
	const headEls = new Map<string, SVGElement>();
	for (const p of todas) {
		const ln = document.createElementNS(NS, 'line');
		ln.setAttribute('stroke', TRAZO);
		ln.setAttribute('stroke-width', '1');
		ln.setAttribute('stroke-linecap', 'round');
		svg.appendChild(ln);
		lineEls.set(p.id, ln);
		const hd = document.createElementNS(NS, 'path');
		hd.setAttribute('stroke', TRAZO);
		hd.setAttribute('stroke-width', '1');
		hd.setAttribute('stroke-linecap', 'round');
		hd.setAttribute('stroke-linejoin', 'round');
		hd.setAttribute('fill', 'none');
		svg.appendChild(hd);
		headEls.set(p.id, hd);
	}

	const ease = smootherstep;

	/* --- cámara ----------------------------------------------------------- */
	// Arranca clavada en el encuadre con el que termina el vuelo.
	function seamView(vw: number, vh: number) {
		const M = DP.mobile;
		const mob = isMobile();
		const W = mob ? M.w : DP.scene.w;
		const H = mob ? M.h : DP.scene.h;
		const fit = mediaFit(vw, vh, mob, W, H, 1);
		if (mob) return { ax: M.anchorX, ay: M.anchorY, s: M.scale * fit.s, rot: -90, px: fit.cx, py: fit.cy };
		return { ax: DP.scene.w / 2, ay: DP.scene.h / 2, s: fit.s, rot: 0, px: fit.cx, py: fit.cy };
	}
	function openView(vw: number, vh: number) {
		const C = DP.content;
		if (isMobile()) {
			const s = Math.min((vw * 0.92) / C.h, (vh * 0.6) / C.w);
			return { ax: C.x + C.w / 2, ay: C.y + C.h / 2, s, rot: -90, px: vw / 2, py: vh * 0.4 };
		}
		const s = Math.min((vw * 0.88) / C.w, (vh * 0.56) / C.h);
		return { ax: C.x + C.w / 2, ay: C.y + C.h / 2, s, rot: 0, px: vw / 2, py: vh * 0.41 };
	}

	let view: any = null;
	function sceneToScreen(sx: number, sy: number): [number, number] {
		const dx = sx - view.ax, dy = sy - view.ay;
		if (view.rot === -90) return [view.px + dy * view.s, view.py - dx * view.s];
		return [view.px + dx * view.s, view.py + dy * view.s];
	}

	/** Dónde está una pieza ahora. La usan el dibujo y la cámara. */
	function posOf(pt: any, p: number) {
		const i = pt.step - 1;
		if (pt.salida !== undefined) {
			const [d, h] = pt.tiempo;
			const t = clamp01(((p - stepStart[i]) / steps[i].scroll - d) / (h - d));
			// Se desliza por el eje hasta quedar afuera, sube y se acomoda.
			const fuera = ease(clamp01(t / 0.5)), sube = ease(clamp01((t - 0.44) / 0.32)), vuelve = ease(clamp01((t - 0.56) / 0.44));
			return { x: lerp(lerp(pt.ax, pt.salida, fuera), pt.fx, vuelve), y: lerp(pt.ay, pt.fy, sube), u: t };
		}
		if (pt.tiempo) {
			const [d, h] = pt.tiempo;
			const u = ease(clamp01(((p - stepStart[i]) / steps[i].scroll - d) / (h - d)));
			return { x: lerp(pt.ax, pt.fx, u), y: lerp(pt.ay, pt.fy, u), u };
		}
		const ultimo = i === steps.length - 1;
		const a = stepStart[i] - (ultimo ? 0 : steps[i].scroll * 0.16) + (pt.delay || 0) * steps[i].scroll;
		const span = steps[i].scroll * ((ultimo ? 0.72 : 1.3) - (pt.delay || 0));
		const u = ease(clamp01((p - a) / span));
		return { x: pt.ax + (pt.fx - pt.ax) * u, y: pt.ay + (pt.fy - pt.ay) * u, u };
	}

	function render(p: number) {
		const vh = root.clientHeight || innerHeight;
		const vw = innerWidth;

		const A = seamView(vw, vh), B = openView(vw, vh);
		const k = ease(clamp01(p / 0.5));
		view = {
			ax: lerp(A.ax, B.ax, k), ay: lerp(A.ay, B.ay, k),
			s: lerp(A.s, B.s, k), rot: A.rot,
			px: lerp(A.px, B.px, k), py: lerp(A.py, B.py, k),
		};

		// La cámara se acerca al paracaídas, a la plaqueta y a la tobera. Cada paso
		// dice dónde mirar y se pasa de uno a otro sin volver atrás en el medio.
		const lejos = { x: view.ax, y: view.ay, z: 1 };
		let cam = lejos;
		steps.forEach((st: any, i: number) => {
			const w = ease(clamp01((p - stepStart[i] + 0.25) / 0.75));
			if (w <= 0) return;
			let a = lejos;
			if (st.zoom > 1) {
				if (st.sigue) {
					const pz = DP.parts.find((x: any) => x.id === st.sigue), c = posOf(pz, p);
					a = { x: c.x + pz.w / 2, y: c.y + pz.h / 2 + (st.abajo || 0), z: st.zoom };
				} else a = { x: st.foco[0], y: st.foco[1], z: st.zoom };
			}
			// Acompaña sin centrar del todo: el resto del cohete sigue a la vista.
			a = { x: lerp(lejos.x, a.x, 0.6), y: lerp(lejos.y, a.y, 0.6), z: a.z };
			cam = { x: lerp(cam.x, a.x, w), y: lerp(cam.y, a.y, w), z: Math.exp(lerp(Math.log(cam.z), Math.log(a.z), w)) };
		});
		view.ax = cam.x; view.ay = cam.y; view.s *= cam.z;

		scene.style.transform =
			`translate(${view.px}px, ${view.py}px) rotate(${view.rot}deg) scale(${view.s}) ` +
			`translate(${-view.ax}px, ${-view.ay}px)`;

		// Piezas. Los pasos se pisan: siempre hay algo moviéndose, salvo el final.
		for (const pt of DP.parts) {
			const el = partEls.get(pt.id)!;
			const { x, y, u } = posOf(pt, p);
			// Adentro del tubo va plegado; recién afuera toma su tamaño.
			const alto = pt.apretado ? lerp(pt.apretado, 1, ease(clamp01((u - 0.46) / 0.32))) : 1;
			el.style.transform = `translate(${x - pt.ax}px, ${y - pt.ay}px)` + (alto < 1 ? ` scaleY(${alto.toFixed(4)})` : '');
			el.style.opacity = pt.salida !== undefined ? (u > 0 ? '1' : '0') : pt.internal ? String(clamp01(u * 2.2)) : '1';
		}

		// Texto del paso
		let si = -1;
		for (let i = 0; i < steps.length; i++) {
			const a = stepStart[i], b = a + steps[i].scroll;
			if (p >= a - 0.02 && p < b) { si = i; break; }
		}
		if (p >= stepStart[steps.length - 1] + steps[steps.length - 1].scroll) si = steps.length - 1;
		copy.style.opacity = p < 0 ? '0' : '1';
		if (si >= 0) {
			const want = String(si + 1).padStart(2, '0') + ' / ' + String(steps.length).padStart(2, '0');
			if (elCount.textContent !== want) {
				elCount.textContent = want;
				elTitle.textContent = steps[si].title;
			}
			tabs.forEach((t, n) => {
				if (n === si) t.setAttribute('aria-current', 'step'); else t.removeAttribute('aria-current');
				const u = clamp01((p - stepStart[n]) / steps[n].scroll);
				rellenos[n].style.transform = `scaleX(${u.toFixed(3)})`;
			});
		}

		// Cuadro final: nombres y flechas, de a una
		const last = steps.length - 1;
		const aL = stepStart[last];
		const uL = clamp01((p - aL - steps[last].scroll * 0.25) / (steps[last].scroll * 0.6));
		const orden = ['aletas', 'motor', 'tobera', 'tubo-intermedio', 'tubo-bandera',
			'plaqueta', 'tubo-corx', 'paracaidas', 'ojiva'];

		orden.forEach((id, n) => {
			const ex = DP.extras.find((x: any) => x.id === id);
			const base = ex ? DP.parts.find((x: any) => x.id === ex.of) : DP.parts.find((x: any) => x.id === id);
			const pt = ex
				? { fx: base.fx + base.w * ex.at, w: 0, fy: base.fy, h: base.h, side: ex.side, row: ex.row }
				: base;
			const el = labelEls.get(id)!;
			const ln = lineEls.get(id)!;
			const hd = headEls.get(id)!;
			const t = clamp01((uL - n * 0.075) / 0.2);

			const cxS = pt.fx + pt.w / 2;
			const below = pt.side === 'below';
			const fila = pt.row || 0;
			const from = below ? pt.fy + pt.h + 7 : pt.fy - 7;
			const to = below ? 444 + fila * 44 : 204 - fila * 46;
			const labelY = below ? 452 + fila * 44 : 196 - fila * 46;

			const [x1, y1] = sceneToScreen(cxS, from);
			const [x2, y2] = sceneToScreen(cxS, lerp(from, to, t));
			ln.setAttribute('x1', x1.toFixed(1)); ln.setAttribute('y1', y1.toFixed(1));
			ln.setAttribute('x2', x2.toFixed(1)); ln.setAttribute('y2', y2.toFixed(1));
			ln.setAttribute('opacity', (t > 0.02 ? 0.95 : 0).toFixed(2));

			const vx = x2 - x1, vy = y2 - y1;
			const len = Math.hypot(vx, vy) || 1;
			const ux = vx / len, uy = vy / len, nx = -uy, ny = ux;
			const A = 5, Wd = 3;
			hd.setAttribute('d',
				`M ${(x2 - ux * A + nx * Wd).toFixed(1)} ${(y2 - uy * A + ny * Wd).toFixed(1)} ` +
				`L ${x2.toFixed(1)} ${y2.toFixed(1)} ` +
				`L ${(x2 - ux * A - nx * Wd).toFixed(1)} ${(y2 - uy * A - ny * Wd).toFixed(1)}`);
			hd.setAttribute('opacity', (t > 0.9 ? 0.95 : 0).toFixed(2));

			const [lx, ly] = sceneToScreen(cxS, labelY);
			el.style.left = `${lx.toFixed(1)}px`;
			el.style.top = `${ly.toFixed(1)}px`;
			el.style.opacity = String(clamp01((t - 0.55) / 0.45));
			el.style.transform = view.rot === -90
				? (below ? 'translate(0, -50%)' : 'translate(-100%, -50%)')
				: (below ? 'translate(-50%, 0)' : 'translate(-50%, -100%)');
		});
	}

	/** El cohete como hay que dibujarlo ahora, en px de pantalla. */
	function cohete(p: number) {
		return {
			cola: sceneToScreen(COLA, EJE), punta: sceneToScreen(COLA + LARGO, EJE),
			sep: TUBOS.map((id) => { const t = DP.parts.find((x: any) => x.id === id); return (posOf(t, p).x - t.ax) / LARGO; }),
		};
	}

	return { total: TOTAL, stepStart, steps, render, cohete, layout: () => render(0) };
}
