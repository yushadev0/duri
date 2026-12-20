import CryptoKit
import ExpoModulesCore
import UIKit

struct TransferOptions: Record {
  @Field var id: String = ""
  @Field var host: String = ""
  @Field var port: Int = 0
  /// Base64url, from the PC's answer to `files.open`.
  @Field var ticket: String = ""
  @Field var up: String = ""
  @Field var down: String = ""
  /// To the PC; else from it.
  @Field var send: Bool = true
  /// The file to read, or the one to add to.
  @Field var uri: String = ""
  @Field var offset: Double = 0
  @Field var size: Double = 0
}

/// One connection of a file to or from the PC. src-tauri/src/remote/files.rs
/// is the other end and says what goes over the wire. Blocking, on its own thread.
final class FileTransfer {
  private enum Stop: Error {
    /// The connection: it can go on later with a new ticket.
    case lost
    /// The file on this phone.
    case disk
    /// The sum is wrong; nothing of it can be used.
    case corrupt
  }

  private static let piece = 256 * 1024
  private static let tag = 16
  private static let stall = 20
  private static let verdict = 120

  private let options: TransferOptions
  private let progress: (Double) -> Void
  private let lock = NSLock()
  private var socket: Int32 = -1
  private var cancelled = false
  private var told = Date.distantPast
  /// Touched on the main thread only.
  private var background = UIBackgroundTaskIdentifier.invalid

  init(_ options: TransferOptions, progress: @escaping (Double) -> Void) {
    self.options = options
    self.progress = progress
  }

  func cancel() {
    lock.lock()
    cancelled = true
    if socket >= 0 { shutdown(socket, SHUT_RDWR) }
    lock.unlock()
  }

  /// "done", "lost", "disk", "corrupt" or "cancelled".
  func start(_ finished: @escaping (String) -> Void) {
    // A moment more when the app leaves the screen.
    DispatchQueue.main.async {
      self.background = UIApplication.shared.beginBackgroundTask(withName: "duri.file") {
        self.drop()
        self.rest()
      }
    }
    let thread = Thread {
      let result = self.run()
      finished(result)
      DispatchQueue.main.async { self.rest() }
    }
    thread.name = "duri.file"
    thread.qualityOfService = .userInitiated
    thread.start()
  }

  private func rest() {
    if background != .invalid { UIApplication.shared.endBackgroundTask(background) }
    background = .invalid
  }

  /// The system is about to suspend the app: ends the connection now, so it can go on later.
  private func drop() {
    lock.lock()
    if socket >= 0 { shutdown(socket, SHUT_RDWR) }
    lock.unlock()
  }

  private func run() -> String {
    var result = "done"
    do {
      try connect()
      try options.send ? give() : take()
    } catch Stop.disk {
      result = "disk"
    } catch Stop.corrupt {
      result = "corrupt"
    } catch {
      result = "lost"
    }
    lock.lock()
    if socket >= 0 { close(socket) }
    socket = -1
    let stopped = cancelled
    lock.unlock()
    return stopped && result != "done" ? "cancelled" : result
  }

  // MARK: the file

  private func url() throws -> URL {
    guard let url = URL(string: options.uri), url.isFileURL else { throw Stop.disk }
    return url
  }

  private func give() throws {
    guard let file = try? FileHandle(forReadingFrom: url()) else { throw Stop.disk }
    defer { try? file.close() }
    let size = Int64(options.size)
    let seal = try Sealer(options.up)
    let open = try Sealer(options.down)
    var sum = SHA256()
    var done = try sumStart(file, &sum)
    while done < size {
      try autoreleasepool {
        let data = try read(file, Int(min(Int64(Self.piece), size - done)))
        sum.update(data: data)
        try write(seal.seal(data))
        done += Int64(data.count)
        tell(done)
      }
    }
    try write(seal.seal(Data(sum.finalize())))
    wait(Self.verdict)
    guard try open.open(frame()) == Data([1]) else { throw Stop.corrupt }
  }

  private func take() throws {
    let path = try url()
    if !FileManager.default.fileExists(atPath: path.path) {
      guard FileManager.default.createFile(atPath: path.path, contents: nil) else { throw Stop.disk }
    }
    guard let file = try? FileHandle(forUpdating: path) else { throw Stop.disk }
    defer { try? file.close() }
    let size = Int64(options.size)
    let seal = try Sealer(options.up)
    let open = try Sealer(options.down)
    var sum = SHA256()
    var done = try sumStart(file, &sum)
    do { try file.truncate(atOffset: UInt64(done)) } catch { throw Stop.disk }
    while done < size {
      try autoreleasepool {
        let data = try open.open(frame())
        guard !data.isEmpty, Int64(data.count) <= size - done else { throw Stop.corrupt }
        do { try file.write(contentsOf: data) } catch { throw Stop.disk }
        sum.update(data: data)
        done += Int64(data.count)
        tell(done)
      }
    }
    let right = try open.open(frame()) == Data(sum.finalize())
    if right { do { try file.synchronize() } catch { throw Stop.disk } }
    try write(seal.seal(Data([right ? 1 : 0])))
    if !right { throw Stop.corrupt }
    // The PC closes once it has read the answer; closing first could lose it.
    var byte: UInt8 = 0
    _ = recv(socket, &byte, 1, 0)
  }

  /// Sums what went over before, and leaves the file there.
  private func sumStart(_ file: FileHandle, _ sum: inout SHA256) throws -> Int64 {
    let offset = Int64(options.offset)
    var at: Int64 = 0
    while at < offset {
      try autoreleasepool {
        let data = try read(file, Int(min(Int64(Self.piece), offset - at)))
        sum.update(data: data)
        at += Int64(data.count)
      }
    }
    return offset
  }

  private func read(_ file: FileHandle, _ count: Int) throws -> Data {
    guard let data = try? file.read(upToCount: count), !data.isEmpty else { throw Stop.disk }
    return data
  }

  private func tell(_ done: Int64) {
    guard Date().timeIntervalSince(told) > 0.15 else { return }
    told = Date()
    progress(Double(done))
  }

  // MARK: sealing

  private final class Sealer {
    private let key: SymmetricKey
    private var count: UInt64 = 0

    init(_ key: String) throws {
      guard let data = FileTransfer.bytes(key), data.count == 32 else { throw Stop.lost }
      self.key = SymmetricKey(data: data)
    }

    private func nonce() throws -> AES.GCM.Nonce {
      var out = withUnsafeBytes(of: count.littleEndian) { Data($0) }
      out.append(Data(count: 4))
      count += 1
      return try AES.GCM.Nonce(data: out)
    }

    /// With its length in front.
    func seal(_ data: Data) throws -> Data {
      let box = try AES.GCM.seal(data, using: key, nonce: nonce())
      var out = withUnsafeBytes(of: UInt32(box.ciphertext.count + box.tag.count).bigEndian) { Data($0) }
      out.append(box.ciphertext)
      out.append(box.tag)
      return out
    }

    func open(_ frame: Data) throws -> Data {
      let box = try AES.GCM.SealedBox(nonce: nonce(), ciphertext: frame.dropLast(FileTransfer.tag), tag: frame.suffix(FileTransfer.tag))
      return try AES.GCM.open(box, using: key)
    }
  }

  private static func bytes(_ base64url: String) -> Data? {
    var text = base64url.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
    while text.count % 4 != 0 { text += "=" }
    return Data(base64Encoded: text)
  }

  // MARK: the connection

  private func connect() throws {
    guard let ticket = Self.bytes(options.ticket), ticket.count == 16 else { throw Stop.lost }
    var hints = addrinfo()
    hints.ai_socktype = SOCK_STREAM
    var list: UnsafeMutablePointer<addrinfo>?
    guard getaddrinfo(options.host, String(options.port), &hints, &list) == 0 else { throw Stop.lost }
    defer { freeaddrinfo(list) }
    var next = list
    while let info = next {
      next = info.pointee.ai_next
      let fd = Darwin.socket(info.pointee.ai_family, SOCK_STREAM, 0)
      if fd < 0 { continue }
      if Self.reach(fd, info.pointee) {
        lock.lock()
        let stopped = cancelled
        if !stopped { socket = fd }
        lock.unlock()
        if stopped { close(fd) }
        break
      }
      close(fd)
    }
    guard socket >= 0 else { throw Stop.lost }
    var on: Int32 = 1
    // Without it, writing to a closed connection would end the app.
    setsockopt(socket, SOL_SOCKET, SO_NOSIGPIPE, &on, socklen_t(MemoryLayout<Int32>.size))
    setsockopt(socket, IPPROTO_TCP, TCP_NODELAY, &on, socklen_t(MemoryLayout<Int32>.size))
    wait(Self.stall)
    try write(Data("DURIFILE".utf8) + ticket)
  }

  /// Connects within five seconds.
  private static func reach(_ fd: Int32, _ info: addrinfo) -> Bool {
    let flags = fcntl(fd, F_GETFL, 0)
    _ = fcntl(fd, F_SETFL, flags | O_NONBLOCK)
    if Darwin.connect(fd, info.ai_addr, info.ai_addrlen) != 0 {
      guard errno == EINPROGRESS else { return false }
      var ready = pollfd(fd: fd, events: Int16(POLLOUT), revents: 0)
      guard poll(&ready, 1, 5000) == 1 else { return false }
      var failed: Int32 = 0
      var size = socklen_t(MemoryLayout<Int32>.size)
      getsockopt(fd, SOL_SOCKET, SO_ERROR, &failed, &size)
      guard failed == 0 else { return false }
    }
    _ = fcntl(fd, F_SETFL, flags)
    return true
  }

  private func wait(_ seconds: Int) {
    var time = timeval(tv_sec: seconds, tv_usec: 0)
    setsockopt(socket, SOL_SOCKET, SO_RCVTIMEO, &time, socklen_t(MemoryLayout<timeval>.size))
    setsockopt(socket, SOL_SOCKET, SO_SNDTIMEO, &time, socklen_t(MemoryLayout<timeval>.size))
  }

  private func write(_ data: Data) throws {
    try data.withUnsafeBytes { (raw: UnsafeRawBufferPointer) in
      guard let base = raw.baseAddress else { return }
      var at = 0
      while at < raw.count {
        let n = Darwin.send(socket, base + at, raw.count - at, 0)
        if n < 0 && errno == EINTR { continue }
        guard n > 0 else { throw Stop.lost }
        at += n
      }
    }
  }

  private func receive(_ count: Int) throws -> Data {
    var data = Data(count: count)
    try data.withUnsafeMutableBytes { (raw: UnsafeMutableRawBufferPointer) in
      guard let base = raw.baseAddress else { return }
      var at = 0
      while at < count {
        let n = recv(socket, base + at, count - at, 0)
        if n < 0 && errno == EINTR { continue }
        guard n > 0 else { throw Stop.lost }
        at += n
      }
    }
    return data
  }

  private func frame() throws -> Data {
    let size = try receive(4).reduce(0) { $0 << 8 | Int($1) }
    guard size >= Self.tag, size <= Self.piece + Self.tag else { throw Stop.lost }
    return try receive(size)
  }
}
