import ExpoModulesCore

public class DuriNativeModule: Module {
  private let relay = CableRelay()
  private let lock = NSLock()
  private var transfers: [String: FileTransfer] = [:]

  public func definition() -> ModuleDefinition {
    Name("DuriNative")

    Events("onProgress")

    Function("startRelay") { self.relay.start() }
    AsyncFunction("cableReady") { () -> Bool in self.relay.ready() }

    // iOS takes the listening sockets of a suspended app away.
    OnAppEntersForeground { self.relay.restart() }
    OnDestroy {
      self.relay.stop()
      self.locked { Array(self.transfers.values) }.forEach { $0.cancel() }
    }

    AsyncFunction("transfer") { (options: TransferOptions, promise: Promise) in
      let id = options.id
      let transfer = FileTransfer(options) { [weak self] done in
        self?.sendEvent("onProgress", ["id": id, "done": done])
      }
      self.locked { self.transfers.updateValue(transfer, forKey: id) }?.cancel()
      transfer.start { [weak self] result in
        self?.locked { if self?.transfers[id] === transfer { self?.transfers[id] = nil } }
        promise.resolve(result)
      }
    }
    AsyncFunction("saveToPhotos") { (uri: String, _: String, promise: Promise) in
      guard let url = URL(string: uri) else { return promise.reject("E_FILE", "Not a file") }
      FileSaver.photos(url) { saved in
        if saved { promise.resolve(true) } else { promise.reject("E_PHOTOS", "Not saved") }
      }
    }
    AsyncFunction("saveToFiles") { (uri: String, _: String, promise: Promise) in
      guard let url = URL(string: uri), let from = self.appContext?.utilities?.currentViewController() else { return promise.reject("E_FILE", "Not a file") }
      FileSaver().present(url, from: from) { promise.resolve($0) }
    }.runOnQueue(.main)

    Function("cancelTransfer") { (id: String) in
      self.locked { self.transfers[id] }?.cancel()
    }
  }

  private func locked<R>(_ body: () -> R) -> R {
    lock.lock()
    defer { lock.unlock() }
    return body()
  }
}
