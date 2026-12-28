// Saca un cuadro de un video a su resolución nativa, sin recomprimir en el medio.
// No hay ffmpeg en esta máquina; AVFoundation ya viene con macOS.
//
//   swift tools/extraer-cuadro.swift videos/videoDespliegue.mp4 pruebas/cuadro-1.png [segundo]
//
// Sin segundo saca el cuadro 1 (tiempo 0). La tolerancia va en cero para que
// devuelva ese cuadro exacto y no el keyframe más cercano.

import AVFoundation
import AppKit
import Foundation

let args = CommandLine.arguments
guard args.count >= 3 else {
    FileHandle.standardError.write("uso: extraer-cuadro.swift <video> <salida.png> [segundo]\n".data(using: .utf8)!)
    exit(2)
}

let entrada = URL(fileURLWithPath: args[1])
let salida = URL(fileURLWithPath: args[2])
let segundo = args.count > 3 ? Double(args[3]) ?? 0 : 0

let asset = AVURLAsset(url: entrada)

let sem = DispatchSemaphore(value: 0)
var falla: String?

Task {
    do {
        guard let pista = try await asset.loadTracks(withMediaType: .video).first else {
            falla = "el archivo no tiene pista de video"
            sem.signal()
            return
        }
        let tam = try await pista.load(.naturalSize)
        let fps = try await pista.load(.nominalFrameRate)
        let dur = try await asset.load(.duration)

        let gen = AVAssetImageGenerator(asset: asset)
        gen.appliesPreferredTrackTransform = true
        gen.requestedTimeToleranceBefore = .zero
        gen.requestedTimeToleranceAfter = .zero
        gen.maximumSize = .zero  // resolución nativa

        let t = CMTime(seconds: segundo, preferredTimescale: 600)
        let (cg, real) = try await gen.image(at: t)

        let rep = NSBitmapImageRep(cgImage: cg)
        rep.size = NSSize(width: cg.width, height: cg.height)
        guard let png = rep.representation(using: .png, properties: [:]) else {
            falla = "no se pudo codificar el PNG"
            sem.signal()
            return
        }
        try png.write(to: salida)

        print("video      \(Int(tam.width))x\(Int(tam.height)) · \(String(format: "%.3f", fps)) fps · \(String(format: "%.3f", dur.seconds)) s")
        print("cuadro     pedido \(String(format: "%.4f", segundo)) s · obtenido \(String(format: "%.4f", real.seconds)) s")
        print("salida     \(salida.path) · \(cg.width)x\(cg.height)")
    } catch {
        falla = "\(error)"
    }
    sem.signal()
}

sem.wait()
if let falla {
    FileHandle.standardError.write("error: \(falla)\n".data(using: .utf8)!)
    exit(1)
}
