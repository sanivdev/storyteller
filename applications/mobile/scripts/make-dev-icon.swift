import AppKit

// Fabrique l'icone de la build de developpement : le logo sur fond noir, avec
// un bandeau blanc en diagonale dans le coin bas droit portant « DEV ».
//
// Usage : swift scripts/make-dev-icon.swift <logo.png> <sortie.png>

let logoPath = CommandLine.arguments[1]
let outPath = CommandLine.arguments[2]

let side: CGFloat = 1024
/// Distance du coin, le long de chaque bord, ou le bandeau coupe l'icone.
let cornerReach: CGFloat = 560
/// Largeur du bandeau, mesuree perpendiculairement a sa diagonale.
let bandWidth: CGFloat = 250
/// La meme largeur reportee sur les axes : un bandeau a 45 degres decale ses
/// sommets de `largeur x racine de 2` en x et en y. Confondre les deux revient
/// a se croire au milieu du bandeau alors qu'on en est aux trois quarts.
let bandOffset = bandWidth * 2.squareRoot()

guard let logo = NSImage(contentsOfFile: logoPath) else { fatalError("logo introuvable") }

let image = NSImage(size: NSSize(width: side, height: side))
image.lockFocus()
guard let ctx = NSGraphicsContext.current?.cgContext else { fatalError("pas de contexte") }

NSColor.black.setFill()
NSRect(x: 0, y: 0, width: side, height: side).fill()

let logoSide = side * 0.62
logo.draw(
    in: NSRect(x: (side - logoSide) / 2, y: (side - logoSide) / 2, width: logoSide, height: logoSide),
    from: .zero,
    operation: .sourceOver,
    fraction: 1
)

ctx.saveGState()

// Le bandeau ne deborde jamais de l'icone : on decoupe au triangle du coin.
let corner = NSBezierPath()
corner.move(to: NSPoint(x: side, y: 0))
corner.line(to: NSPoint(x: side - cornerReach, y: 0))
corner.line(to: NSPoint(x: side, y: cornerReach))
corner.close()
corner.setClip()

NSColor.white.setFill()
let band = NSBezierPath()
band.move(to: NSPoint(x: side - cornerReach, y: 0))
band.line(to: NSPoint(x: side, y: cornerReach))
band.line(to: NSPoint(x: side, y: cornerReach - bandOffset))
band.line(to: NSPoint(x: side - cornerReach + bandOffset, y: 0))
band.close()
band.fill()

// Le texte est dessine dans sa propre image, puis pose tourne. AppKit ne fait
// pas suivre a `NSString.draw` la matrice du contexte - mesure avec une sonde
// en forme de « F » - alors qu'une image, elle, la suit.
let text = "DEV" as NSString
let attributes: [NSAttributedString.Key: Any] = [
    .font: NSFont.systemFont(ofSize: 150, weight: .heavy),
    .foregroundColor: NSColor.black,
    .kern: 8,
]
let textSize = text.size(withAttributes: attributes)
let label = NSImage(size: textSize)
label.lockFocus()
text.draw(at: .zero, withAttributes: attributes)
label.unlockFocus()

// Le centre de l'encre, et non celui de la boite : la hauteur rendue par
// `size(withAttributes:)` compte l'interligne et les jambages, si bien que les
// capitales de « DEV » n'occupent que la partie haute de la boite. Centrer la
// boite laissait donc le mot trop bas dans le bandeau. On mesure les pixels
// opaques une bonne fois.
let labelBitmap = NSBitmapImageRep(data: label.tiffRepresentation!)!
var minX = labelBitmap.pixelsWide, maxX = 0
var minY = labelBitmap.pixelsHigh, maxY = 0
for y in 0..<labelBitmap.pixelsHigh {
    for x in 0..<labelBitmap.pixelsWide {
        guard let colour = labelBitmap.colorAt(x: x, y: y), colour.alphaComponent > 0.1 else {
            continue
        }
        minX = min(minX, x); maxX = max(maxX, x)
        minY = min(minY, y); maxY = max(maxY, y)
    }
}
// Les lignes du bitmap se comptent depuis le haut, le dessin depuis le bas.
let scale = textSize.width / CGFloat(labelBitmap.pixelsWide)
let inkCentreX = CGFloat(minX + maxX) / 2 * scale
let inkCentreY = textSize.height - CGFloat(minY + maxY) / 2 * scale

// Le centre du bandeau, et non celui de la diagonale qui le borde : sinon la
// moitie du texte tombe hors du bandeau et se fait couper. Le bandeau s'etend
// de cette diagonale VERS LE COIN, donc le decalage va vers le coin (+x, -y).
let edgeMid = CGPoint(x: side - cornerReach / 2, y: cornerReach / 2)
let toCorner = bandWidth / 2 / 2.squareRoot()
ctx.translateBy(x: edgeMid.x + toCorner, y: edgeMid.y - toCorner)
ctx.rotate(by: .pi / 4)
label.draw(
    in: NSRect(
        x: -inkCentreX,
        y: -inkCentreY,
        width: textSize.width,
        height: textSize.height
    ),
    from: .zero,
    operation: .sourceOver,
    fraction: 1
)

ctx.restoreGState()
image.unlockFocus()

guard
    let tiff = image.tiffRepresentation,
    let bitmap = NSBitmapImageRep(data: tiff),
    let png = bitmap.representation(using: .png, properties: [:])
else { fatalError("encodage impossible") }

try! png.write(to: URL(fileURLWithPath: outPath))
print("ecrit \(outPath)")
