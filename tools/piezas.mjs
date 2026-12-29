// Saca las piezas del despiece del mismo cohete que se ve en el lanzamiento:
// usa el dibujo de src/scripts/giro.ts y lo corta. Son sólo el respaldo sin WebGL2.
//   node tools/piezas.mjs <carpeta-salida>      (necesita playwright y un Chromium)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(process.env.PLAYWRIGHT_DESDE || import.meta.url);
const { chromium } = require('playwright');
const salida = process.argv[2] || 'pruebas/piezas';
const GIRO = Number(process.argv[3] ?? 0);              // grados: qué lado mira
mkdirSync(salida, { recursive: true });

const giro = readFileSync('src/scripts/giro.ts', 'utf8');
const frag = giro.match(/const FRAG = `([\s\S]*?)`;/)[1];
/* En coordenadas de escena: el cohete armado va de x=292,5 a 992,5 con el eje en 363. */
const X = 292.5, L = 700, Y = 363, E = 4;   // E: píxeles por unidad de escena
const cortes = { aletas: [0, .314], 'tubo-intermedio': [.314, .4465], 'tubo-bandera': [.4465, .597], 'tubo-corx': [.597, .8985], ojiva: [.8985, 1] };
const piezas = Object.entries(cortes).map(([id, [a, b]], n) => {
	const x0 = Math.floor(X + a * L - (a ? 1 : 6)), x1 = Math.ceil(X + b * L + (b < 1 ? 1 : 3)), alto = id === 'aletas' ? 64 : 22;
	return { id, n, x: x0, y: Y - alto, w: x1 - x0, h: alto * 2, e: E, cola: [X - x0, alto], punta: [X + L - x0, alto] };
});
const M = .85, vx = 202 + (Y - 359.5) * M, vy = (x) => 360 - (x - 640) * M;
piezas.push({ id: 'parada-2', x: 0, y: 0, w: 1280, h: 720, e: 2, cola: [X, Y], punta: [X + L, Y], negro: 1 });
piezas.push({ id: 'parada-2-m', x: 0, y: 0, w: 404, h: 720, e: 2, cola: [vx, vy(X)], punta: [vx, vy(X + L)], negro: 1 });

const b = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage();
const piel = 'data:image/webp;base64,' + readFileSync('public/rocket/parts/piel.webp').toString('base64');
const r = await p.evaluate(async ({ frag, piezas, piel, GIRO }) => {
	const c = document.createElement('canvas');
	const gl = c.getContext('webgl2', { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
	const pr = gl.createProgram();
	for (const [t, s] of [[gl.VERTEX_SHADER, '#version 300 es\nin vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }'], [gl.FRAGMENT_SHADER, frag]]) {
		const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o);
		if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
		gl.attachShader(pr, o);
	}
	gl.linkProgram(pr); gl.useProgram(pr);
	gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
	const a = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
	const im = new Image(); im.src = piel; await im.decode();
	gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	const af = gl.getExtension('EXT_texture_filter_anisotropic'); if (af) gl.texParameteri(gl.TEXTURE_2D, af.TEXTURE_MAX_ANISOTROPY_EXT, 8);
	const u = (n) => gl.getUniformLocation(pr, n), R = Math.PI / 180, out = {};
	for (const q of piezas) {
		c.width = q.w * q.e; c.height = q.h * q.e; gl.viewport(0, 0, c.width, c.height);
		gl.uniform2f(u('uRes'), c.width, c.height); gl.uniform2f(u('uCuadro'), q.w, q.h);
		gl.uniform2f(u('uCola'), ...q.cola); gl.uniform2f(u('uPunta'), ...q.punta); gl.uniform1f(u('uGiro'), GIRO * R);
		gl.uniform3f(u('uAletas'), 90 * R, -30 * R, -150 * R); gl.uniform1f(u('uPiso'), 1e5); gl.uniform1f(u('uCalor'), 0); gl.uniform1i(u('uMuestras'), 8);
		gl.uniform1fv(u('uSep'), [0, 1, 2, 3, 4].map((i) => (q.negro || i === q.n ? 0 : i < q.n ? -9 : 9)));
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		const k = document.createElement('canvas'); k.width = c.width; k.height = c.height; const x = k.getContext('2d');
		if (q.negro) { x.fillStyle = '#000'; x.fillRect(0, 0, k.width, k.height); }
		x.drawImage(c, 0, 0); out[q.id] = k.toDataURL('image/webp', q.negro ? .92 : .93);
	}
	return out;
}, { frag, piezas, piel, GIRO });
for (const [id, d] of Object.entries(r)) writeFileSync(`${salida}/${id}.webp`, Buffer.from(d.split(',')[1], 'base64'));
writeFileSync(`${salida}/medidas.json`, JSON.stringify(piezas.filter((q) => !q.negro).map(({ id, x, y, w, h }) => ({ id, x, y, w, h })), null, 1));
await b.close();
