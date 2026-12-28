/* ---------------------------------------------------------------------------
   Lo que rodea al cohete durante el lanzamiento: el fuego del motor, el humo
   contra el piso, la estela y las chispas. Todo sobre negro.

   Son cuentas de ruido para cada píxel, así que se mueve solo aunque no se
   toque el scroll. Va en un canvas propio, detrás del cohete y a menor
   resolución: el humo es blando y no la necesita, y así no exige a la placa.
   --------------------------------------------------------------------------- */

const VERT = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;

const FRAG = `#version 300 es
precision highp float;
out vec4 color;
uniform vec2 uRes, uCuadro;
uniform vec2 uCola, uPunta;
uniform float uT;        // segundos
uniform float uFuego;    // 0 apagado, 1 a pleno
uniform float uHumo;     // cuánto humo hay contra el piso
uniform float uEstela;   // humo que queda atrás en vuelo
uniform float uVel;      // velocidad: chispas y rayas
uniform float uLuz;      // luz de fondo, detrás del cohete
uniform float uPiso;     // altura del piso, en px del cuadro

float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float ruido(vec2 p) {
	vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.);
	return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
const mat2 M = mat2(1.6, 1.2, -1.2, 1.6);
float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * ruido(p); p = M * p + 7.3; a *= .5; } return s; }
float fbm3(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 3; i++) { s += a * ruido(p); p = M * p + 7.3; a *= .5; } return s; }

/* Humo contra el piso: bocanadas esféricas que nacen bajo la tobera y ruedan
   hacia los costados, deformadas con ruido. Devuelve la densidad y la normal,
   que es lo que le da volumen. q va en largos de cohete, con y hacia abajo. */
float humo(vec2 q, out vec3 n) {
	// dos deformaciones: una grande que enrosca y otra chica que deshilacha
	float g1 = fbm(q * 5. + vec2(0., uT * .20)), g2 = fbm(q * 5. + vec2(19.3, -uT * .15));
	float h1 = fbm3(q * 19. + vec2(4., uT * .5)), h2 = fbm3(q * 19. + vec2(-uT * .4, 31.));
	vec2 w = q + (vec2(g1, g2) - .47) * .16 + (vec2(h1, h2) - .43) * .030;
	float libre = 1., peso = 1e-4; vec3 sn = vec3(0., 0., 1e-4);
	for (int i = 0; i < 44; i++) {
		float k = float(i), a = h21(vec2(k, 1.7)), b = h21(vec2(k, 8.3)), c = h21(vec2(k, 4.1));
		float sg = mod(k, 2.) < .5 ? -1. : 1.;
		float u = fract(a + uT * (.022 + .018 * b));                  // cuánto rodó
		float vida = smoothstep(0., .10, u) * (1. - smoothstep(.55, 1., u));
		float r = (.095 + .100 * c) * (.62 + .80 * smoothstep(0., .6, u)) * smoothstep(-.12, .55, uHumo);
		vec2 o = vec2(sg * (.01 + (.10 + 1.15 * uHumo) * pow(u, 1.15)), -r * (.10 + 1.25 * b * (1. - .45 * u)));
		vec2 d = (w - o) / max(r, 1e-4); float d2 = dot(d, d);
		float m = exp(-d2 * 2.3) * vida;
		libre *= 1. - .80 * m;
		float pp = m * m * (1. + 2. * c);
		sn += vec3(d * 1.05, sqrt(max(.05, 1. - d2 * .8))) * pp; peso += pp;
	}
	n = normalize(sn / peso + vec3((vec2(h1, h2) - .43) * -.9 + (vec2(g1, g2) - .47) * -1.1, .12));
	return smoothstep(.10, .78, 1. - libre) * smoothstep(0., .12, uHumo);
}

void main() {
	vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) * uCuadro / uRes;
	vec2 v = uPunta - uCola; float L = length(v);
	vec2 eje = v / L, lado = vec2(-eje.y, eje.x);
	vec2 d = (p - uCola) / L;
	float x = -dot(d, eje), y = dot(d, lado);      // x: hacia atrás de la tobera
	vec3 c = vec3(0.);

	// luz de estudio detrás del cohete
	vec2 m = (p - mix(uCola, uPunta, .55)) / L;
	c += vec3(.050, .068, .098) * uLuz * exp(-dot(m * vec2(1.5, 1.05), m * vec2(1.5, 1.05)) * 2.6);

	float piso = (uPiso - uCola.y) / L;            // distancia de la tobera al piso
	float temblor = .92 + .08 * ruido(vec2(uT * 17., 3.));

	// rayas de velocidad: pasan hacia atrás del cohete
	if (uVel > .001) for (int i = 0; i < 2; i++) {
		float k = float(i), col = floor((y + 3.) * (26. + 17. * k)), r = h21(vec2(col, 5. + k));
		float yy = fract((y + 3.) * (26. + 17. * k)) - .5;
		float t = fract(x * (.32 + .2 * r) - uT * (.5 + .9 * r) + r * 9.);
		float raya = smoothstep(.0, .004, t) * smoothstep(.018 + .02 * r, .004, t) * step(.84, r);
		c += vec3(.55, .70, .95) * raya * exp(-yy * yy * 160.) * uVel * (.12 + .16 * k * r);
	}

	// estela de humo
	if (uEstela > .001 && x > .1) {
		float xx = x - .1, an = .030 + .15 * xx;
		vec2 q = vec2(y / (an + .02), xx * 3.4 - uT * 1.5);
		float n = fbm(q * vec2(1.1, 1.) + 1.5 * vec2(fbm3(q * .8 + 4.), fbm3(q * .9)));
		float den = smoothstep(1.25, .15, abs(y) / an - (n - .5) * 1.7) * smoothstep(.0, .5, xx) * smoothstep(1.7, .7, xx);
		float som = smoothstep(.25, .75, n);
		vec3 h = mix(vec3(.10, .11, .13), vec3(.40, .42, .46), som) + vec3(1., .46, .14) * .75 * exp(-xx * 3.6) * uFuego;
		c = mix(c, h, den * .82 * uEstela);
	}

	// fuego
	if (uFuego > .001 && x > -.02) {
		float largo = (.10 + .62 * uFuego) * temblor;
		float u = x / largo;
		float n = fbm(vec2(y * 26., x * 7. - uT * 6.5)), n2 = fbm3(vec2(y * 60. + 9., x * 15. - uT * 12.));
		float an = mix(.017, .040, smoothstep(0., .22, u)) * mix(1., .12, smoothstep(.25, 1.05, u));
		an *= .78 + .55 * n;
		float r = abs(y + (n2 - .45) * .016 * smoothstep(.05, .6, u)) / max(an, 1e-4);
		float corte = smoothstep(piso + .01, piso - .03, x);          // no atraviesa el piso
		float fin = smoothstep(1.08, .55, u + (n - .5) * .6) * smoothstep(-.012, .006, x) * corte;
		float cuerpo = smoothstep(1.25, .35, r) * fin;
		float nucleo = smoothstep(.72, .05, r) * smoothstep(.78, .05, u) * fin;
		// los nudos de luz que se forman en el chorro
		nucleo *= .84 + .16 * cos(x * 92. - .6);
		vec3 f = mix(vec3(.95, .22, .04), vec3(1., .58, .18), smoothstep(.0, .8, cuerpo) * smoothstep(1., .1, u));
		c = mix(c, f * 1.12, cuerpo * uFuego);
		c += vec3(1., .88, .66) * nucleo * uFuego * 1.05;
	}

	// humo contra el piso, iluminado por el fuego
	vec2 q = vec2((p.x - uCola.x) / L, (p.y - uPiso) / L);
	if (uHumo > .001 && q.y < .05 && q.y > -.55) {
		vec3 n; float den = humo(q, n) * smoothstep(.045, -.01, q.y);
		if (den > .002) {
			vec2 foco = vec2(0., -max(piso * .5, .05)), a = foco - q;
			float cerca = length(a * vec2(1., 1.15));
			float fr = max(0., dot(n, normalize(vec3(a / (cerca + 1e-3), .45)))) * .85 + .15;
			float arriba = max(0., dot(n, normalize(vec3(-.35, -.80, .50))));
			float tapado = mix(.42, 1., smoothstep(.0, -.13, q.y));      // abajo, contra el piso, llega menos luz
			vec3 h = (vec3(.050, .057, .070) + vec3(.27, .30, .35) * arriba) * tapado;
			h += (vec3(1., .55, .22) * 2.3 * exp(-cerca * 6.5) + vec3(1., .40, .13) * .75 * exp(-cerca * 2.1)) * fr * uFuego * temblor;
			c = mix(c, h, den * .97);
		}
	}
	// reflejo del fuego en el piso
	if (q.y > 0.) c += vec3(1., .42, .12) * .55 * uFuego * smoothstep(0., .035, q.y) * exp(-q.x * q.x * 7. - q.y * 8.) * smoothstep(1., .0, piso);

	// resplandor general
	float g = length(vec2(y, min(x - .10, 0.) + max(x - .30, 0.)));
	c += vec3(1., .44, .13) * uFuego * temblor * (.34 * exp(-g * 11.) + .10 * exp(-g * 3.4));

	// chispas
	if (uFuego > .01) for (int i = 0; i < 2; i++) {
		float k = float(i); vec2 e = vec2(y * (17. + 9. * k), x * (7. + 3. * k) - uT * (2.6 + k));
		vec2 id = floor(e); float r = h21(id + k * 31.);
		vec2 o = fract(e) - vec2(.2 + .6 * r, .2 + .6 * fract(r * 17.));
		float cono = smoothstep(.10 + .42 * max(x, 0.), .0, abs(y)) * smoothstep(.02, .2, x) * smoothstep(1.5, .5, x) * step(x, piso);
		c += vec3(1., .60, .22) * step(.80, r) * exp(-dot(o * vec2(1., .45), o * vec2(1., .45)) * 420.) * cono * uFuego * 1.4;
	}

	c = 1. - exp(-c * 1.35);                            // los brillos no se queman de golpe
	c += (h21(gl_FragCoord.xy + fract(uT) * 60.) - .5) / 255. * step(.004, c.b + c.r);   // evita bandas en los degradados
	color = vec4(max(c, 0.), 1.);
}`;

export interface EstadoFuego {
	cola: [number, number]; punta: [number, number];
	fuego: number; humo: number; estela: number; vel: number; luz: number; piso: number;
}

export function createFuego(canvas: HTMLCanvasElement) {
	const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
	if (!gl) return null;
	const prog = gl.createProgram()!;
	for (const [tipo, codigo] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
		const s = gl.createShader(tipo)!;
		gl.shaderSource(s, codigo); gl.compileShader(s); gl.attachShader(prog, s);
	}
	gl.linkProgram(prog);
	if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('El fuego no arrancó.', gl.getProgramInfoLog(prog)); return null; }
	gl.useProgram(prog);
	gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
	const a = gl.getAttribLocation(prog, 'a');
	gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
	const U: Record<string, WebGLUniformLocation | null> = {};
	for (const n of ['uRes', 'uCuadro', 'uCola', 'uPunta', 'uT', 'uFuego', 'uHumo', 'uEstela', 'uVel', 'uLuz', 'uPiso']) U[n] = gl.getUniformLocation(prog, n);

	// Si la placa no da abasto, baja sola la resolución del humo.
	let calidad = 1, lentos = 0;
	return {
		dibujar(e: EstadoFuego, t: number, vw: number, vh: number, dt: number) {
			if (dt > 0.03) { if (++lentos > 24 && calidad > 0.45) { calidad *= 0.75; lentos = 0; } } else lentos = Math.max(0, lentos - 1);
			const esc = Math.min(1, Math.sqrt(900000 / (vw * vh))) * calidad;
			const w = Math.round(vw * esc), h = Math.round(vh * esc);
			if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
			gl.viewport(0, 0, w, h);
			gl.uniform2f(U.uRes, w, h); gl.uniform2f(U.uCuadro, vw, vh);
			gl.uniform2f(U.uCola, ...e.cola); gl.uniform2f(U.uPunta, ...e.punta);
			gl.uniform1f(U.uT, t % 600);
			gl.uniform1f(U.uFuego, e.fuego); gl.uniform1f(U.uHumo, e.humo); gl.uniform1f(U.uEstela, e.estela);
			gl.uniform1f(U.uVel, e.vel); gl.uniform1f(U.uLuz, e.luz); gl.uniform1f(U.uPiso, e.piso);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		},
	};
}
