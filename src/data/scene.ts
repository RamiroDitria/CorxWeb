/* ---------------------------------------------------------------------------
   Geometría y guion de la animación del cohete.

   Todo está expresado en el sistema de coordenadas del video: 1280 x 720, el
   mismo de los dos clips. Así la costura entre la parada 2 (frame 210) y el
   despiece es exacta: las dos capas usan la misma transformación de escena.

   Los números de `assembled` y `scale` NO son a ojo: salen de ajustar cada
   pieza recortada contra el frame 210 por correlación cruzada normalizada.
   En el frame 210 el cohete va de x=288 a x=991 con el eje en y=362.
   --------------------------------------------------------------------------- */

export const SCENE = { w: 1280, h: 720 } as const;

/** Escala de las piezas del frame 240 para que calcen con el frame 210. */
export const PART_SCALE = 0.846;

/** Recuadro que la cámara debe mostrar en el despiece abierto. */
export const CONTENT_BOX = { x: 95, y: 126, w: 1090, h: 356 } as const;

/** Encuadre del cohete armado, igual al frame 210. */
export const SEAM_BOX = { x: 288, y: 304, w: 704, h: 112 } as const;

export type PartId =
	| 'motor' | 'aletas' | 'tubo-intermedio' | 'tubo-bandera'
	| 'paracaidas' | 'plaqueta' | 'tubo-corx' | 'ojiva';

export interface Part {
	id: PartId;
	/** Nombre que se muestra en el cuadro final. */
	name: string;
	/** Tamaño natural del recorte, en píxeles del frame 240. */
	nw: number;
	nh: number;
	/** Posición del cohete armado (esquina sup. izq.), en coordenadas de escena. */
	ax: number;
	ay: number;
	/** Posición en el cuadro final del despiece. */
	fx: number;
	fy: number;
	/** Paso (1..6) en el que se mueve esta pieza. */
	step: number;
	/** Va escondida adentro del cohete y aparece al salir. */
	internal?: boolean;
	/** Lado al que sale su nombre en el cuadro final. */
	labelSide: 'below' | 'above';
}

/* Orden de pintado, de atrás hacia adelante. Los internos van detrás de los
   tubos; el resto sale de probar las 120 permutaciones contra el frame 210
   (la que menos diferencia deja: aletas, ojiva, tubo-corx, intermedio, bandera). */
export const PARTS: Part[] = [
	{ id: 'motor',           name: 'Motor con tobera',      nw: 137, nh: 38,  ax: 330,    ay: 346,   fx: 171.5,  fy: 267.9, step: 5, internal: true, labelSide: 'above' },
	{ id: 'paracaidas',      name: 'Paracaídas y cordones', nw: 149, nh: 77,  ax: 640,    ay: 329.5, fx: 581.2,  fy: 234.9, step: 3, internal: true, labelSide: 'above' },
	{ id: 'plaqueta',        name: 'Plaqueta',              nw: 131, nh: 46,  ax: 745,    ay: 342.6, fx: 834.1,  fy: 261.1, step: 2, internal: true, labelSide: 'above' },
	{ id: 'aletas',          name: 'Aletas y tubo UTN FRC', nw: 270, nh: 134, ax: 283,    ay: 304,   fx: 115.2,  fy: 305.3, step: 6, labelSide: 'below' },
	{ id: 'ojiva',           name: 'Ojiva',                 nw: 110, nh: 52,  ax: 902,    ay: 341,   fx: 1071.8, fy: 340.0, step: 1, labelSide: 'below' },
	{ id: 'tubo-intermedio', name: 'Tubo intermedio',       nw: 139, nh: 54,  ax: 492,    ay: 340,   fx: 403.6,  fy: 339.2, step: 4, labelSide: 'below' },
	{ id: 'tubo-bandera',    name: 'Tubo con bandera',      nw: 149, nh: 54,  ax: 600,    ay: 339,   fx: 581.2,  fy: 339.2, step: 4, labelSide: 'below' },
	// Va último: el tubo de la bandera se le monta encima y le tapaba la "C".
	{ id: 'tubo-corx',       name: 'Tubo CORX',             nw: 289, nh: 54,  ax: 678,    ay: 339,   fx: 767.3,  fy: 339.2, step: 2, labelSide: 'below' },
];

/** Marcas sueltas del cuadro final que no son una pieza entera. */
export const EXTRA_LABELS = [
	// La tobera es el extremo angosto de la pieza del motor.
	{ id: 'tobera', name: 'Tobera', of: 'motor' as PartId, at: 0.12, row: 1, side: 'above' as const },
];

export interface Step {
	n: number;
	title: string;
	/** Nombre corto para la fila de pasos. */
	tab: string;
	/** Cuánto scroll ocupa el paso, en alturas de viewport. */
	scroll: number;
	/** Acercamiento de cámara durante el paso (1 = encuadre completo). */
	zoom?: number;
}

/* Los seis pasos del despiece, con títulos cortos: se leen de un vistazo. */
export const STEPS: Step[] = [
	{ n: 1, title: 'La ojiva',      tab: 'Ojiva',      scroll: 0.7 },
	{ n: 2, title: 'La plaqueta',   tab: 'Plaqueta',   scroll: 1.0, zoom: 2.6 },
	{ n: 3, title: 'El paracaídas', tab: 'Paracaídas', scroll: 0.7 },
	{ n: 4, title: 'Los tubos',     tab: 'Tubos',      scroll: 0.7 },
	{ n: 5, title: 'El motor',      tab: 'Motor',      scroll: 0.7 },
	{ n: 6, title: 'Las ocho piezas', tab: 'Completo', scroll: 1.0 },
];

/** Costura con la parada 2 y cuánto queda quieto el cuadro final. */
export const DESPIECE_TIMING = { splice: 0.3, hold: 0.4 } as const;

/* Paradas del engine. Cada `still` es un frame real del video. Los textos de
   cada parada todavía no llegaron. */
export interface Parada {
	id: string;
	/** El título, ya partido en renglones: el corte es parte del diseño. */
	lineas: string[];
	/** Bajada. Con `null`, en desarrollo aparece un aviso y en el build nada. */
	body: string | null;
	still: string;
	stillMobile: string;
	/** Dónde va el texto para no tapar el cohete. */
	textPos: 'izq' | 'der';
	/** Sólo para `der`: a qué parte del cuadro hay que correr la capa.
	 *  Son los extremos del cohete en coordenadas de escena, medidos sobre los
	 *  cuadros 159 a 173 del video. */
	corre?: { x0: number; x1: number };
}

export const PARADAS: Parada[] = [
	{
		id: 'logros', lineas: ['Objetivos', 'alcanzados'], body: null,
		still: '/rocket/still/parada-0.webp', stillMobile: '/rocket/still/parada-0-m.webp',
		textPos: 'izq',
	},
	{
		id: 'metas', lineas: ['Nuestras', 'metas'], body: null,
		still: '/rocket/still/parada-1.webp', stillMobile: '/rocket/still/parada-1-m.webp',
		textPos: 'izq',
	},
	{
		// El cohete a unos 45°, ya sobre negro. En el cuadro 166 el eje está a
		// 44,1° de la vertical y el fondo es negro puro: el 100 % de los píxeles
		// del borde del cuadro está en 0, así que correr la capa no descubre nada.
		id: 'cohete', lineas: ['Este es', 'nuestro', 'cohete'],
		body: 'Lo diseñamos y construimos estudiantes de la UTN Facultad Regional Córdoba.',
		still: '/rocket/still/parada-cohete.webp', stillMobile: '/rocket/still/parada-cohete-m.webp',
		textPos: 'der',
		corre: { x0: 351, x1: 908 },
	},
	{
		id: 'objetivos-2027', lineas: ['Objetivos', '2027'], body: null,
		still: '/rocket/still/parada-2.webp', stillMobile: '/rocket/still/parada-2-m.webp',
		textPos: 'izq',
	},
];

/** Lo primero que se lee. */
export const HERO = { lineas: ['Un cohete', 'hecho en', 'Córdoba'] } as const;

/** El fundido entre la toma del cielo y la del fondo negro viene grabado en el
 *  video y muestra dos cohetes de distinto largo a la vez (cuadros 117 a 140).
 *  Se tapa con un corte a negro: la imagen queda en `a`, se apaga, salta a `b`
 *  y se vuelve a prender. */
export const CORTE = { a: 115, b: 142, desde: 112, negro: 120, hasta: 124, fin: 138 } as const;

/** El cohete que gira sobre su eje. Entra detrás del corte a negro, gira solo
 *  durante la parada inclinada y le devuelve el lugar al video cuando ya se
 *  está acostando. Las posiciones son cola y punta (x, y, x, y) medidas sobre
 *  el video cada tres cuadros, en `ancho`, y sobre la secuencia, en `vertical`. */
export const GIRO = {
	piel: '/rocket/parts/piel.webp',
	/** Radianes por segundo cuando gira solo. */
	velocidad: 0.6,
	/** Desde acá deja de girar y busca la posición del video. */
	frena: 169.5, derecho: 177.5,
	/** Fundido con el video. */
	sale: 178, fuera: 184,
	desde: 142, paso: 3,
	ancho: [
		[615.6, 554.3, 672.4, 99.2],
		[602.4, 562.6, 687.2, 96.8],
		[586.1, 571.5, 704.5, 94.6],
		[566.5, 579.2, 724.7, 93.8],
		[544.0, 584.2, 747.5, 95.4],
		[519.1, 585.7, 772.5, 100.0],
		[492.6, 583.3, 798.9, 108.0],
		[465.2, 576.7, 825.8, 119.5],
		[438.0, 566.2, 852.4, 134.2],
		[411.8, 552.2, 877.8, 152.0],
		[387.6, 535.4, 901.0, 172.1],
		[365.9, 516.5, 921.4, 194.0],
		[347.5, 496.4, 938.5, 216.9],
		[332.4, 475.9, 952.2, 240.0],
		[320.6, 455.8, 962.8, 262.3],
		[311.5, 436.9, 971.0, 282.9],
		[304.2, 419.7, 978.1, 301.0],
	],
	vertical: [
		[202.0, 554.1, 202.0, 96.0],
		[202.0, 566.2, 202.0, 100.5],
		[202.0, 574.2, 202.0, 102.6],
		[202.0, 579.2, 202.0, 102.7],
		[202.0, 582.6, 202.0, 101.1],
		[202.0, 585.1, 202.0, 98.1],
		[202.0, 587.6, 202.0, 94.0],
		[202.0, 590.6, 202.0, 89.2],
		[202.0, 594.6, 202.0, 83.9],
		[202.0, 599.7, 202.0, 78.6],
		[200.4, 606.4, 197.7, 72.7],
		[193.3, 614.0, 191.2, 67.0],
		[188.7, 621.0, 190.0, 65.0],
		[186.9, 628.0, 188.5, 64.0],
		[187.2, 635.0, 184.9, 63.0],
		[185.4, 640.0, 184.4, 63.0],
		[184.1, 644.0, 185.2, 62.0],
	],
};

/** El lanzamiento, dibujado en vivo sobre negro: no hay video ni campo.
 *
 *  Cada pose es [cuadro, cola x, cola y, punta x, punta y]. De 142 a 190 manda
 *  la tabla de `GIRO`; la última pose es la del cohete armado del despiece. El
 *  resto son momentos del recorrido, en los mismos cuadros que las paradas. */
export const VUELO = {
	ancho: [
		[0, 742, 622, 742, 92], [15, 742, 622, 742, 92],
		[34, 742, 560, 742, 62], [62, 742, 420, 742, 62],
		[98, 742, 424, 742, 66], [112, 742, 416, 742, 66],
	],
	vertical: [
		[0, 202, 634, 202, 84], [15, 202, 634, 202, 84],
		[34, 202, 560, 202, 74], [62, 202, 430, 202, 66],
		[98, 202, 430, 202, 66], [112, 202, 424, 202, 66],
	],
	finAncho: [292.5, 363, 992.5, 363],
	finVertical: [205, 654.8, 205, 60.2],
	/** Cuadros: [empieza, termina] de cada cosa. */
	enciende: [10, 17], apaga: [119, 137],
	humo: [12, 33], piso: [22, 74],
	rayas: [36, 70], rayasFin: [112, 142],
	/** Se apoya en la imagen del cohete armado y sigue el despiece. */
	frena: 189, derecho: 200, relevo: [203.5, 207.5],
} as const;

/** Tramos de video entre paradas. Ya no se usan: quedan como respaldo para los
 *  navegadores sin WebGL2. Comparten el frame de unión con la parada. */
export const CONNECTORS = [
	// En táctil no se usa video: va la secuencia de /rocket/seq sobre canvas.
	// `fromSrc`/`toSrc`: qué tramo del master cubre cada archivo, en frames de 24 fps.
	// `frames` sale de ffprobe sobre el archivo ya interpolado, no de una cuenta:
	// minterpolate no devuelve exactamente el doble.
	{ src: '/rocket/video/tramo-1.mp4', frames: 213, fromSrc: 0,   toSrc: 107 },
	{ src: '/rocket/video/tramo-2.mp4', frames: 203, fromSrc: 107, toSrc: 209 },
];

/** Alturas de scroll, en viewports.
 *
 *  El video ya no se congela en las paradas: una sola curva continua recorre
 *  los dos tramos y durante cada texto baja a cámara lenta en vez de frenar.
 *  `framesPorParada` es cuánto avanza el cohete mientras se lee un texto. */
export const TIMING = {
	/** Apertura: el cohete solo sobre negro; al bajar aparece el paisaje. */
	intro: 1.2,
	parada: 1.0,
	/* Un largo por cada corrida entre paradas. No son parejos: están resueltos
	   para que cada parada caiga en el cuadro que se quiere, con la velocidad
	   que reparte `buildAdvanceCurve`. Con estos tres largos las paradas caen
	   en los cuadros 0–12, 98–111, 159–172 y 197–209, o sea que las tres que ya
	   existían quedan en el mismo cuadro que antes y la nueva queda centrada en
	   el 166, el de los 44°. Si se tocan, hay que volver a resolverlos. */
	conns: [2.68, 1.54, 0.78],
	crossfade: 0.06,
	framesPorParada: 13,
} as const;

/** Frames del despegue: 1 a 210 del master, a 24 fps.
 *
 *  Se probó interpolar a 48 fps con minterpolate (mci, y también obmc+epzs y
 *  aobmc+umh). En las tres zonas los cuadros inventados salen entre un 23 % y
 *  un 40 % menos nítidos que los reales y quedan muy cerca de una mezcla de
 *  los vecinos, o sea que la estimación de movimiento falla y promedia. Eso
 *  daría un pulso nítido/blando en cuadros alternos, peor que el original. */
export const LAUNCH = { fps: 48, srcFps: 24, frames: 210 } as const;

/* Encuadre del clip de celular: los frames 9:16 se generaron rotando el cohete
   para que quede vertical. En el frame 210 el eje de escena (640, 359.5) cae
   en el centro del recuadro 404x720 y la escala vale 0.85. El despiece usa
   exactamente esto para que la costura también cierre en el celular. */
export const MOBILE_FRAME = { w: 404, h: 720, anchorX: 640, anchorY: 359.5, scale: 0.85 } as const;
