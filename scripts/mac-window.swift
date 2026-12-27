// For check-buttons.sh: `bounds` prints where Koi Calendar's window is, `click x y` clicks there,
// `move x y` moves the mouse there, `scroll x y` scrolls down a long way there,
// and `scroll x y 10` scrolls up by 20 times 10.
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
if args[1] == "move" {
  let at = CGPoint(x: Double(args[2])!, y: Double(args[3])!)
  CGEvent(mouseEventSource: nil, mouseType: .mouseMoved, mouseCursorPosition: at, mouseButton: .left)!.post(tap: .cghidEventTap)
  usleep(50_000)
  exit(0)
}
if args[1] == "scroll" {
  let at = CGPoint(x: Double(args[2])!, y: Double(args[3])!)
  CGEvent(mouseEventSource: nil, mouseType: .mouseMoved, mouseCursorPosition: at, mouseButton: .left)!.post(tap: .cghidEventTap)
  let step = args.count > 4 ? Int32(args[4])! : -200
  for _ in 0..<20 {
    usleep(50_000)
    CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 1, wheel1: step, wheel2: 0, wheel3: 0)!.post(tap: .cghidEventTap)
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
