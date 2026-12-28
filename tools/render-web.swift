// Saca una captura de un HTML local con WebKit, el mismo motor que después
// muestra la página. Sirve para ver el SVG de máscara tal cual lo va a
// componer el navegador, no una aproximación dibujada aparte.
//
//   swift tools/render-web.swift pruebas/vista.html 1280 720 pruebas/vista.png
//   swift tools/render-web.swift http://localhost:4321/#cohete 390 844 pruebas/celular.png
//
// El ancho y el alto van en px de CSS. En pantalla retina la captura puede
// salir al doble; imprime el tamaño real y el script de Python lo reduce.

import WebKit
import AppKit
import Foundation

let args = CommandLine.arguments
guard args.count >= 5,
      let ancho = Double(args[2]), let alto = Double(args[3]) else {
    FileHandle.standardError.write("uso: render-web.swift <archivo.html> <ancho> <alto> <salida.png>\n".data(using: .utf8)!)
    exit(2)
}

let esWeb = args[1].hasPrefix("http://") || args[1].hasPrefix("https://")
let html = esWeb ? URL(string: args[1])! : URL(fileURLWithPath: args[1]).standardizedFileURL
let salida = URL(fileURLWithPath: args[4])
// Permiso de lectura sobre todo el proyecto: la vista previa toma la imagen
// de pruebas/ y la máscara de src/assets/, que cuelgan de ramas distintas.
let raiz = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)

let app = NSApplication.shared
app.setActivationPolicy(.prohibited)

final class Delegado: NSObject, WKNavigationDelegate {
    let salida: URL
    let tam: NSSize
    let espera: Double
    init(salida: URL, tam: NSSize, espera: Double) {
        self.salida = salida; self.tam = tam; self.espera = espera
    }

    func webView(_ web: WKWebView, didFinish nav: WKNavigation!) {
        // Un respiro para que decodifique la imagen y aplique la máscara.
        DispatchQueue.main.asyncAfter(deadline: .now() + self.espera) {
            let cfg = WKSnapshotConfiguration()
            cfg.rect = CGRect(origin: .zero, size: self.tam)
            web.takeSnapshot(with: cfg) { img, err in
                guard let img, let tiff = img.tiffRepresentation,
                      let rep = NSBitmapImageRep(data: tiff),
                      let png = rep.representation(using: .png, properties: [:]) else {
                    FileHandle.standardError.write("error: no hubo captura (\(err?.localizedDescription ?? "sin detalle"))\n".data(using: .utf8)!)
                    exit(1)
                }
                do { try png.write(to: self.salida) } catch {
                    FileHandle.standardError.write("error: \(error)\n".data(using: .utf8)!)
                    exit(1)
                }
                print("\(self.salida.path) \(rep.pixelsWide)x\(rep.pixelsHigh)")
                exit(0)
            }
        }
    }

    func webView(_ web: WKWebView, didFail nav: WKNavigation!, withError error: Error) {
        FileHandle.standardError.write("error: \(error)\n".data(using: .utf8)!)
        exit(1)
    }
}

let tam = NSSize(width: ancho, height: alto)
let cfg = WKWebViewConfiguration()
let web = WKWebView(frame: CGRect(origin: .zero, size: tam), configuration: cfg)
web.setValue(false, forKey: "drawsBackground")
// Una página servida tarde más: hay que bajar el material y dejar que el
// scroll se acomode antes de la captura.
let del = Delegado(salida: salida, tam: tam, espera: esWeb ? 3.0 : 0.6)
web.navigationDelegate = del
if esWeb { web.load(URLRequest(url: html)) } else { web.loadFileURL(html, allowingReadAccessTo: raiz) }

DispatchQueue.main.asyncAfter(deadline: .now() + 30) {
    FileHandle.standardError.write("error: se pasó el tiempo de espera\n".data(using: .utf8)!)
    exit(1)
}
app.run()
