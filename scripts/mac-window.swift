// For check-buttons.sh: `bounds` prints where Koi Calendar's window is, `click x y` clicks there.
import CoreGraphics
import Foundation

let args = CommandLine.arguments
if args[1] == "click" {
  let at = CGPoint(x: Double(args[2])!, y: Double(args[3])!)
  for type in [CGEventType.mouseMoved, .leftMouseDown, .leftMouseUp] {
    CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: at, mouseButton: .left)!.post(tap: .cghidEventTap)
    usleep(150_000)
  }
  exit(0)
}
let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as! [[String: Any]]
for window in windows where ["Koi Calendar", "koi-calendar"].contains(window[kCGWindowOwnerName as String] as? String ?? "") {
  let box = CGRect(dictionaryRepresentation: window[kCGWindowBounds as String] as! CFDictionary)!
  // The menu bar icon is a window too.
  guard box.height > 100 else { continue }
  print(Int(box.minX), Int(box.minY), Int(box.width), Int(box.height))
  exit(0)
}
exit(1)
