#!/usr/bin/env python3
"""Arma el contorno del cohete y el riel sobre el cuadro 1 del despliegue.

Trabaja por geometría, no por recorte de fondo: los cantos largos —el
izquierdo del fuselaje y el derecho del riel— salen de ajustar una recta a
cientos de filas, y sólo las puntas (ojiva, remate del riel, aletas) se siguen
fila por fila, con el umbral armado contra el fondo local de esa misma fila.
Así la textura de las nubes, que en luma pesa más que la diferencia
cohete/cielo, nunca decide sola.

Antes hay que sacar el cuadro a resolución nativa (no hay ffmpeg en la máquina):

    swift tools/extraer-cuadro.swift videos/videoDespliegue.mp4 pruebas/cuadro-1.png

Después:

    python3 tools/mascara-cuadro1.py

Deja el SVG en src/assets/ y las vistas previas en pruebas/mascara/.
"""

from __future__ import annotations

import base64
import os
import subprocess
import sys

import numpy as np
from PIL import Image

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CUADRO = os.path.join(RAIZ, "pruebas", "cuadro-1.png")
SVG = os.path.join(RAIZ, "src", "assets", "mascara-cuadro1.svg")
PRUEBAS = os.path.join(RAIZ, "pruebas", "mascara")

# Rectas anotadas en ESTADO.md, sólo para comparar contra lo que se mide acá.
RECTA_FUSELAJE_ESTADO = (-0.00983, 627.4)
RECTA_RIEL_ESTADO = (0.00807, 661.9)

BORDE_ADENTRO = 1.0        # px que se corre el contorno hacia adentro
# El suavizado lo da el antialias del borde vectorial: medido en WebKit, la
# transición 10–90 % es de 0,71 px. Un <feGaussianBlur> no sirve: cualquier
# filtro obliga al navegador a rasterizar la máscara aparte y la transición se
# va a 4,15 px, igual con stdDeviation 0,25 que con 0,5.
FUNDIDO = (642.0, 656.0)   # la base se va a negro entre estas dos filas:
                           # arranca justo en el canto de abajo de las aletas,
                           # para taparlo lo menos posible
Y_CIERRE = 658             # hasta dónde baja el contorno (ya en alfa 0)
Y_COLA = 600               # abajo de esta fila el contorno sigue sólo lo medido

# Medidas del CAD, sólo para verificar contra la foto.
CAD_OJIVA = 0.11       # de la eslora
CAD_ALETAS = 0.14      # último tramo
CAD_ENVERGADURA = 2.7  # veces el diámetro del fuselaje


# --------------------------------------------------------------------------
# medición
# --------------------------------------------------------------------------

def luma(ruta: str) -> np.ndarray:
    im = np.asarray(Image.open(ruta).convert("RGB")).astype(np.float64)
    return 0.2126 * im[:, :, 0] + 0.7152 * im[:, :, 1] + 0.0722 * im[:, :, 2]


def cruce(v, a, u):
    """Dónde el perfil v cruza el nivel u, entre las muestras a y a+1.

    Devuelve la posición en índices, con parte decimal. Si el salto entre las
    dos muestras es chico la interpolación no significa nada, así que se queda
    en el punto medio en vez de dispararse.
    """
    d = v[a + 1] - v[a]
    if abs(d) < 1e-6:
        return a + 0.5
    return a + min(1.0, max(0.0, (u - v[a]) / d))


def borde(L, y, x0, lado, busca=9, fuera=(10, 22), dentro=(4, 12), umbral=18):
    """Canto en coordenadas de centro de píxel, con parte decimal.

    Compara el fondo local contra el objeto local y busca dónde cruza la mitad
    entre los dos, yendo de afuera hacia adentro. Al ser local sirve igual con
    cielo claro arriba del horizonte que con pasto oscuro abajo.
    """
    xi = int(round(x0))
    H, W = L.shape
    if not (0 <= y < H) or xi - fuera[1] < 0 or xi + fuera[1] >= W:
        return None
    if lado == "izq":
        f = np.median(L[y, xi - fuera[1]:xi - fuera[0]])
        d = np.median(L[y, xi + dentro[0]:xi + dentro[1]])
        xs = np.arange(xi - busca, xi + busca + 1)
    else:
        f = np.median(L[y, xi + fuera[0]:xi + fuera[1]])
        d = np.median(L[y, xi - dentro[1]:xi - dentro[0]])
        xs = np.arange(xi + busca, xi - busca - 1, -1)
    if abs(f - d) < umbral:
        return None
    mitad = (f + d) / 2.0
    signo = 1.0 if d > f else -1.0
    v = L[y, xs]
    for i in range(len(xs) - 1):
        a, b = v[i], v[i + 1]
        if (a - mitad) * signo < 0 <= (b - mitad) * signo:
            t = (mitad - a) / (b - a)
            return float(xs[i] + t * (xs[i + 1] - xs[i]))
    return None


def ajustar_recta(ys, xs, vueltas=4, corte=2.5):
    """Mínimos cuadrados x = m·y + b, descartando lo que se va de 2,5 sigma."""
    ys = np.asarray(ys, float)
    xs = np.asarray(xs, float)
    vivos = np.ones(len(ys), bool)
    m = b = 0.0
    for _ in range(vueltas):
        m, b = np.polyfit(ys[vivos], xs[vivos], 1)
        r = xs - (m * ys + b)
        s = np.std(r[vivos])
        if s < 1e-9:
            break
        vivos = np.abs(r) < corte * s
    r = xs - (m * ys + b)
    return m, b, float(np.sqrt(np.mean(r[vivos] ** 2))), int(vivos.sum()), len(ys)


def oscuros(L, y, x0, x1, margen=20):
    """Tramos más oscuros que el cielo de los costados (sirve para el riel)."""
    cielo = np.median(np.r_[L[y, x0 - 35:x0 - 5], L[y, x1 + 5:x1 + 35]])
    xs = np.where(L[y, x0:x1] < cielo - margen)[0]
    if len(xs) == 0:
        return None
    return x0 + float(xs[0]) - 0.5, x0 + float(xs[-1]) + 0.5


def ojiva_filas(L, x_riel, y0=62, y1=140, x0=620, margen=13):
    """Cantos de la ojiva fila por fila, hasta que se junta con el riel.

    La ojiva es apenas unos 28 de luma más oscura que el cielo, con nubes que
    varían ±20: el umbral se arma por fila, a mitad de camino entre el cielo de
    los costados y el píxel más oscuro de la franja. La franja termina justo
    antes del riel, que es mucho más oscuro y se llevaría el umbral puesto.
    """
    izq, der, junta = {}, {}, None
    for y in range(y0, y1):
        x1 = int(x_riel(y))
        cielo = np.median(np.r_[L[y, x0 - 26:x0 - 4], L[y, x1 + 42:x1 + 64]])
        v = L[y, x0:x1]
        if cielo - v.min() < margen:
            continue
        u = (cielo + v.min()) / 2.0
        bajo = np.where(v < u)[0]
        i, j = int(bajo[0]), int(bajo[-1])
        izq[y] = x0 + cruce(v, i - 1, u) if i > 0 else float(x0)
        if j >= len(v) - 1:
            # el canto derecho ya se metió abajo del riel
            if junta is None:
                junta = y
        else:
            der[y] = x0 + cruce(v, j, u)
    return izq, der, (junta if junta is not None else y1)


def tramo_del_cohete(alto, eje, salto=12):
    """Del conjunto de píxeles claros de una fila, los que son el cohete.

    Se arranca del tramo que cruza el eje y se suman los que siguen a menos de
    12 px: así entra la aleta de la derecha, que el riel oscuro separa del
    cuerpo, y queda afuera el pasto claro de más allá.
    """
    bl, a, p = [], alto[0], alto[0]
    for x in alto[1:]:
        if x > p + 2:
            bl.append((a, p))
            a = x
        p = x
    bl.append((a, p))
    base = next((k for k, (a, b) in enumerate(bl) if a - 4 <= eje <= b + 4), None)
    if base is None:
        return None, None
    i, j = bl[base]
    for a, b in bl[base + 1:]:
        if a - j > salto:
            break
        j = b
    for a, b in reversed(bl[:base]):
        if i - b > salto:
            break
        i = a
    return int(i), int(j)


def aletas_filas(L, y0=546, y1=660, x0=578, x1=700):
    """Cantos de las aletas y la base: blanco contra pasto, que sí contrasta.

    El trípode y el soporte son gris oscuro, más oscuros que el pasto, así que
    con un umbral por arriba quedan afuera solos, sin tener que recortarlos.
    """
    out, ancla = {}, 640 - x0
    for y in range(y0, y1):
        pasto = np.median(np.r_[L[y, x0 - 40:x0 - 6], L[y, x1 + 6:x1 + 40]])
        v = L[y, x0:x1]
        alto = np.where(v > max(150.0, pasto + 30))[0]
        if len(alto) == 0:
            continue
        # El piso de 150 no se baja: el pasto iluminado llega a 145 y, si el
        # umbral cae, se cuela como si fuera aleta.
        u = max((pasto + np.median(v[alto])) / 2.0, 150.0)
        alto = np.where(v > u)[0]
        if len(alto) == 0:
            continue
        i, j = tramo_del_cohete(alto, ancla)
        if i is None:
            continue
        ancla = (i + j) // 2
        izq = x0 + cruce(v, i - 1, u) if i > 0 else float(x0)
        der = x0 + cruce(v, j, u) if j < len(v) - 1 else float(x1)
        out[y] = (izq, der)
    return out


def medir(L):
    """Todo lo que hace falta para dibujar, más el informe que se imprime."""
    d = {}

    # --- canto izquierdo del fuselaje: recta larga, del hombro a las aletas
    ys, xs = [], []
    for y in range(132, 551):
        x = borde(L, y, RECTA_FUSELAJE_ESTADO[0] * y + RECTA_FUSELAJE_ESTADO[1], "izq")
        if x is not None:
            ys.append(y), xs.append(x)
    d["fuselaje"] = ajustar_recta(ys, xs)
    mf, bf = d["fuselaje"][0], d["fuselaje"][1]

    # --- canto derecho del riel: se corta antes de la aleta de la derecha
    ys, xs = [], []
    for y in list(range(44, 491)) + list(range(505, 576)):
        x = borde(L, y, RECTA_RIEL_ESTADO[0] * y + RECTA_RIEL_ESTADO[1], "der")
        if x is not None:
            ys.append(y), xs.append(x)
    d["riel_der"] = ajustar_recta(ys, xs)
    mr, br = d["riel_der"][0], d["riel_der"][1]

    # --- canto izquierdo del riel: sólo se ve arriba de la ojiva, así que se
    # le impone la inclinación del canto derecho y se ajusta nada más la
    # posición. El riel es una sola pieza rígida.
    desp = [x - mr * y for y in range(42, 64)
            for x in [borde(L, y, 648, "izq", fuera=(6, 16), dentro=(3, 9))] if x is not None]
    bi = float(np.median(desp))
    d["riel_izq"] = (mr, bi, len(desp))

    # --- remate de arriba del riel, fila por fila
    arriba = {}
    for y in range(26, 50):
        t = oscuros(L, y, 638, 674)
        if t:
            arriba[y] = t
    d["riel_arriba"] = arriba
    d["y_riel"] = min(arriba)
    ancho_riel = (mr * 44 + br) - (mr * 44 + bi)
    d["y_riel_entero"] = min((y for y in sorted(arriba)
                              if arriba[y][1] - arriba[y][0] > 0.85 * ancho_riel),
                             default=d["y_riel"])
    # el remate se mide por píxel entero y las rectas por cruce al 50 %:
    # se alinean en la fila donde el riel ya está completo
    y_e = d["y_riel_entero"]
    d["ajuste_arriba"] = ((mr * y_e + bi) - arriba[y_e][0],
                          (mr * y_e + br) - arriba[y_e][1])

    # --- ojiva
    izq_o, der_o, junta = ojiva_filas(L, lambda y: mr * y + bi)
    d["ojiva_izq"], d["ojiva_der"], d["y_junta"] = izq_o, der_o, junta
    d["y_punta"] = min(izq_o)
    d["x_punta"] = (izq_o[d["y_punta"]] + der_o[d["y_punta"]]) / 2.0
    # el hombro: donde la ojiva alcanza al tubo
    d["y_hombro"] = min((y for y in sorted(izq_o) if izq_o[y] <= mf * y + bf + 0.2),
                        default=130)

    # --- junta pintada entre ojiva y tubo: dos líneas oscuras cruzando el
    # tubo. La silueta se junta antes porque una ojiva tangente se acerca al
    # diámetro del tubo de a poco.
    medias = np.array([L[y, 630:651].mean() for y in range(104, 136)])
    d["y_junta_ojiva"] = 104 + int(np.argmin(medias))

    # --- aletas y base
    al = aletas_filas(L)
    d["aletas"] = al
    d["y_base"] = max(al)
    d["y_aletas"] = min((y for y in sorted(al) if al[y][0] < mf * y + bf - 2.0),
                        default=560)

    # --- canto derecho del tubo. El cohete pasa por delante del riel: lo que
    # se ve del riel es sólo lo que asoma a la derecha, así que este canto es
    # el diámetro de verdad y no un tubo tapado a medias. Se busca saliendo
    # desde el eje para no tropezar con las calcomanías oscuras.
    ys, xs = [], []
    for y in range(150, 551):
        if L[y, 632:653].std() > 5 or L[y, 632:653].min() < 150:
            continue  # calcomanía, remache o banda: esa fila no sirve
        v = L[y, 630:670]
        u = np.median(v[:16]) - 50
        for k in range(6, len(v) - 2):
            if v[k] < u and v[k + 1] < u:
                ys.append(y), xs.append(630 + cruce(v, k - 1, u))
                break
    d["cuerpo_der"] = ajustar_recta(ys, xs)
    d["ancho_fuselaje"] = ((d["cuerpo_der"][0] * 350 + d["cuerpo_der"][1])
                           - (mf * 350 + bf))
    return d


# --------------------------------------------------------------------------
# contorno
# --------------------------------------------------------------------------

def contorno(d):
    """Un solo camino cerrado, en sentido horario, en coordenadas del SVG.

    Las medidas están en centro de píxel y el SVG trabaja sobre los bordes del
    píxel, así que todo se corre medio píxel.
    """
    mf, bf = d["fuselaje"][0], d["fuselaje"][1]
    mr, br = d["riel_der"][0], d["riel_der"][1]
    bi = d["riel_izq"][1]
    arriba, aletas = d["riel_arriba"], d["aletas"]
    y_riel, y_entero = d["y_riel"], d["y_riel_entero"]
    aj_i, aj_d = d["ajuste_arriba"]
    y_punta, y_junta = d["y_punta"], d["y_junta"]
    y_hombro, y_aletas, y_base = d["y_hombro"], d["y_aletas"], d["y_base"]

    p = []

    def add(x, y):
        p.append((x + 0.5, y + 0.5))

    def riel_i(y):
        return (arriba[y][0] + aj_i) if y < y_entero and y in arriba else mr * y + bi

    def riel_d(y):
        return (arriba[y][1] + aj_d) if y < y_entero and y in arriba else mr * y + br

    # 1. punta de la ojiva y bajada por su canto derecho
    add(d["x_punta"], y_punta - 0.5)
    for y in range(y_punta, y_junta):
        if y in d["ojiva_der"]:
            add(d["ojiva_der"][y], y)

    # 2. subida por el canto izquierdo del riel hasta el remate
    for y in range(y_junta - 1, y_riel - 1, -1):
        add(riel_i(y), y)

    # 3. cruce del remate y bajada por el canto derecho
    add(riel_d(y_riel), y_riel)
    for y in range(y_riel + 1, y_aletas):
        add(riel_d(y), y)

    # 4. aletas: manda lo medido cuando se sale del riel
    for y in range(y_aletas, y_base + 1):
        add(max(aletas[y][1], mr * y + br), y)

    # 5. cierre de la base, ya con el fundido en cero
    add(max(aletas[y_base][1], mr * y_base + br), Y_CIERRE)
    add(aletas[y_base][0], Y_CIERRE)

    # 6. vuelta por la izquierda: aletas, fuselaje recto y ojiva.
    # Abajo de la cola manda lo medido: estirar hasta la recta del fuselaje
    # mete pasto entre el borde de la aleta y la tobera.
    for y in range(y_base, y_aletas - 1, -1):
        add(aletas[y][0] if y > Y_COLA else min(aletas[y][0], mf * y + bf), y)
    for y in range(y_aletas - 1, y_hombro - 1, -1):
        add(mf * y + bf, y)
    for y in range(y_hombro - 1, y_punta - 1, -1):
        add(max(d["ojiva_izq"][y], mf * y + bf), y)

    return p


def hacia_adentro(p, dist):
    """Corre el contorno hacia adentro por la bisectriz de cada vértice."""
    n = len(p)
    area = sum(p[i][0] * p[(i + 1) % n][1] - p[(i + 1) % n][0] * p[i][1] for i in range(n))
    giro = 1.0 if area > 0 else -1.0  # en SVG la y crece hacia abajo

    def normal(x0, y0, x1, y1):
        dx, dy = x1 - x0, y1 - y0
        L = (dx * dx + dy * dy) ** 0.5
        return None if L < 1e-9 else (-dy / L * giro, dx / L * giro)

    out = []
    for i in range(n):
        ax, ay = p[(i - 1) % n]
        bx, by = p[i]
        cx, cy = p[(i + 1) % n]
        n1 = normal(ax, ay, bx, by)
        n2 = normal(bx, by, cx, cy)
        if n1 is None and n2 is None:
            out.append((bx, by))
            continue
        n1 = n1 or n2
        n2 = n2 or n1
        vx, vy = n1[0] + n2[0], n1[1] + n2[1]
        L = (vx * vx + vy * vy) ** 0.5
        if L < 1e-6:
            out.append((bx, by))
            continue
        vx, vy = vx / L, vy / L
        cos = max(0.34, vx * n1[0] + vy * n1[1])  # topa en 3× en las puntas
        k = dist / cos
        out.append((bx + vx * k, by + vy * k))
    return out


def simplificar(p, tol=0.25):
    """Douglas-Peucker: saca los puntos que no cambian el dibujo."""
    if len(p) < 3:
        return p

    def rec(a, b):
        if b <= a + 1:
            return []
        x0, y0 = p[a]
        x1, y1 = p[b]
        dx, dy = x1 - x0, y1 - y0
        L = (dx * dx + dy * dy) ** 0.5
        peor, idx = -1.0, a
        for i in range(a + 1, b):
            x, y = p[i]
            dist = (abs(dx * (y0 - y) - (x0 - x) * dy) / L if L > 1e-9
                    else ((x - x0) ** 2 + (y - y0) ** 2) ** 0.5)
            if dist > peor:
                peor, idx = dist, i
        return [] if peor <= tol else rec(a, idx) + [idx] + rec(idx, b)

    sys.setrecursionlimit(10000)
    return [p[i] for i in [0] + rec(0, len(p) - 1) + [len(p) - 1]]


def camino(p):
    return ("M" + f"{p[0][0]:.2f} {p[0][1]:.2f}"
            + "".join(f"L{x:.2f} {y:.2f}" for x, y in p[1:]) + "Z")


def escribir_svg(p, ruta):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    y0, y1 = FUNDIDO
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <!-- Contorno del cohete y el riel en el cuadro 1 de videoDespliegue.mp4.
       Lo genera tools/mascara-cuadro1.py a partir del cuadro a 1280x720; no
       editar a mano. Es una máscara, no un dibujo: blanco donde se ve el
       cohete, transparente donde no, y va con mask-image sobre una copia del
       mismo cuadro. El contorno está corrido 1 px hacia adentro y el borde se
       suaviza solo, con el antialias del vector: no lleva filtro, porque un
       feGaussianBlur hace que el navegador rasterice la máscara y el borde se
       ensucia. La base se funde a negro entre y={y0:.0f} e y={y1:.0f} para
       dejar afuera el trípode, el pasto y el horizonte. -->
  <defs>
    <linearGradient id="base" x1="0" y1="{y0:.0f}" x2="0" y2="{y1:.0f}" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#fff" stop-opacity="1"/>
      <stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <path d="{camino(p)}" fill="url(#base)"/>
</svg>
"""
    with open(ruta, "w", encoding="utf-8") as f:
        f.write(svg)
    return len(svg)


# --------------------------------------------------------------------------
# vistas previas, renderizadas con WebKit igual que en la página
# --------------------------------------------------------------------------

def render(nombre, cuerpo, ancho, alto):
    os.makedirs(PRUEBAS, exist_ok=True)
    html = os.path.join(PRUEBAS, f"_{nombre}.html")
    png = os.path.join(PRUEBAS, f"{nombre}.png")
    with open(html, "w", encoding="utf-8") as f:
        f.write(f"""<!doctype html><meta charset="utf-8">
<style>
  html,body{{margin:0;padding:0;background:#000;width:{ancho}px;height:{alto}px;overflow:hidden}}
  .marco{{position:relative;width:{ancho}px;height:{alto}px;overflow:hidden}}
</style>
<div class="marco">{cuerpo}</div>
""")
    r = subprocess.run(["swift", os.path.join(RAIZ, "tools", "render-web.swift"),
                        html, str(ancho), str(alto), png],
                       capture_output=True, text=True, cwd=RAIZ)
    if r.returncode != 0:
        raise SystemExit(f"no se pudo renderizar {nombre}: {r.stderr.strip()}")
    # En pantalla retina la captura sale al doble: se baja al tamaño pedido.
    im = Image.open(png)
    if im.size != (ancho, alto):
        im.convert("RGB").resize((ancho, alto), Image.LANCZOS).save(png)
    os.remove(html)
    return png


def capa(zoom=1.0, dx=0, dy=0, mascara=True):
    """Una copia del cuadro, con o sin máscara, ubicada para el recorte.

    La máscara va como data URI y no como archivo: desde file:// WebKit no le
    deja cargar un SVG de otra carpeta y la imagen desaparece entera. En la
    página va embebida igual, así que la vista previa no se aparta de eso.
    """
    estilo = (f"position:absolute;left:0;top:0;width:1280px;height:720px;"
              f"transform:scale({zoom});transform-origin:0 0;"
              f"margin-left:{-dx * zoom}px;margin-top:{-dy * zoom}px;")
    if mascara:
        with open(SVG, "rb") as f:
            uri = "data:image/svg+xml;base64," + base64.b64encode(f.read()).decode()
        estilo += (f"-webkit-mask:url({uri}) 0 0/1280px 720px no-repeat;"
                   f"mask:url({uri}) 0 0/1280px 720px no-repeat;")
    return f'<img src="../cuadro-1.png" style="{estilo}">'


def vistas(p):
    hechas = [render("01-cohete-sobre-negro", capa(), 1280, 720)]
    for nombre, (x, y, w, h) in {
        "02-punta-200": (614, 24, 70, 120),
        "03-utn-200": (604, 450, 90, 90),
        "04-aletas-200": (574, 540, 120, 125),
    }.items():
        hechas.append(render(nombre, capa(2.0, x, y), w * 2, h * 2))
    trazo = (f'<svg viewBox="0 0 1280 720" width="1280" height="720" '
             f'style="position:absolute;left:0;top:0">'
             f'<path d="{camino(p)}" fill="none" stroke="#ff2d55" stroke-width="1"/></svg>')
    hechas.append(render("05-contorno-sobre-original", capa(mascara=False) + trazo, 1280, 720))
    return hechas


# --------------------------------------------------------------------------

def informe(d, p):
    mf, bf, rf, nf, tf = d["fuselaje"]
    mr, br, rr, nr, tr = d["riel_der"]
    e_mf, e_bf = RECTA_FUSELAJE_ESTADO
    e_mr, e_br = RECTA_RIEL_ESTADO
    print("cantos largos (x = m·y + b, en centro de píxel)")
    print(f"  fuselaje izq  m={mf:+.5f}  b={bf:7.2f}  resid {rf:.2f} px  {nf}/{tf} filas")
    print(f"     ESTADO.md  m={e_mf:+.5f}  b={e_bf:7.2f}   →  y=130: {mf*130+bf:6.2f} vs {e_mf*130+e_bf:6.2f}"
          f"   ·  y=540: {mf*540+bf:6.2f} vs {e_mf*540+e_bf:6.2f}")
    print(f"  riel der      m={mr:+.5f}  b={br:7.2f}  resid {rr:.2f} px  {nr}/{tr} filas")
    print(f"     ESTADO.md  m={e_mr:+.5f}  b={e_br:7.2f}   →  y=130: {mr*130+br:6.2f} vs {e_mr*130+e_br:6.2f}"
          f"   ·  y=540: {mr*540+br:6.2f} vs {e_mr*540+e_br:6.2f}")
    print(f"  riel izq      m={d['riel_izq'][0]:+.5f}  b={d['riel_izq'][1]:7.2f}"
          f"   (inclinación tomada del canto derecho, {d['riel_izq'][2]} filas)")
    mc, bc, rc, nc, tc = d["cuerpo_der"]
    print(f"  tubo der      m={mc:+.5f}  b={bc:7.2f}  resid {rc:.2f} px  {nc}/{tc} filas"
          f"   (el cohete tapa al riel; no entra en el contorno)")

    a = d["riel_arriba"]
    y_punta, y_base, y_aletas = d["y_punta"], d["y_base"], d["y_aletas"]
    largo = y_base - y_punta
    ancho = d["ancho_fuselaje"]
    env_i = min(d["aletas"][y][0] for y in range(y_aletas, y_base + 1))
    env_d = max(d["aletas"][y][1] for y in range(y_aletas, y_base + 1))
    print()
    print("puntas")
    print(f"  remate del riel    y={d['y_riel']}  x={a[d['y_riel']][0]:.1f}–{a[d['y_riel']][1]:.1f}"
          f"   (riel entero desde y={d['y_riel_entero']})")
    print(f"  punta de la ojiva  y={y_punta - 0.5:.1f}  x={d['x_punta']:.1f}")
    print(f"  hombro de la ojiva y={d['y_hombro']}")
    print(f"  junta ojiva/riel   y={d['y_junta']}")
    print(f"  arranque de aletas y={y_aletas}")
    print(f"  final de la base   y={y_base}")
    print()
    print("contra el CAD")
    print(f"  eslora en el cuadro     {largo:.0f} px  (y {y_punta}→{y_base})")
    print(f"  ancho visible fuselaje  {ancho:.1f} px  →  esbeltez {largo/ancho:.1f}:1")
    print(f"  ojiva hasta la junta    {(d['y_junta_ojiva']-y_punta)/largo*100:.1f} %"
          f"   (CAD {CAD_OJIVA*100:.0f} %)  ·  junta pintada en y={d['y_junta_ojiva']}")
    print(f"  ojiva hasta el hombro   {(d['y_hombro']-y_punta)/largo*100:.1f} %"
          f"   (la silueta alcanza el tubo en y={d['y_hombro']})")
    print(f"  módulo de aletas        {(y_base-y_aletas)/largo*100:.1f} %"
          f"   (CAD {CAD_ALETAS*100:.0f} %)")
    print(f"  envergadura             {env_d-env_i:.1f} px  =  {(env_d-env_i)/ancho:.2f}× el fuselaje"
          f"   (CAD {CAD_ENVERGADURA}×)")
    print()
    print(f"contorno: {len(p)} puntos · borde {BORDE_ADENTRO} px adentro"
          f" · fundido y {FUNDIDO[0]:.0f}→{FUNDIDO[1]:.0f}")


def main():
    if not os.path.exists(CUADRO):
        raise SystemExit(f"falta {CUADRO}: sacalo con tools/extraer-cuadro.swift")
    L = luma(CUADRO)
    d = medir(L)
    p = simplificar(hacia_adentro(contorno(d), BORDE_ADENTRO), 0.25)
    informe(d, p)
    n = escribir_svg(p, SVG)
    print(f"\nSVG   {os.path.relpath(SVG, RAIZ)}  ({n/1024:.1f} KB)")
    for ruta in vistas(p):
        print(f"vista {os.path.relpath(ruta, RAIZ)}")


if __name__ == "__main__":
    main()
