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
	/** Texto de apoyo. Los puntos 4.2 a 4.4 de pautas.md no llegaron. */
	body: string | null;
	/** Cuánto scroll ocupa el paso, en alturas de viewport. */
	scroll: number;
	/** Acercamiento de cámara durante el paso (1 = encuadre completo). */
	zoom?: number;
}

/* Los títulos son los seis pasos que enumera pautas.md. El texto de apoyo de
   cada paso venía de los puntos 4.2 a 4.4, que no están en el archivo. */
export const STEPS: Step[] = [
	{ n: 1, title: 'Se separa la ojiva',                         body: null, scroll: 0.6 },
	{ n: 2, title: 'Se corre el tubo CORX y aparece la plaqueta', body: null, scroll: 1.0, zoom: 2.6 },
	{ n: 3, title: 'Sale el paracaídas',                          body: null, scroll: 0.6 },
	{ n: 4, title: 'Se separan el tubo con la bandera y el intermedio', body: null, scroll: 0.6 },
	{ n: 5, title: 'El motor sale por atrás de las aletas',       body: null, scroll: 0.6 },
	{ n: 6, title: 'Las ocho piezas del CORX',                    body: null, scroll: 1.0 },
];

/** Costura con la parada 2 y cuánto queda quieto el cuadro final. */
export const DESPIECE_TIMING = { splice: 0.3, hold: 0.4 } as const;

/* Paradas del engine. Cada `still` es un frame real del video. Los textos de
   cada parada todavía no llegaron. */
export interface Parada {
	id: string;
	label: string;
	title: string;
	body: string | null;
	still: string;
	stillMobile: string;
	/** Dónde va el texto para no tapar el cohete. */
	textPos: 'side' | 'below';
}

export const PARADAS: Parada[] = [
	{
		id: 'logros', label: 'Logros', title: 'Objetivos alcanzados', body: null,
		still: '/rocket/still/parada-0.webp', stillMobile: '/rocket/still/parada-0-m.webp',
		textPos: 'side',
	},
	{
		id: 'metas', label: 'Metas', title: 'Nuestras metas', body: null,
		still: '/rocket/still/parada-1.webp', stillMobile: '/rocket/still/parada-1-m.webp',
		textPos: 'side',
	},
	{
		id: 'objetivos-2027', label: '2027', title: 'Objetivos 2027', body: null,
		still: '/rocket/still/parada-2.webp', stillMobile: '/rocket/still/parada-2-m.webp',
		textPos: 'below',
	},
];

/** Tramos de video entre paradas. Comparten el frame de unión con la parada. */
export const CONNECTORS = [
	// `fromSrc`/`toSrc`: qué tramo del master cubre cada archivo, en frames de 24 fps.
	// `frames` sale de ffprobe sobre el archivo ya interpolado, no de una cuenta:
	// minterpolate no devuelve exactamente el doble.
	{ src: '/rocket/video/tramo-1.mp4', srcMobile: '/rocket/video/tramo-1-m.mp4', frames: 213, fromSrc: 0,   toSrc: 107 },
	{ src: '/rocket/video/tramo-2.mp4', srcMobile: '/rocket/video/tramo-2-m.mp4', frames: 203, fromSrc: 107, toSrc: 209 },
];

/** Alturas de scroll, en viewports.
 *
 *  El video ya no se congela en las paradas: una sola curva continua recorre
 *  los dos tramos y durante cada texto baja a cámara lenta en vez de frenar.
 *  `framesPorParada` es cuánto avanza el cohete mientras se lee un texto. */
export const TIMING = {
	intro: 0.9,
	parada: 1.0,
	conn: 2.5,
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
