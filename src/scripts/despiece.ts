/* ---------------------------------------------------------------------------
   Capa del despiece.

   Igual que la del vuelo: no maneja scroll ni rAF. Recibe el progreso ya
   descontado (0 = cohete armado, justo cuando termina el fundido) y dibuja.
   Nunca se desplaza: el sticky lo tiene el contenedor.
   --------------------------------------------------------------------------- */

import { smootherstep, clamp01, lerp } from './motion';
import { mediaFit } from './framing';

const TITULOS = [
	'Se separa la ojiva',
	'Se corre el tubo CORX y aparece la plaqueta',
	'Sale el paracaídas',
	'Se separan el tubo con la bandera y el intermedio',
	'El motor sale por atrás de las aletas',
	'Las ocho piezas del CORX',
];

const NS = 'http://www.w3.org/2000/svg';
const TRAZO = '#8b9199';

export function createDespiece(root: HTMLElement, DP: any) {
	const scene = root.querySelector('[data-dp-scene]') as HTMLElement;
	const svg = root.querySelector('[data-dp-arrows]') as SVGElement;
	const copy = root.querySelector('[data-dp-copy]') as HTMLElement;
	const elCount = root.querySelector('[data-dp-count]') as HTMLElement;
	const elTitle = root.querySelector('[data-dp-title]') as HTMLElement;
	const chips = root.querySelector('[data-dp-chips]') as HTMLElement;
	const chipItems = [...chips.querySelectorAll('li')] as HTMLElement[];

	const steps = DP.steps;
	const HOLD = DP.timing.hold;
	const stepStart: number[] = [];
	{
		let acc = 0;
		for (const s of steps) { stepStart.push(acc); acc += s.scroll; }
	}
	/** Alturas de viewport que consume el despiece. */
	const TOTAL = steps.reduce((a: number, s: any) => a + s.scroll, 0) + HOLD;

	const coarse = matchMedia('(hover: none) and (pointer: coarse)');
	const smallMQ = matchMedia('(max-width: 860px)');
	// Incluye el caso de escritorio con respaldo en canvas: ahí el vuelo usa el
	// recuadro 9:16 y el despiece tiene que seguirlo para que la costura cierre.
	const isMobile = () => coarse.matches || smallMQ.matches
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
			const s = Math.min((vw * 0.92) / C.h, (vh * 0.68) / C.w);
			return { ax: C.x + C.w / 2, ay: C.y + C.h / 2, s, rot: -90, px: vw / 2, py: vh * 0.46 + 24 };
		}
		const s = Math.min((vw * 0.88) / C.w, (vh * 0.62) / C.h);
		return { ax: C.x + C.w / 2, ay: C.y + C.h / 2, s, rot: 0, px: vw / 2, py: vh * 0.44 };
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

		// Paso 2: la cámara se acerca a la plaqueta donde esté y vuelve.
		const s2 = steps[1];
		if (s2.zoom > 1) {
			const a = stepStart[1], b = a + s2.scroll;
			const u = clamp01((p - a) / (b - a));
			const z = Math.sin(Math.PI * clamp01(u * 1.15)) ** 2;
			const pl = DP.parts.find((x: any) => x.id === 'plaqueta');
			const cur = posOf(pl, p);
			view.ax = lerp(view.ax, cur.x + pl.w / 2, z);
			view.ay = lerp(view.ay, cur.y + pl.h / 2 + 26, z);
			view.s = view.s * lerp(1, s2.zoom, z);
		}

		scene.style.transform =
			`translate(${view.px}px, ${view.py}px) rotate(${view.rot}deg) scale(${view.s}) ` +
			`translate(${-view.ax}px, ${-view.ay}px)`;

		// Piezas. Los pasos se pisan: siempre hay algo moviéndose, salvo el final.
		for (const pt of DP.parts) {
			const el = partEls.get(pt.id)!;
			const { x, y, u } = posOf(pt, p);
			el.style.transform = `translate(${x - pt.ax}px, ${y - pt.ay}px)`;
			el.style.opacity = pt.internal ? String(clamp01(u * 2.2)) : '1';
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
			const want = String(si + 1).padStart(2, '0') + ' / 06';
			if (elCount.textContent !== want) {
				elCount.textContent = want;
				elTitle.textContent = TITULOS[si];
			}
			(chips as any).hidden = si !== 1;
			if (si === 1) {
				const u = clamp01((p - stepStart[1]) / (steps[1].scroll * 0.8));
				chipItems.forEach((li, n) => {
					const t = clamp01((u - 0.25 - n * 0.18) / 0.18);
					li.style.opacity = String(t);
					li.style.transform = `translateY(${(1 - t) * 8}px)`;
				});
			}
		}

		// Cuadro final: nombres y flechas, de a una
		const last = steps.length - 1;
		const aL = stepStart[last];
		const uL = clamp01((p - aL - steps[last].scroll * 0.25) / (steps[last].scroll * 0.6));
		const orden = ['aletas', 'motor', 'tobera', 'tubo-intermedio', 'tubo-bandera',
			'paracaidas', 'tubo-corx', 'plaqueta', 'ojiva'];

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

	return { total: TOTAL, render, layout: () => render(0) };
}
