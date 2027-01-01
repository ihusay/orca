import ExpoModulesCore
import UIKit

/// A tap can arrive before JavaScript runs, so it is held here until JavaScript takes it.
enum OrcaPendingQuickAction {
  private static let lock = NSLock()
  private static var url: String?
  static let chosen = Notification.Name("OrcaQuickActionChosen")

  // Written on the main thread and taken on the JavaScript thread.
  static func hold(_ next: String) {
    lock.lock()
    defer { lock.unlock() }
    url = next
  }

  static func isHeld() -> Bool {
    lock.lock()
    defer { lock.unlock() }
    return url != nil
  }

  static func take() -> String? {
    lock.lock()
    defer { lock.unlock() }
    let held = url
    url = nil
    return held
  }
}

/// ExpoAppSceneDelegate forwards a quick action here, both on a cold start and while running.
public class OrcaQuickActionsSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    performActionFor shortcutItem: UIApplicationShortcutItem,
    completionHandler: @escaping (Bool) -> Void
  ) {
    let url = shortcutItem.userInfo?["url"] as? String
    if let url {
      OrcaPendingQuickAction.hold(url)
      NotificationCenter.default.post(name: OrcaPendingQuickAction.chosen, object: nil)
    }
    completionHandler(url != nil)
  }
}
