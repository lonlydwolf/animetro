// Tests for the Mac app's Swift code (Animetro.swift), without AniList or a window. Most are for the __image and __update routes (Files),
// the last few for the self-test's closed network (Offline). For the route, a loopback HTTP
// server plays the picture host, and a stand-in for WebKit's scheme task records what the page would get back.
// The server counts the body bytes it manages to send, so a route that downloads a whole oversized answer before
// refusing it fails here even though the page sees the same 404. Run by macos/test.sh (and CI).
import Cocoa
import Network
import WebKit

let MiB = 1 << 20

// One response per path. Without a declared length the body ends when the connection closes.
struct Route { let type: String, size: Int, declare: Bool, slow: Bool }
final class Sent { var bytes = 0, done = false, hungUp = false, asked = 0, logins = 0 } // what the server got out, and how it ended

final class Server {
  let queue = DispatchQueue(label: "server")
  let listener: NWListener
  let routes: [String: Route]
  var log: [String: Sent] = [:] // touched only on queue
  let chunk = Data([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]) + Data(count: 64 * 1024 - 8) // PNG-ish bytes

  init(_ routes: [String: Route]) throws {
    self.routes = routes
    let params = NWParameters.tcp
    params.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: .any) // loopback only
    listener = try NWListener(using: params)
    listener.newConnectionHandler = { [unowned self] in self.serve($0) }
    let ready = DispatchSemaphore(value: 0)
    listener.stateUpdateHandler = { if case .ready = $0 { ready.signal() } }
    listener.start(queue: queue)
    guard ready.wait(timeout: .now() + 5) == .success else { fatalError("the test server didn't start") }
  }
  var base: String { "http://127.0.0.1:\(listener.port!.rawValue)" }
  func sent(_ path: String) -> Sent { queue.sync { log[path] ?? Sent() } }

  func serve(_ conn: NWConnection) {
    conn.start(queue: queue)
    conn.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [unowned self] data, _, _, _ in
      let line = data.flatMap { String(data: $0, encoding: .utf8) }?.split(separator: "\r\n").first ?? ""
      let path = line.split(separator: " ").dropFirst().first.map(String.init) ?? ""
      if path == "/login" { // wants a name and password, whoever asks
        let sent = log[path] ?? Sent()
        log[path] = sent
        sent.asked += 1
        if String(data: data!, encoding: .utf8)!.lowercased().contains("authorization:") { sent.logins += 1 }
        return conn.send(content: Data("HTTP/1.1 401 Unauthorized\r\nWWW-Authenticate: Basic realm=\"test\"\r\nContent-Type: application/json\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}".utf8),
                         completion: .contentProcessed { _ in conn.cancel() })
      }
      guard let route = routes[path] else {
        return conn.send(content: Data("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".utf8),
                         completion: .contentProcessed { _ in conn.cancel() })
      }
      let sent = Sent()
      log[path] = sent
      conn.stateUpdateHandler = { if case .failed = $0, !sent.done { sent.hungUp = true } }
      let head = "HTTP/1.1 200 OK\r\nContent-Type: \(route.type)\r\n" + (route.declare ? "Content-Length: \(route.size)\r\n" : "") + "Connection: close\r\n\r\n"
      conn.send(content: Data(head.utf8), completion: .contentProcessed { _ in self.pump(conn, route, sent) })
    }
  }
  func pump(_ conn: NWConnection, _ route: Route, _ sent: Sent) {
    guard sent.bytes < route.size else {
      sent.done = true
      return conn.send(content: nil, contentContext: .finalMessage, isComplete: true, completion: .contentProcessed { _ in conn.cancel() })
    }
    let n = min(chunk.count, route.size - sent.bytes)
    conn.send(content: chunk.prefix(n), completion: .contentProcessed { [unowned self] error in
      guard error == nil else { sent.hungUp = true; return conn.cancel() }
      sent.bytes += n
      if route.slow { queue.asyncAfter(deadline: .now() + 0.005) { self.pump(conn, route, sent) } } else { pump(conn, route, sent) }
    })
  }
}

// Stands in for WebKit's side of one animetro://app/__image request.
final class Request: NSObject, WKURLSchemeTask {
  let request: URLRequest
  var status: Int?, type: String?, body = Data(), finished = false, calls = 0
  init(update: String) { request = URLRequest(url: URL(string: "animetro://app/__update\(update)")!) }
  init(_ remote: String) {
    let u = remote.addingPercentEncoding(withAllowedCharacters: .alphanumerics)!
    request = URLRequest(url: URL(string: "animetro://app/__image?u=\(u)")!)
  }
  func didReceive(_ response: URLResponse) { calls += 1; status = (response as? HTTPURLResponse)?.statusCode; type = response.mimeType }
  func didReceive(_ data: Data) { calls += 1; body.append(data) }
  func didFinish() { calls += 1; finished = true }
  func didFailWithError(_ error: Error) { calls += 1; finished = true }
}

// Runs the main queue (where Files hears from URLSession) until the condition holds or time runs out.
@discardableResult func wait(_ seconds: Double = 20, until done: () -> Bool) -> Bool {
  let end = Date() + seconds
  while !done() && Date() < end { RunLoop.main.run(until: Date() + 0.01) }
  return done()
}
var failures = 0
func check(_ name: String, _ ok: Bool, _ detail: @autoclosure () -> String) {
  print(ok ? "ok   \(name)" : "FAIL \(name): \(detail())")
  if !ok { failures += 1 }
}
func mib(_ n: Int) -> String { String(format: "%.1f MiB", Double(n) / Double(MiB)) }

let limit = Files.maxImage
let server = try Server([
  "/small.png": Route(type: "image/png", size: 1 * MiB, declare: true, slow: false),
  "/at-limit.png": Route(type: "image/png", size: limit, declare: false, slow: false),
  "/declared-big.png": Route(type: "image/png", size: 100 * MiB, declare: true, slow: false),
  "/stream-big.png": Route(type: "image/png", size: 200 * MiB, declare: false, slow: false),
  "/picture.svg": Route(type: "image/svg+xml", size: 64 * 1024, declare: true, slow: false),
  "/slow.png": Route(type: "image/png", size: 100 * MiB, declare: false, slow: true),
  "/release": Route(type: "application/json", size: 64 * 1024, declare: true, slow: false),
  "/release-big": Route(type: "application/json", size: 100 * MiB, declare: false, slow: false),
  "/release-page": Route(type: "text/html", size: 64 * 1024, declare: true, slow: false),
])
let files = Files(allows: { $0.scheme == "http" && $0.host == "127.0.0.1" })

// Asks Files for a picture and waits for its answer.
func fetch(_ path: String) -> Request {
  let r = Request(server.base + path)
  files.image(r, r.request.url!)
  wait { r.finished }
  return r
}

do { // an ordinary picture comes through whole, with its type
  let r = fetch("/small.png")
  check("an allowed picture is relayed", r.status == 200 && r.type == "image/png" && r.body.count == 1 * MiB,
        "status \(r.status ?? 0), \(r.type ?? "no type"), \(mib(r.body.count))")
}
do { // the limit is inclusive, and counting the stream doesn't break a picture without a length
  let r = fetch("/at-limit.png")
  check("a picture of exactly 25 MiB with no declared length is relayed", r.status == 200 && r.body.count == limit,
        "status \(r.status ?? 0), \(mib(r.body.count))")
}
do { // refused from its headers: the body never comes down
  let r = fetch("/declared-big.png")
  wait(5) { server.sent("/declared-big.png").hungUp }
  let s = server.sent("/declared-big.png")
  check("an oversized declared Content-Length gets a 404", r.status == 404 && r.body.isEmpty, "status \(r.status ?? 0)")
  check("...and the download stops at the headers", s.hungUp && !s.done && s.bytes < limit,
        "server sent \(mib(s.bytes)) of 100 MiB, done \(s.done), client hung up \(s.hungUp)")
}
do { // no length to go on: cut off once the body passes the limit, not after all 200 MiB arrive
  let r = fetch("/stream-big.png")
  wait(5) { server.sent("/stream-big.png").hungUp }
  let s = server.sent("/stream-big.png")
  check("an unknown-length stream past 25 MiB gets a 404", r.status == 404 && r.body.isEmpty, "status \(r.status ?? 0)")
  check("...and the download stops soon after the limit", s.hungUp && !s.done && s.bytes < limit + 16 * MiB,
        "server sent \(mib(s.bytes)) of 200 MiB, done \(s.done), client hung up \(s.hungUp)")
}
do {
  let r = fetch("/picture.svg")
  check("an SVG gets a 404", r.status == 404 && r.body.isEmpty, "status \(r.status ?? 0)")
}
do { // the page goes away mid-download: Files cancels it and never answers the stopped request
  let r = Request(server.base + "/slow.png")
  files.image(r, r.request.url!)
  wait { server.sent("/slow.png").bytes >= 1 * MiB }
  files.stop(r)
  let stopped = wait(5) { server.sent("/slow.png").hungUp }
  wait(0.5) { false } // give a late answer time to show up
  check("stopping the page's request cancels its download", stopped && !server.sent("/slow.png").done,
        "server sent \(mib(server.sent("/slow.png").bytes)), client hung up \(stopped)")
  check("...and the stopped request gets no answer", r.calls == 0, "\(r.calls) calls after stop")
}
do {
  let r = Request("https://example.com/cover.png")
  files.image(r, r.request.url!)
  check("a URL outside the allowlist gets a 404 without a fetch", r.status == 404 && r.finished, "status \(r.status ?? 0)")
}
// __update: only the address the app was made with, only JSON, and only so much of it.
do {
  for (path, name, status) in [("/release", "a release is relayed", 200), ("/release-big", "an endless release gets a 404", 404), ("/release-page", "a page in place of a release gets a 404", 404)] {
    let files = Files(latest: URL(string: server.base + path)!), r = Request(update: "?u=http://127.0.0.1:1/elsewhere")
    files.update(r, r.request.url!)
    wait { r.finished }
    check(name, r.status == status && r.body.count == (status == 200 ? 64 * 1024 : 0), "status \(r.status ?? 0), \(mib(r.body.count))")
  }
  wait(5) { server.sent("/release-big").hungUp }
  let s = server.sent("/release-big")
  check("...and stops soon after 1 MiB", s.hungUp && !s.done && s.bytes < 16 * MiB, "server sent \(mib(s.bytes)), done \(s.done)")
  // a made-up login, kept only in this session's own store: a server that asks for it doesn't get it
  let configuration = URLSessionConfiguration.ephemeral
  let space = URLProtectionSpace(host: "127.0.0.1", port: Int(server.listener.port!.rawValue), protocol: "http", realm: "test", authenticationMethod: NSURLAuthenticationMethodHTTPBasic)
  configuration.urlCredentialStorage!.setDefaultCredential(URLCredential(user: "somebody", password: "made-up", persistence: .forSession), for: space)
  let files = Files(latest: URL(string: server.base + "/login")!, configuration: configuration), r = Request(update: "")
  files.update(r, r.request.url!)
  wait { r.finished }
  let login = server.sent("/login")
  check("a login macOS has kept is not sent, even when asked for", r.status == 404 && login.asked > 0 && login.logins == 0, "status \(r.status ?? 0), asked \(login.asked) times, \(login.logins) with a login")
  check("the address is fixed: Animetro's latest release on GitHub", Files().latest.absoluteString == "https://api.github.com/repos/lonlydwolf/animetro/releases/latest", Files().latest.absoluteString)
}
for (mode, port) in [("offline:8080", 8080), ("offline:65535", 65535), ("offline:0", nil), ("offline:65536", nil), ("offline:", nil), ("offline", nil), ("offline:80 ", nil), ("1", nil), ("", nil)] as [(String, UInt16?)] {
  check("the self-test mode \"\(mode)\" \(port == nil ? "names no port" : "is read")", Offline(mode: mode)?.port == port, "\(String(describing: Offline(mode: mode)?.port))")
}

// The self-test's closed network (Offline): what a proxy never sees has to be stopped in the page and in the app.
if #available(macOS 14, *) {
  final class Told: NSObject, WKScriptMessageHandler {
    var names: [String] = []
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { names.append("\(m.body)") }
  }
  // Where STUN would be sent: to this computer, so that even a failure of this test asks nobody else.
  var datagrams = 0
  let params = NWParameters.udp
  params.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: .any)
  let trap = try NWListener(using: params)
  trap.newConnectionHandler = { $0.start(queue: .main); $0.receiveMessage { _, _, _, _ in datagrams += 1 } }
  trap.start(queue: .main)
  wait(5) { trap.port != nil && trap.port!.rawValue != 0 }

  let told = Told(), config = WKWebViewConfiguration()
  config.websiteDataStore = .nonPersistent()
  Offline(port: 9).close(config, told: told)
  let page = WKWebView(frame: .zero, configuration: config)
  let peer = "const ask = w => { let p; try { p = new w.RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:\(trap.port!.rawValue)' }] }); } catch { return 'off'; } p.createDataChannel('x'); p.createOffer().then(o => p.setLocalDescription(o)); return 'made'; };"
  page.loadHTMLString("<iframe srcdoc='<p>frame</p>'></iframe>", baseURL: nil)
  wait { !page.isLoading }
  var said: String?
  page.callAsyncJavaScript("\(peer) return [ask(window), ask(frames[0])].join()", in: nil, in: .page) { said = (try? $0.get()) as? String ?? "no answer" }
  wait { said != nil }
  wait(1) { datagrams > 0 }
  check("a closed page and its frames can't make a peer connection", said == "off,off", said ?? "nothing")
  check("...the app hears of each", told.names == ["RTCPeerConnection", "RTCPeerConnection"], "\(told.names)")
  check("...and nothing is sent", datagrams == 0, "\(datagrams) datagrams")
}
do { // open() is replaced, so that nothing here can reach the browser
  final class Links: App { var opened: [String] = []; override func open(_ url: URL) { opened.append(url.absoluteString) } }
  let link = URL(string: "https://example.com/x")!
  let usual = Links()
  usual.openExternally(link)
  check("a link elsewhere goes to the browser", usual.opened == [link.absoluteString] && usual.escapes.isEmpty, "\(usual.opened), \(usual.escapes)")
  setenv("ANIMETRO_SELFTEST", "offline:9", 1)
  let closed = Links()
  unsetenv("ANIMETRO_SELFTEST")
  closed.openExternally(link)
  check("...but not with the network closed, where it is reported", closed.opened.isEmpty && closed.escapes == ["opening \(link.absoluteString)"], "\(closed.opened), \(closed.escapes)")
}
check("no download is left running", files.fetches.isEmpty, "\(files.fetches.count) still tracked")

print(failures == 0 ? "Swift: all checks passed" : "Swift: \(failures) check(s) failed")
exit(failures == 0 ? 0 : 1)
