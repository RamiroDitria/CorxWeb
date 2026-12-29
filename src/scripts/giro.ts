/* ---------------------------------------------------------------------------
   El cohete que gira sobre su eje.

   No hay modelo 3D ni librería: el cohete es un tubo, una ojiva y tres aletas,
   y eso se resuelve con cuentas para cada píxel dentro de un shader. La "piel"
   (/rocket/parts/piel.webp) es el dibujo del tubo desenrollado: a lo ancho va
   de la cola a la punta, a lo alto da toda la vuelta.

   Recibe dónde están la cola y la punta en la pantalla y lo dibuja a la
   resolución real del monitor: no hay video que se pixele.
   --------------------------------------------------------------------------- */

type P2 = [number, number];
export interface Pose { cola: P2; punta: P2 }

/** Dónde se corta el cohete en el despiece, de la cola (0) a la punta (1). */
export const CORTES = [0, .314, .4465, .597, .8985, 1] as const;

const VERT = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;

const FRAG = `#version 300 es
precision highp float;
out vec4 color;
uniform vec2 uRes;      // tamaño del canvas en píxeles
uniform vec2 uCuadro;   // tamaño del cuadro (1280x720 o 404x720)
uniform vec2 uCola, uPunta;
uniform float uGiro;    // radianes
uniform vec3 uAletas;   // ángulo de cada aleta con el giro en cero
uniform sampler2D uPiel;
uniform float uPiso;    // altura del piso brillante, en px
uniform float uCalor;   // luz del fuego sobre la cola
uniform int uMuestras;   // por píxel: en pantallas densas alcanza con menos
uniform float uSep[5];   // cuánto se corrió cada pieza por el eje, en largos de cohete

const float PI = 3.14159265;
const float R = .0279;          // radio del tubo, con el largo total = 1
const float RT = R * 3.05;      // hasta dónde llega la aleta
const float OJ = .892;          // dónde empieza la ojiva
const vec3 LUZ = normalize(vec3(.12, .74, .66));   // eje, arriba, hacia la cámara

float radio(float s) {
	if (s < OJ) return R;
	float l = 1. - OJ, x = s - OJ, rho = (R * R + l * l) / (2. * R);
	return max(0., sqrt(max(0., rho * rho - x * x)) + R - rho);
}
float luz(vec3 n) {
	float d = max(0., dot(n, LUZ));
	float relleno = .5 + .5 * n.z;
	return .36 + .27 * relleno + .37 * d;
}

// Color de un punto de la pantalla; w = 0 si no hay cohete.
vec4 punto(vec2 p, float L, vec2 eje, vec2 arr) {
	vec2 q = p - uCola;
	float s = dot(q, eje) / L, y = dot(q, arr) / L;
	if (abs(y) > RT + .003) return vec4(0.);
	// ¿a qué pieza pertenece este punto? Los cortes son rectos.
	const float C[6] = float[6](-.008, .314, .4465, .597, .8985, 1.004);
	bool hay = false; float filo = 1.;
	for (int i = 0; i < 5; i++) {
		float l = s - uSep[i];
		if (l < C[i] || l > C[i + 1]) continue;
		// apenas más oscuro en el filo, sólo cuando la pieza ya está separada
		float da = i > 0 ? mix(1., smoothstep(0., .0035, l - C[i]), smoothstep(0., .01, uSep[i] - uSep[i - 1])) : 1.;
		float db = i < 4 ? mix(1., smoothstep(0., .0035, C[i + 1] - l), smoothstep(0., .01, uSep[i + 1] - uSep[i])) : 1.;
		filo = mix(.80, 1., min(da, db));
		s = l; hay = true; break;
	}
	if (!hay) return vec4(0.);
	float z = -9.; vec3 c = vec3(0.);

	// tubo y ojiva
	float r = radio(s);
	if (s >= 0. && s <= 1. && abs(y) < r) {
		z = sqrt(r * r - y * y);
		float dr = (radio(s + .001) - r) / .001;
		vec3 n = normalize(vec3(-dr, y / r, z / r));
		float f = atan(y, z) - uGiro;
		float t = s - .013 * smoothstep(0., .1, s) * smoothstep(1., .9, s);
		vec2 uv = vec2(t, (PI - f) / (2. * PI));
		// lo que mide un píxel real de la pantalla: con esto la textura sale nítida
		float px = uCuadro.x / uRes.x / L;
		vec3 piel = textureGrad(uPiel, uv, vec2(px, 0.), vec2(0., px / (2. * PI * max(z, r * .16)))).rgb;
		c = piel * luz(n);
		// brillo suave a lo largo del tubo
		c += .05 * pow(max(0., dot(n, normalize(LUZ + vec3(0., 0., 1.)))), 26.);
		// luz de contorno: despega los parches oscuros del fondo negro
		c += vec3(.30, .36, .46) * pow(1. - n.z, 2.5) * (.45 + 1.1 * (1. - dot(piel, vec3(.333))));
		// sombra donde nacen las aletas
		if (s < .16) for (int k = 0; k < 3; k++) {
			float d = abs(mod(atan(y, z) - uAletas[k] - uGiro + PI, 2. * PI) - PI);
			c *= 1. - .30 * exp(-d * 5.) * smoothstep(.15, .11, s);
		}
		c *= mix(.72, 1., smoothstep(0., .006, s)) * filo;
	}

	// aletas: placas finas que pasan por el eje
	if (s >= -.005 && s < .145) {
		float tope = s < .084 ? RT : R + (RT - R) * (.145 - s) / .061;
		const float G = .0015;
		for (int k = 0; k < 3; k++) {
			float a = uAletas[k] + uGiro, sa = sin(a), ca = cos(a);
			sa = abs(sa) < 1e-4 ? 1e-4 : sa; ca = abs(ca) < 1e-4 ? 1e-4 : ca;
			float z1 = (y * ca - G) / sa, z2 = (y * ca + G) / sa;
			float z3 = (R * .9 - y * sa) / ca, z4 = (tope - y * sa) / ca;
			float cara = max(z1, z2), canto = max(z3, z4);
			float hi = min(cara, canto), lo = max(min(z1, z2), min(z3, z4));
			if (hi < lo || hi <= z) continue;
			z = hi;
			vec3 n = cara < canto ? vec3(0., ca, -sa) : vec3(.35, sa, ca);
			if (n.z < 0.) n = -n;
			float rho = y * sa + z * ca;
			c = vec3(.985, .985, .975) * luz(normalize(n)) * mix(.80, 1., smoothstep(R, R * 1.7, rho));
		}
	}
	if (z < -8.) return vec4(0.);
	// el fuego le pega desde atrás a la cola y a las aletas
	float k = uCalor * (.95 * exp(-max(s, 0.) * 9.) + .16 * exp(-max(s, 0.) * 2.6));
	c = c * mix(vec3(1.), vec3(1.02, .70, .43), min(k, 1.)) + vec3(.10, .035, .0) * k;
	return vec4(min(c, 1.), 1.);
}

void main() {
	vec2 esc = uCuadro / uRes;
	vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
	vec2 v = uPunta - uCola; float L = length(v);
	vec2 eje = v / L, arr = vec2(eje.y, -eje.x);
	// afuera de la silueta no hay nada que calcular
	vec2 q = p * esc - uCola;
	float baja = p.y * esc.y - uPiso;
	bool espejo = baja > 0.;
	if (espejo) q.y = uPiso - baja - uCola.y;
	if (abs(dot(q, arr)) > L * RT + 4. || dot(q, eje) < L * min(0., uSep[0]) - 8. || dot(q, eje) > L * (1. + max(0., uSep[4])) + 8.) { color = vec4(0.); return; }
	vec4 t = vec4(0.);
	float N = float(uMuestras);
	for (int i = 0; i < 8; i++) {
		if (i >= uMuestras) break;
		vec2 o = vec2(float(i) + .5, mod(float(i) * 3. + 1.5, N)) / N - .5;
		vec2 w = (p + o) * esc;
		if (espejo) w = vec2(w.x + (o.x * 5.) * baja / L, 2. * uPiso - w.y + o.y * 7. * baja / L * 4.);
		t += punto(w, L, eje, arr);
	}
	color = t / N;                 // con transparencia: atrás van el fuego y el humo
	if (espejo) color *= .30 * exp(-baja / L * 9.);
}`;

const JUNTO = [0, 0, 0, 0, 0];

export function createGiro(canvas: HTMLCanvasElement, src: string, alListo: () => void = () => {}) {
	const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' });
	if (!gl) return null;

	const compilar = (tipo: number, codigo: string) => {
		const s = gl.createShader(tipo)!;
		gl.shaderSource(s, codigo);
		gl.compileShader(s);
		return s;
	};
	const prog = gl.createProgram()!;
	gl.attachShader(prog, compilar(gl.VERTEX_SHADER, VERT));
	gl.attachShader(prog, compilar(gl.FRAGMENT_SHADER, FRAG));
	gl.linkProgram(prog);
	if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
		console.warn('El giro del cohete no arrancó; quedan las imágenes.', gl.getProgramInfoLog(prog));
		return null;
	}
	gl.useProgram(prog);
	gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
	const a = gl.getAttribLocation(prog, 'a');
	gl.enableVertexAttribArray(a);
	gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
	const u = (n: string) => gl.getUniformLocation(prog, n);
	const U = { res: u('uRes'), cuadro: u('uCuadro'), cola: u('uCola'), punta: u('uPunta'), giro: u('uGiro'), aletas: u('uAletas'), piso: u('uPiso'), calor: u('uCalor'), sep: u('uSep'), muestras: u('uMuestras') };

	let listo = false, perdido = false;
	const img = new Image();
	img.onload = () => {
		gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
		gl.generateMipmap(gl.TEXTURE_2D);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
		const af = gl.getExtension('EXT_texture_filter_anisotropic');
		if (af) gl.texParameteri(gl.TEXTURE_2D, af.TEXTURE_MAX_ANISOTROPY_EXT, 8);
		listo = true;
		alListo();
	};
	img.src = src;
	canvas.addEventListener('webglcontextlost', () => { perdido = true; });

	return {
		get listo() { return listo && !perdido; },
		/** `escala`: píxeles reales por cada píxel del cuadro. */
		dibujar(pose: Pose, giro: number, aletas: [number, number, number], cuadro: { w: number; h: number }, escala: number, piso = 1e5, calor = 0, sep: number[] = JUNTO) {
			const w = Math.round(cuadro.w * escala), h = Math.round(cuadro.h * escala);
			if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
			gl.viewport(0, 0, w, h);
			gl.uniform2f(U.res, w, h);
			gl.uniform2f(U.cuadro, cuadro.w, cuadro.h);
			gl.uniform2f(U.cola, ...pose.cola);
			gl.uniform2f(U.punta, ...pose.punta);
			gl.uniform1f(U.giro, giro);
			gl.uniform1f(U.piso, piso);
			gl.uniform1f(U.calor, calor);
			gl.uniform1fv(U.sep, sep);
			gl.uniform1i(U.muestras, escala >= 1.75 ? 4 : 8);
			gl.uniform3f(U.aletas, ...aletas);
			// Sólo se calcula el rectángulo que ocupa el cohete (y su reflejo); el
			// resto de la pantalla queda transparente sin gastar nada.
			const [cx, cy] = pose.cola, dx = pose.punta[0] - cx, dy = pose.punta[1] - cy;
			const L = Math.hypot(dx, dy), a0 = Math.min(0, sep[0]) - 0.02, a1 = 1 + Math.max(0, sep[4]) + 0.02, m = L * 0.09 + 6;
			let x0 = Math.min(cx + dx * a0, cx + dx * a1) - m, x1 = Math.max(cx + dx * a0, cx + dx * a1) + m;
			let y0 = Math.min(cy + dy * a0, cy + dy * a1) - m, y1 = Math.max(cy + dy * a0, cy + dy * a1) + m;
			if (piso < cuadro.h) y1 = cuadro.h;
			x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(cuadro.w, x1); y1 = Math.min(cuadro.h, y1);
			gl.disable(gl.SCISSOR_TEST);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			if (x1 <= x0 || y1 <= y0) return;
			gl.enable(gl.SCISSOR_TEST);
			gl.scissor(Math.floor(x0 * escala), Math.floor(h - y1 * escala), Math.ceil((x1 - x0) * escala) + 1, Math.ceil((y1 - y0) * escala) + 1);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		},
	};
}
