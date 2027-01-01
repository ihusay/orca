import ExpoModulesCore
import UIKit

struct OrcaQuickAction: Record {
  @Field var title: String = ""
  @Field var subtitle: String = ""
  @Field var url: String = ""
}

public class OrcaQuickActionsModule: Module {
  private var observer: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("OrcaQuickActions")
    Events("onQuickAction")

    AsyncFunction("setItems") { (items: [OrcaQuickAction]) in
      UIApplication.shared.shortcutItems = items.map { item in
        UIApplicationShortcutItem(
          type: "orca.open",
          localizedTitle: item.title,
          localizedSubtitle: item.subtitle.isEmpty ? nil : item.subtitle,
          icon: UIApplicationShortcutIcon(systemImageName: "bubble.left"),
          userInfo: ["url": item.url as NSString]
        )
      }
    }.runOnQueue(.main)

    Function("takePending") { () -> String? in
      OrcaPendingQuickAction.take()
    }

    // Runs after addListener returns, so a tap held by then is announced here.
    OnStartObserving {
      self.stopObserving()
      self.observer = NotificationCenter.default.addObserver(
        forName: OrcaPendingQuickAction.chosen, object: nil, queue: .main
      ) { [weak self] _ in
        self?.sendEvent("onQuickAction", [:])
      }
      if OrcaPendingQuickAction.isHeld() {
        self.sendEvent("onQuickAction", [:])
      }
    }

    OnStopObserving {
      self.stopObserving()
    }

    OnDestroy {
      self.stopObserving()
    }
  }

  private func stopObserving() {
    if let observer {
      NotificationCenter.default.removeObserver(observer)
      self.observer = nil
    }
  }
}
