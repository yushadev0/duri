import Foundation
import Network

/// The cable to the PC. Over USB only the PC can open a connection, to a port
/// on the phone, while in Duri the phone calls the PC. So this listens on two
/// ports of the phone itself and joins them: Duri on the PC opens a tunnel to
/// `pcPort` and leaves it waiting, the app connects to `appPort` as it would
/// to the PC, and bytes go back and forth. What goes through is sealed by the
/// app and the PC; this never sees inside. Only this phone and its cable reach
/// the ports (loopback).
final class CableRelay {
  /// The PC's own port (packages/protocol/src/frames.ts › PORT), so 127.0.0.1 looks like a PC.
  static let appPort: NWEndpoint.Port = 47322
  static let pcPort: NWEndpoint.Port = 47323

  /// One connection from the app joined, or to be joined, to one from the PC.
  private final class Tunnel {
    let pc: NWConnection
    var app: NWConnection?
    init(_ pc: NWConnection) { self.pc = pc }
  }

  /// Everything below is touched on this queue only.
  private let queue = DispatchQueue(label: "duri.cable")
  private var wanted = false
  private var listeners: [NWListener] = []
  private var listening = 0
  /// Listeners on their way out: they hold their port until they say so.
  private var leaving: [NWListener] = []
  private var tunnels: [Tunnel] = []
  private var callers: [NWConnection] = []
  private var lastTunnel = Date.distantPast

  func start() {
    queue.async {
      self.wanted = true
      self.open()
    }
  }

  func stop() {
    queue.async {
      self.wanted = false
      self.close()
    }
  }

  func restart() {
    queue.async {
      guard self.wanted else { return }
      self.close()
      self.open()
    }
  }

  /// The PC has a tunnel waiting: connecting to `appPort` reaches it.
  func ready() -> Bool {
    queue.sync { listening == 2 && tunnels.contains { $0.app == nil } }
  }

  /// Once the old listeners are gone; the last of them calls this again.
  private func open() {
    guard wanted, leaving.isEmpty, listeners.isEmpty else { return }
    guard listen(Self.pcPort, { [weak self] in self?.fromPc($0) }), listen(Self.appPort, { [weak self] in self?.fromApp($0) }) else { return failed() }
  }

  private func close() {
    leaving += listeners
    listeners.forEach { $0.cancel() }
    listeners = []
    listening = 0
    callers.forEach { $0.cancel() }
    callers = []
    let open = tunnels
    tunnels = []
    open.forEach { $0.pc.cancel(); $0.app?.cancel() }
  }

  /// A port still in use, or a listener the system took away: both again in a moment.
  private func failed() {
    close()
    queue.asyncAfter(deadline: .now() + 1) { [weak self] in self?.open() }
  }

  private func listen(_ port: NWEndpoint.Port, _ accept: @escaping (NWConnection) -> Void) -> Bool {
    let tcp = NWProtocolTCP.Options()
    tcp.noDelay = true
    let parameters = NWParameters(tls: nil, tcp: tcp)
    parameters.requiredLocalEndpoint = .hostPort(host: .ipv4(.loopback), port: port)
    parameters.allowLocalEndpointReuse = true
    guard let listener = try? NWListener(using: parameters) else { return false }
    listener.newConnectionHandler = accept
    listener.stateUpdateHandler = { [weak self, weak listener] state in
      guard let self else { return }
      let current = self.listeners.contains { $0 === listener }
      switch state {
      case .ready where current: self.listening += 1
      case .failed where current: self.failed()
      case .cancelled:
        self.leaving.removeAll { $0 === listener }
        self.open()
      default: break
      }
    }
    listeners.append(listener)
    listener.start(queue: queue)
    return true
  }

  private func fromPc(_ connection: NWConnection) {
    let tunnel = Tunnel(connection)
    tunnels.append(tunnel)
    lastTunnel = Date()
    connection.stateUpdateHandler = { [weak self, weak tunnel] state in
      if case .failed = state, let tunnel { self?.end(tunnel) }
    }
    connection.start(queue: queue)
    // The PC waits for the app to speak, so until they are joined this only notices it leaving.
    pump(tunnel, from: connection, to: { [weak tunnel] in tunnel?.app })
    if !callers.isEmpty { join(tunnel, callers.removeFirst()) }
  }

  private func fromApp(_ connection: NWConnection) {
    if let tunnel = tunnels.first(where: { $0.app == nil }) { return join(tunnel, connection) }
    // The PC opens the next tunnel as soon as one is taken: worth a moment, but only with a cable in.
    guard Date().timeIntervalSince(lastTunnel) < 10 || tunnels.contains(where: { $0.app != nil }) else { return connection.cancel() }
    callers.append(connection)
    queue.asyncAfter(deadline: .now() + 2) { [weak self] in
      guard let self, let i = self.callers.firstIndex(where: { $0 === connection }) else { return }
      self.callers.remove(at: i).cancel()
    }
  }

  private func join(_ tunnel: Tunnel, _ app: NWConnection) {
    tunnel.app = app
    app.stateUpdateHandler = { [weak self, weak tunnel] state in
      if case .failed = state, let tunnel { self?.end(tunnel) }
    }
    app.start(queue: queue)
    pump(tunnel, from: app, to: { [weak tunnel] in tunnel?.pc })
  }

  /// Reads the next piece only once the last one is on its way, so a fast side waits for a slow one.
  private func pump(_ tunnel: Tunnel, from: NWConnection, to: @escaping () -> NWConnection?) {
    from.receive(minimumIncompleteLength: 1, maximumLength: 256 * 1024) { [weak self] data, _, done, error in
      guard let self else { return }
      guard error == nil, let data, !data.isEmpty, let other = to() else { return self.end(tunnel) }
      other.send(content: data, completion: .contentProcessed { error in
        if error != nil || done { self.end(tunnel) } else { self.pump(tunnel, from: from, to: to) }
      })
    }
  }

  private func end(_ tunnel: Tunnel) {
    tunnel.pc.cancel()
    tunnel.app?.cancel()
    tunnels.removeAll { $0 === tunnel }
  }
}
