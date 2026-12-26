Montá la landing de CORX en este proyecto con la skill scroll-world, PERO los videos ya están generados. No generes nada: ni stills, ni clips, ni conectores. No llames a Higgsfield, Codex ni a ningún modelo de imagen o video, y no gastes créditos. Del Step 0 comprobá solo ffmpeg/ffprobe. Salteá los Steps 2 a 5. Del Step 6 hacé solo los encodes y recortes con ffmpeg que pido acá. Hacé completos los Steps 7 y 8.

Si la skill scroll-world no está instalada, no la instales: decímelo y hacé lo mismo con una sección sticky y el scroll controlando el video.

Leé pautas.md completo antes de empezar. Ahí están las secciones, los textos y las reglas. Si algo técnico de la animación se contradice, vale este prompt. Mirá qué stack usa el proyecto y respetalo. Si ya hay una animación del cohete, reutilizá lo que sirva y borrá lo que quede sin uso, solo si nada más lo importa.

## Dirección de arte
- Paleta: fondo #000, texto blanco, celeste de la bandera como apoyo y rojo del paracaídas solo como acento.
- Tipografía: Chakra Petch para títulos, porque se parece a las letras CORX del cohete, y Barlow para el texto. Servidas en local y recortadas a latín. Es una excepción a la lista de fuentes de la skill que pido expresamente.
- Movimiento: suave y preciso, estilo Apple. Nada rebota. Curva cubic-bezier(0.32, 0.72, 0, 1).
- Tema oscuro, sin partículas ni efectos de adorno.

## Intake
- Quiénes: equipo interdisciplinario de estudiantes de ingeniería de la UTN FRC, Córdoba, Argentina.
- Objetivo: que nos conozcan y conozcan el proyecto. No pedimos sponsors de forma directa y esa palabra no aparece en la web.
- Acción principal: conocer el cohete. Acción secundaria, al final: escribir a corxcohetes@gmail.com.
- Público: estudiantes, instituciones y empresas que quieran conocernos.
- Tono: cercano, claro y con orgullo por lo que hacemos.
- Prioridad móvil: sí.

## Videos que ya existen (videos/)
Los dos son H.264, 1280x720, 24 fps, 240 frames y tienen audio.
- videoDespliegue.mp4: despegue, sube entre las nubes, el fondo pasa a negro y el cohete gira hasta quedar horizontal. Usá los frames 1 a 210; después queda quieto.
- videoDesarmeCoheteFondoNegro.mp4: NO lo reproduzcas. Tiene errores: frames 65-80, la punta se duplica; 100-125, se fusionan dos tubos; 144-170, el motor entra desde afuera del cuadro. Usá solo el frame 240.

## Encodes
- Cortá el despegue en dos tramos que compartan el frame de unión: tramo-1 = frames 1 a 108, tramo-2 = frames 108 a 210.
- H.264, sin audio, keyframe cada 6 frames, yuv420p, faststart. No agrandes la resolución original.
- Versión celular 9:16 de los dos tramos, recortada al centro. En tramo-2 el cohete gira y se saldría del recorte, así que compensá la rotación para que quede siempre vertical, con la punta hacia arriba y entero en cuadro. Ángulo del cohete respecto de la horizontal, por frame: 144=81°, 150=74°, 156=65°, 162=54°, 168=43°, 174=32°, 180=23°, 186=14°, 192=8°, 198=3°, 204=0°. Interpolá entre esos valores. El fondo ya es negro desde el frame 150, así que rellená con negro.
- Peso total de la animación, con las piezas incluidas: hasta 8 MB en escritorio y 3 MB en celular.

## Cómo cablearlo en el engine
Los clips son tramos ENTRE paradas. El texto de cada parada se lee con la imagen quieta, no a mitad de tramo.

Antes del engine va la intro de pautas.md: fondo negro, aparece CORX letra por letra y debajo, más chico, UTN FRC. Es el único h1 de la página. Al scrollear se funde con el primer frame.

- sections, 3 paradas sin `clip`. Su `still` es un frame real del video, extraído a webp:
  0. id `logros`, frame 1, cohete en la rampa: "Objetivos alcanzados"
  1. id `metas`, frame 108, cohete en vuelo: "Nuestras metas"
  2. id `objetivos-2027`, frame 210, cohete horizontal sobre negro: "Objetivos 2027"
- connectors: tramo-1 entre las paradas 0 y 1, tramo-2 entre la 1 y la 2. connectorsMobile: las versiones 9:16.
- crossfade ~0.06, connScroll ~1.4, paradas ~0.9.
- nav: false, atmosphere: false, sin brand ni topcta del engine. El menú es el de pautas.md.
- Mapeá los colores y fuentes del engine a los del proyecto.
- El texto nunca tapa el cohete: va al costado cuando está vertical y debajo cuando está horizontal.

## Despiece
Va en un componente propio, sticky, inmediatamente después del engine. Se hace con piezas recortadas, no con video.

Recortá las piezas del frame 240 del segundo clip como webp con transparencia. Posiciones aproximadas (x, y, ancho, alto):
- motor con tobera: 206, 305, 131, 31
- aletas y tubo UTN: 80, 315, 263, 128
- tubo intermedio: 358, 359, 131, 47
- tubo con bandera: 503, 359, 142, 47
- paracaídas con cordones: 645, 346, 142, 71
- plaqueta: 803, 301, 124, 39
- tubo CORX: 802, 359, 283, 46
- ojiva: 1099, 359, 104, 46

En la pieza de las aletas, reemplazá el logo UTN y el texto chico por "UTN FRC" en negro, sans-serif bold.

Costura: el cohete armado con las piezas tiene que coincidir en escala y posición con el frame 210, donde va de x=288 a x=991 con centro en y=362. Hacé un fundido corto para que no se note el cambio.

Pasos, con los textos de los puntos 4.2 a 4.4 de pautas.md:
1. Se separa la ojiva.
2. Se corre el tubo CORX y aparece la plaqueta. La cámara se acerca, dura más scroll y los íconos salen de a uno.
3. Sale el paracaídas.
4. Se separan el tubo con la bandera y el intermedio.
5. El motor sale por atrás de las aletas y se ve la tobera.
6. Cuadro final: todas las piezas quietas y alineadas, y las flechas en SVG se dibujan de a una hacia su nombre. Queda visible un tramo antes de seguir.

Las piezas se mueven en línea recta, sin deformarse, y al subir el scroll se vuelven a armar. En celular, el cohete va vertical y los nombres al costado.

## Resto de la página
Debajo van solo Quiénes somos y Contacto, según pautas.md. Comprobá que los enlaces del menú lleven al lugar correcto y que ninguna librería de scroll se pelee con el suavizado del engine.

Con prefers-reduced-motion: solo imágenes fijas, incluido el cuadro final con sus nombres.

## Reglas
- No inventes logros, metas, sensores, nombres ni cifras. Lo que falte queda como "A completar".
- Aclará al pie, en letra chica, que la animación es una recreación digital.

## QA (Step 8)
- Usá los comandos propios del proyecto para levantar el servidor, y apagalo al terminar.
- Probá con Playwright o agent-browser, nunca con mi Chrome.
- Capturá justo antes y justo después de cada costura: intro → parada 0, parada 0 → tramo-1, tramo-1 → parada 1, parada 1 → tramo-2, tramo-2 → parada 2 y parada 2 → despiece. Compará la composición y corregí los saltos.
- Capturá los 6 pasos del despiece. En el último, verificá que cada flecha salga de su pieza y que ningún texto se superponga.
- Consola sin errores, video.seekable.end(0) > 0 y currentTime siguiendo al scroll.
- Escritorio 1440x900, celular 390x844 y reduced-motion.
- Build sin errores.
- Al final pasame el peso total, las capturas principales y la lista de lo que falta completar.