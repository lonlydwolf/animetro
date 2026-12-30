// Animetro for macOS: the web app in a native window, no server.
// The HTML/JS/CSS ship inside the app and load through an animetro:// scheme
// (ES modules refuse to load from file://). AniList login redirects to animetro://auth,
// which this window catches before it goes anywhere.
//
// Dev mode: ANIMETRO_WEB=/path/to/animetro/web serves the files straight from that folder, so an edit
// only needs Cmd+R (see macos/dev.sh). Only then does right-click > Inspect Element open Safari's Web Inspector.
import Cocoa
import Network
import WebKit
import UniformTypeIdentifiers

let devWeb = ProcessInfo.processInfo.environment["ANIMETRO_WEB"]
let web = (devWeb.map { URL(fileURLWithPath: $0) }
  ?? Bundle.main.resourceURL!.appendingPathComponent("web")).standardizedFileURL
let home = URL(string: "animetro://app/index.html")!

// Serves files from Contents/Resources/web for animetro://app/<path>.
final class Files: NSObject, WKURLSchemeHandler, URLSessionDataDelegate {
  // What the app will take from elsewhere: from which addresses (after a redirect too), which types, and how much.
  struct Rule { let from: (URL) -> Bool, types: Set<String>, limit: Int }
  // An answer on its way in, for the page's request that asked for it.
  final class Fetch {
    let task: WKURLSchemeTask, url: URL, download: URLSessionDataTask, rule: Rule
    var data = Data(), type = ""
    init(_ task: WKURLSchemeTask, _ url: URL, _ download: URLSessionDataTask, _ rule: Rule) { (self.task, self.url, self.download, self.rule) = (task, url, download, rule) }
  }
  var fetches: [URLSessionTask: Fetch] = [:] // by download; WebKit may stop the page's request first
  // delegate calls arrive on the main queue, like WebKit's, so fetches needs no lock
  lazy var session = URLSession(configuration: configuration, delegate: self, delegateQueue: .main)
  // For __update: no logins, cookies or cache to take anything from. macOS answers a server that asks for a login with one
  // it has kept, without a word to the app, unless the session has nowhere to look.
  lazy var anonymous: URLSession = {
    let c = configuration.copy() as! URLSessionConfiguration // a copy of one is always one
    (c.urlCredentialStorage, c.httpCookieStorage, c.urlCache) = (nil, nil, nil)
    return URLSession(configuration: c, delegate: self, delegateQueue: .main)
  }()
  let allows: (URL) -> Bool // which pictures __image may fetch: AniList's; macos/test.sh points it at a local server
  let latest: URL // what __update asks for; macos/test.sh points it at a local server too
  let configuration: URLSessionConfiguration // how it fetches them: the test driver (macos/driver) gives it no way out
  init(allows: @escaping (URL) -> Bool = Files.allowed, latest: URL = Files.latestRelease, configuration: URLSessionConfiguration = .default) {
    (self.allows, self.latest, self.configuration) = (allows, latest, configuration)
  }

  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    let url = task.request.url!
    let path = url.path.isEmpty || url.path == "/" ? "index.html" : String(url.path.dropFirst())
    if path == "__image" { return image(task, url) }
    if path == "__update" { return update(task, url) }
    let file = web.appendingPathComponent(path).standardizedFileURL
    guard file.path.hasPrefix(web.path + "/"), let data = try? Data(contentsOf: file) else { return reply(task, url, nil, nil) }
    reply(task, url, data, UTType(filenameExtension: file.pathExtension)?.preferredMIMEType)
  }
  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) { stop(task) }
  func stop(_ task: WKURLSchemeTask) { // the page went away: stop downloading, reply to nobody
    guard let (download, fetch) = fetches.first(where: { $0.value.task === task }) else { return }
    fetches[download] = nil
    fetch.download.cancel()
  }

  // Share cards draw AniList pictures on a canvas, which needs CORS, and AniList's image server answers the
  // animetro:// origin with "Access-Control-Allow-Origin: null", so WebKit drops them. The app fetches them
  // itself and serves them from its own origin: animetro://app/__image?u=<https://…anilist.co/…>.
  func image(_ task: WKURLSchemeTask, _ url: URL) {
    guard let u = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "u" })?.value,
          let remote = URL(string: u), allows(remote) else { return reply(task, url, nil, nil) }
    fetch(URLRequest(url: remote), in: session, for: task, url, Rule(from: allows, types: Files.raster, limit: Files.maxImage))
  }
  func fetch(_ request: URLRequest, in session: URLSession, for task: WKURLSchemeTask, _ url: URL, _ rule: Rule) {
    let download = session.dataTask(with: request)
    fetches[download] = Fetch(task, url, download, rule)
    download.resume()
  }

  // animetro://app/__update: what GitHub says about Animetro's latest release, as it says it (src/backend/updates checks
  // it). The page can't choose what is asked, and doesn't need to be allowed to reach GitHub itself. The request names
  // the app and nothing else: no login, no cookies, not the Mac's language or version. Anything but an answer is a 404.
  static let latestRelease = URL(string: "https://api.github.com/repos/lonlydwolf/animetro/releases/latest")!
  static let maxRelease = 1 << 20 // it is about 10 KB
  func update(_ task: WKURLSchemeTask, _ url: URL) {
    var request = URLRequest(url: latest, timeoutInterval: 15)
    for (name, value) in ["User-Agent": "Animetro", "Accept": "application/vnd.github+json", "Accept-Language": "en"] { request.setValue(value, forHTTPHeaderField: name) }
    let server = latest // a renamed repository answers with a redirect, on the same server
    fetch(request, in: anonymous, for: task, url, Rule(from: { $0.scheme == server.scheme && $0.host == server.host && $0.port == server.port }, types: ["application/json"], limit: Files.maxRelease))
  }

  // Pictures only, never documents: an SVG (or anything else) served from the app's own origin could carry script.
  static let raster: Set<String> = ["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif"]
  // AniList's largest banners are a few MB. Checked as the bytes arrive, so a bigger answer is never held in full.
  static let maxImage = 25 << 20

  // Headers first: anything but a 200 of a type and a declared size within its rule stops here, before its body.
  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
                  completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
    guard let fetch = fetches[dataTask] else { return completionHandler(.cancel) }
    fetch.type = response.mimeType?.lowercased() ?? ""
    let ok = (response as? HTTPURLResponse)?.statusCode == 200 && fetch.rule.types.contains(fetch.type)
      && response.expectedContentLength <= fetch.rule.limit // -1 when the server doesn't say
    completionHandler(ok ? .allow : .cancel) // .cancel ends in didCompleteWithError, which answers 404
  }
  // Then the body, which may not say its size (or may lie): stop as soon as it passes the limit.
  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
    guard let fetch = fetches[dataTask] else { return dataTask.cancel() }
    guard fetch.data.count + data.count <= fetch.rule.limit else {
      fetch.data = Data()
      return dataTask.cancel()
    }
    fetch.data.append(data)
  }
  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    guard let fetch = fetches.removeValue(forKey: task) else { return } // stopped by the page; nobody to answer
    reply(fetch.task, fetch.url, error == nil ? fetch.data : nil, fetch.type) // an error includes our own cancel
  }

  static func allowed(_ url: URL) -> Bool {
    guard url.scheme == "https", let host = url.host?.lowercased() else { return false }
    return host == "anilist.co" || host.hasSuffix(".anilist.co")
  }
  // a redirect has to stay within the rule too (a picture's on AniList), or the fetch stops there and the page gets a 404
  func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                  newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
    guard let fetch = fetches[task], let to = request.url, fetch.rule.from(to) else { return completionHandler(nil) }
    completionHandler(request)
  }

  // nil data = 404
  func reply(_ task: WKURLSchemeTask, _ url: URL, _ data: Data?, _ type: String?) {
    guard let data else {
      task.didReceive(HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: [:])!)
      return task.didFinish()
    }
    task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1",
                                    headerFields: ["Content-Type": type ?? "application/octet-stream", "Content-Length": "\(data.count)", "Cache-Control": "no-store"])!)
    task.didReceive(data)
    task.didFinish()
  }
}

// The app with its network closed: whatever the page or the app itself asks the internet for goes to one port of this
// computer instead. The start-up check listens there (ANIMETRO_SELFTEST=offline:<port>, see tests/mac/startup.mjs), and so
// does the test driver's guard.
struct Offline {
  let port: UInt16
  init(port: UInt16) { self.port = port }
  init?(mode: String) {
    guard mode.hasPrefix("offline:"), let port = UInt16(mode.dropFirst("offline:".count)), port > 0 else { return nil }
    self.port = port
  }
  // The page's requests. Without failover: with nobody at that port there is no network, not a way around it.
  @available(macOS 14, *) func close(_ store: WKWebsiteDataStore) {
    var proxy = ProxyConfiguration(httpCONNECTProxy: .hostPort(host: "127.0.0.1", port: .init(rawValue: port)!))
    proxy.allowFailover = false
    store.proxyConfigurations = [proxy]
  }
  // The whole of a self-test's web view. Peer connections and WebTransport use UDP, which doesn't go through a proxy, so no
  // page or frame may make one; `told` hears of each that was tried.
  @available(macOS 14, *) func close(_ config: WKWebViewConfiguration, told: WKScriptMessageHandler) {
    close(config.websiteDataStore)
    config.preferences.isFraudulentWebsiteWarningEnabled = false // macOS asks about addresses on its own
    config.userContentController.add(told, name: "offline")
    config.userContentController.addUserScript(WKUserScript(source: """
      for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'WebTransport']) if (name in window) Object.defineProperty(window, name, { value: class {
        constructor() { webkit.messageHandlers.offline.postMessage(name); throw new Error(name + ' is off: the network is closed'); }
      } });
      """, injectionTime: .atDocumentStart, forMainFrameOnly: false))
  }
  // The app's own downloads (Files).
  var downloads: URLSessionConfiguration {
    let c = URLSessionConfiguration.ephemeral
    c.connectionProxyDictionary = ["HTTPEnable": 1, "HTTPProxy": "127.0.0.1", "HTTPPort": Int(port), "HTTPSEnable": 1, "HTTPSProxy": "127.0.0.1", "HTTPSPort": Int(port)]
    return c
  }
}

// Not final: macos/driver subclasses it to test this code without a window. What reaches outside the page (opening a
// link, asking for a file name, remembering the look) is in methods of its own, so the driver can write it down instead.
class App: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, NSMenuItemValidation {
  var window: NSWindow!
  var view: WKWebView!
  var titleWatch: NSKeyValueObservation?
  let selfTest = ProcessInfo.processInfo.environment["ANIMETRO_SELFTEST"] != nil
  let offline = ProcessInfo.processInfo.environment["ANIMETRO_SELFTEST"].flatMap(Offline.init(mode:)) // the self-test without AniList
  var escapes: [String] = [] // what tried to get around the closed network of `offline`; the start-up check fails on any
  var savingScores = 0 // scores Rapid rating is still sending to AniList; the page reports it, leaving drops them
  var crashes: [Date] = [] // when the page's process last died, to tell a one-off from a page that keeps dying
  var selfTestReport: [String: Any]? // the self-test's page checks, kept while its login check runs on My pass

  func applicationDidFinishLaunching(_ note: Notification) {
    // keeps your login and settings between launches; the self-test gets a blank one, so it starts logged out and
    // never touches yours
    let store: WKWebsiteDataStore = selfTest ? .nonPersistent() : .default()
    var files = Files()
    if selfTest, ProcessInfo.processInfo.environment["ANIMETRO_SELFTEST"] != "1" { // closed before there is a page, or not started at all
      guard let offline, #available(macOS 14, *) else { print("{\"error\": \"ANIMETRO_SELFTEST is 1, or offline:<port> on macOS 14 or later\"}"); exit(1) }
      files = Files(configuration: offline.downloads)
    }
    let config = configuration(files: files, store: store)
    if let offline, #available(macOS 14, *) { offline.close(config, told: self) }
    view = WKWebView(frame: .zero, configuration: config)
    view.navigationDelegate = self
    view.uiDelegate = self
    view.allowsBackForwardNavigationGestures = true
    if #available(macOS 13.3, *) { view.isInspectable = devWeb != nil } // right-click > Inspect Element, in dev mode only
    view.setValue(false, forKey: "drawsBackground") // no white flash before the dark page paints
    let zoom = UserDefaults.standard.double(forKey: "pageZoom") // View > Zoom In/Out, from last time (0 when never set)
    view.pageZoom = App.zoomSteps.contains(zoom) ? zoom : 1

    window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 860),
                      styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
    window.title = "Animetro"
    window.delegate = self
    window.titlebarAppearsTransparent = true
    window.titleVisibility = .hidden // the page's header shows the name; the title still names the window in menus and Mission Control
    look(mode: UserDefaults.standard.string(forKey: "mode") ?? "dark", bg: UserDefaults.standard.string(forKey: "bg") ?? "#131833")
    window.minSize = NSSize(width: 420, height: 500)
    window.contentView = view
    window.center()
    window.setFrameAutosaveName("Animetro")
    window.makeKeyAndOrderFront(nil)
    titleWatch = view.observe(\.title) { [weak self] v, _ in self?.window.title = v.title?.isEmpty == false ? v.title! : "Animetro" }

    NSApp.mainMenu = menu()
    view.load(URLRequest(url: home))
    NSApp.activate(ignoringOtherApps: true)
  }

  // What makes a web view Animetro's: its pages' scheme, its storage, and the page's line to the app.
  func configuration(files: Files, store: WKWebsiteDataStore) -> WKWebViewConfiguration {
    let config = WKWebViewConfiguration()
    config.setURLSchemeHandler(files, forURLScheme: "animetro")
    config.websiteDataStore = store
    config.userContentController.add(self, name: "animetro") // the page asks for native help here (saving images)
    return config
  }

  func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool { true }

  // A web view can't run beforeunload for a closing window or a quitting app, so ask here. done(true) = leave.
  func leaveWhileSaving(_ done: @escaping (Bool) -> Void) {
    guard savingScores > 0 else { return done(true) }
    guard window.attachedSheet == nil else { return done(false) } // already asking (or saving a card)
    let n = savingScores, alert = NSAlert()
    alert.messageText = "Your scores are still saving"
    alert.informativeText = "Animetro is still sending \(n) score\(n == 1 ? "" : "s") to AniList. If you leave now, \(n == 1 ? "it" : "they") won't be saved."
    alert.addButton(withTitle: "Stay")
    alert.addButton(withTitle: "Leave Anyway")
    alert.beginSheetModal(for: window) { done($0 == .alertSecondButtonReturn) }
  }
  func windowShouldClose(_ sender: NSWindow) -> Bool {
    guard savingScores > 0 else { return true }
    leaveWhileSaving { if $0 { self.savingScores = 0; sender.close() } }
    return false
  }
  func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
    guard savingScores > 0 else { return .terminateNow }
    guard window.attachedSheet == nil else { return .terminateCancel }
    leaveWhileSaving { NSApp.reply(toApplicationShouldTerminate: $0) }
    return .terminateLater
  }

  // Stay inside the app for Animetro pages and AniList login; open everything else in your browser.
  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    guard let url = action.request.url else { return decisionHandler(.cancel) }
    if url.scheme == "animetro" && url.host == "auth" {
      // AniList sends the token here as #access_token=...; src/backend/account/login.ts picks it up from pass.html's hash.
      var page = URLComponents(string: "animetro://app/pass.html")!
      page.fragment = url.fragment ?? URLComponents(url: url, resolvingAgainstBaseURL: false)?.query
      webView.load(URLRequest(url: page.url!))
      return decisionHandler(.cancel)
    }
    if selfTest, selfTestReport != nil, url.host?.lowercased() == "anilist.co", url.path == "/api/v2/oauth/authorize" {
      finishSelfTest(login: url) // the self-test's Log in click: note where it was going, never open AniList's page
      return decisionHandler(.cancel)
    }
    let mainFrame = action.targetFrame?.isMainFrame ?? true
    let scheme = url.scheme?.lowercased()
    let aniList = scheme == "https" && url.host?.lowercased() == "anilist.co" // the login page, and only over HTTPS
    if scheme == "animetro" || !mainFrame || aniList || scheme == "about" {
      guard mainFrame, savingScores > 0 else { return decisionHandler(.allow) }
      return leaveWhileSaving { decisionHandler($0 ? .allow : .cancel) } // links, Back, Reload: same question
    }
    openExternally(url)
    decisionHandler(.cancel)
  }

  // target="_blank" links (streaming sites, AniList profile) go to your browser.
  func webView(_ webView: WKWebView, createWebViewWith config: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
    if let url = action.request.url { openExternally(url) }
    return nil
  }

  // Only web and mail links leave the app. Any other scheme would hand the URL to whatever app claims it
  // (file:, custom app schemes, …), so those are dropped.
  func openExternally(_ url: URL) {
    guard let scheme = url.scheme?.lowercased(), ["https", "http", "mailto"].contains(scheme) else { return }
    if offline != nil { return escapes.append("opening \(url.absoluteString)") } // the browser's network isn't closed
    open(url)
  }
  func open(_ url: URL) { NSWorkspace.shared.open(url) }

  // WebKit runs the page in its own process; if that dies (memory pressure, a WebKit bug) the window goes blank.
  // Bring it back: the same page the first time, Home if it dies again soon after, and if Home keeps dying too, ask
  // instead of looping. Whatever the page was sending to AniList died with it.
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    savingScores = 0
    let now = Date()
    crashes = crashes.filter { now.timeIntervalSince($0) < 30 } + [now]
    switch crashes.count {
    case 1 where webView.url != nil: webView.reload()
    case 1, 2: webView.load(URLRequest(url: home))
    default:
      guard window.attachedSheet == nil else { return }
      let alert = NSAlert()
      alert.messageText = "Animetro's page keeps stopping"
      alert.informativeText = "The page quit unexpectedly several times in a row."
      alert.addButton(withTitle: "Try Again")
      alert.addButton(withTitle: "Quit")
      alert.beginSheetModal(for: window) { response in
        if response == .alertSecondButtonReturn { return NSApp.terminate(nil) }
        self.crashes = []
        webView.load(URLRequest(url: home))
      }
    }
  }

  // The page leaves room for the close/minimize/zoom buttons, which full screen hides; tell each page which it is.
  func windowDidEnterFullScreen(_ note: Notification) { markFullScreen() }
  func windowDidExitFullScreen(_ note: Notification) { markFullScreen() }
  func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) { savingScores = 0; markFullScreen() } // a new page has nothing in flight
  func markFullScreen() {
    view.evaluateJavaScript("document.documentElement.toggleAttribute('data-fullscreen', \(window.styleMask.contains(.fullScreen)))")
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    guard selfTest else { return }
    if selfTestReport != nil { return clickLogIn(webView) }
    // ANIMETRO_SELFTEST=1: run the checks below, print one line of JSON, quit. macos/selftest.sh fails unless every
    // check passes: ready ("ok": the home page booted), header (the shared header rendered), stored (localStorage
    // works), api (AniList answers a GraphQL query), card (an AniList picture through the image route draws on a canvas
    // that can still be exported), secure (a secure context, which clipboard and crypto need), clipboard, native (the
    // Save-image bridge is there). The rest (page, title, web) is there to read when it fails.
    // api and card need the network, so each gets a second try before it counts as failed.
    // ANIMETRO_SELFTEST=offline:<port> asks AniList nothing. In place of api, card and login it checks refused (the image
    // route gets no picture; whoever listens at the port sees it ask, and sees the page ask for one too), window (a real window, on screen, with the page in
    // it), crashes (how often the page's process died) and escapes (what tried to get around the port). tests/mac/startup.mjs judges that one.
    let js = """
      // wait for the page to say it loaded (or failed), up to 15 seconds
      for (let i = 0; i < 60 && !document.documentElement.dataset.ready; i++) await new Promise(r => setTimeout(r, 250));
      let stored = false;
      try {
        localStorage.setItem('animetro.selftest', '1');
        stored = localStorage.getItem('animetro.selftest') === '1';
        localStorage.removeItem('animetro.selftest');
      } catch {}
      const twice = async probe => (await probe()) || (await new Promise(r => setTimeout(r, 1000)), probe());
      const api = () => twice(() => fetch('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: '{ Media(id: 1) { id } }' }), signal: AbortSignal.timeout(8000) }).then(r => r.json()).then(j => j.data.Media.id === 1).catch(() => false));
      // share cards: an AniList picture through the app's image route must draw on a canvas that can still be saved
      const card = () => twice(() => new Promise(r => { const i = new Image(); setTimeout(() => r(false), 8000);
        i.onload = () => { try { const c = document.createElement('canvas'); c.getContext('2d').drawImage(i, 0, 0); c.toDataURL(); r(true); } catch { r(false); } };
        i.onerror = () => r(false);
        i.src = '__image?u=' + encodeURIComponent('https://s4.anilist.co/file/anilistcdn/media/anime/cover/small/bx1-GCsPm7waJ4kS.png'); }));
      const refused = () => fetch('__image?u=' + encodeURIComponent('https://offline-check.anilist.co/probe.png')).then(r => r.status === 404, () => false);
      // and one picture the page asks for itself (its fonts and files are the app's own, so home asks nobody else)
      const asks = () => new Promise(r => { const i = new Image(); i.onload = i.onerror = () => r(); setTimeout(r, 3000); i.src = 'https://s4.anilist.co/offline-check/page.png'; });
      const network = async () => { const a = api(), c = card(); return { api: await a, card: await c }; };
      const closed = async () => { const [r] = await Promise.all([refused(), asks()]); await new Promise(r => setTimeout(r, 1000)); return { refused: r }; }; // a moment for a late request to show
      return JSON.stringify({ ready: document.documentElement.dataset.ready || 'timeout', header: !!document.querySelector('header.top'),
        stored, ...await (offline ? closed() : network()), secure: isSecureContext, clipboard: !!navigator.clipboard,
        native: !!window.webkit?.messageHandlers?.animetro, page: document.querySelector('main')?.innerText.slice(0, 60) ?? null,
        title: document.title, web });
      """
    webView.callAsyncJavaScript(js, arguments: ["web": web.path, "offline": offline != nil], in: nil, in: .page) { result in
      switch result {
      case .success(let value):
        guard let text = value as? String, let data = text.data(using: .utf8),
              let report = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
          print(value as? String ?? String(describing: value)); exit(0)
        }
        if self.offline != nil {
          let w = self.window!, page = self.view!
          let window = w.isVisible && w.windowNumber > 0 && w.screen != nil && w.contentView === page && page.window === w && !page.frame.isEmpty
          let line = try? JSONSerialization.data(withJSONObject: report.merging(["window": window, "crashes": self.crashes.count, "escapes": self.escapes]) { $1 })
          print(line.flatMap { String(data: $0, encoding: .utf8) } ?? "{\"error\": \"report\"}")
          exit(0)
        }
        // then the login check: open My pass (logged out, see websiteDataStore) and click Log in with AniList
        self.selfTestReport = report
        DispatchQueue.main.asyncAfter(deadline: .now() + 20) { self.finishSelfTest(login: nil) } // the click never came
        webView.load(URLRequest(url: URL(string: "animetro://app/pass.html")!))
      case .failure(let error): // still one line of valid JSON, whatever the message says
        let line = try? JSONSerialization.data(withJSONObject: ["error": error.localizedDescription])
        print(line.flatMap { String(data: $0, encoding: .utf8) } ?? "{\"error\": \"unknown\"}")
        exit(0)
      }
    }
  }

  // Self-test, part two, on My pass: click the one-click Log in link as a rider would. decidePolicyFor catches the
  // navigation it starts and finishSelfTest reports where it went; AniList's page is never loaded.
  func clickLogIn(_ webView: WKWebView) {
    let js = """
      for (let i = 0; i < 40; i++) {
        const a = [...document.querySelectorAll('a')].find(a => a.textContent.trim() === 'Log in with AniList');
        if (a) { a.click(); return true; }
        await new Promise(r => setTimeout(r, 250));
      }
      return false;
      """
    webView.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) { result in
      if case .success(let clicked) = result, clicked as? Bool != true { self.finishSelfTest(login: nil) } // no link
    }
  }

  // login: true when the click went to AniList's authorize page for Animetro's Mac client: implicit grant
  // (response_type=token, so no secret) with a one-time state. loginURL shows where it went.
  func finishSelfTest(login: URL?) {
    guard var report = selfTestReport else { return }
    selfTestReport = nil
    let query = login.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false)?.queryItems } ?? []
    let item = { (name: String) in query.first { $0.name == name }?.value ?? "" }
    let state = item("state")
    report["login"] = login?.scheme == "https" && login?.host == "anilist.co" && login?.path == "/api/v2/oauth/authorize"
      && query.map(\.name) == ["client_id", "response_type", "state"]
      && item("client_id") == "56211" && item("response_type") == "token"
      && state.count == 32 && state.allSatisfy(\.isHexDigit)
    report["loginURL"] = login?.absoluteString ?? NSNull()
    let line = (try? JSONSerialization.data(withJSONObject: report)).flatMap { String(data: $0, encoding: .utf8) }
    print(line ?? "{\"error\": \"report\"}")
    exit(0)
  }

  // Messages from the page. "busy": how many scores Rapid rating is still saving. "look": the livery's mode and page color, so the title bar and window match (and
  // the next launch opens in them). "save": a share card as base64 PNG, saved through a normal Save dialog
  // (a web view can't download files on its own).
  // Only Animetro's own pages may ask: the main frame, served from animetro://app. AniList's login page also loads
  // in this window, and any frame can reach the handler, so everything else is ignored, as is any odd-shaped message.
  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
    if message.name == "offline" { return escapes.append("\(message.body)") } // only there when the network is closed (Offline)
    let origin = message.frameInfo.securityOrigin
    guard message.frameInfo.isMainFrame, origin.protocol == "animetro", origin.host == "app",
          let body = message.body as? [String: Any], let type = body["type"] as? String else { return }
    if type == "look", let mode = body["mode"] as? String, mode == "light" || mode == "dark",
       let bg = body["bg"] as? String, App.isHexColor(bg) {
      look(mode: mode, bg: bg)
      remember(mode: mode, bg: bg)
      return
    }
    if type == "busy" {
      guard let n = body["n"] as? Int, (0...10_000).contains(n) else { return }
      savingScores = n
      return
    }
    // a share card is a 1200×675 PNG, a few hundred KB; anything near 16 MB of base64 is not one
    guard type == "save", let name = body["name"] as? String, (1...255).contains(name.count),
          let b64 = body["data"] as? String, b64.utf8.count <= 16 << 20, let data = Data(base64Encoded: b64),
          data.starts(with: [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]) else { return } // PNG signature
    save(data, as: name)
  }
  func save(_ data: Data, as name: String) {
    let panel = NSSavePanel()
    panel.nameFieldStringValue = name
    panel.allowedContentTypes = [.png]
    panel.beginSheetModal(for: window) { response in
      guard response == .OK, let url = panel.url else { return }
      do { try data.write(to: url) } catch { NSAlert(error: error).runModal() }
    }
  }

  func remember(mode: String, bg: String) {
    UserDefaults.standard.set(mode, forKey: "mode")
    UserDefaults.standard.set(bg, forKey: "bg")
  }

  static func isHexColor(_ s: String) -> Bool {
    s.utf8.count == 7 && s.hasPrefix("#") && s.dropFirst().allSatisfy(\.isHexDigit)
  }
  func look(mode: String, bg: String) {
    window.appearance = NSAppearance(named: mode == "light" ? .aqua : .darkAqua)
    guard App.isHexColor(bg), let v = Int(bg.dropFirst(), radix: 16) else { return }
    window.backgroundColor = NSColor(red: CGFloat(v >> 16 & 255) / 255, green: CGFloat(v >> 8 & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1)
  }

  @objc func goHome() { view.load(URLRequest(url: home)) }
  @objc func goBack() { view.goBack() }
  @objc func goForward() { view.goForward() }
  @objc func reload() { view.reload() }
  // View > Zoom In / Zoom Out / Actual Size: the page's text and layout, in Safari's steps, remembered between launches.
  static let zoomSteps: [CGFloat] = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3]
  @objc func zoomIn() { setZoom(App.zoomSteps.first { $0 > view.pageZoom + 0.001 }) }
  @objc func zoomOut() { setZoom(App.zoomSteps.last { $0 < view.pageZoom - 0.001 }) }
  @objc func actualSize() { setZoom(1) }
  func setZoom(_ zoom: CGFloat?) {
    guard let zoom else { return } // already at the largest or smallest step
    view.pageZoom = zoom
    UserDefaults.standard.set(Double(zoom), forKey: "pageZoom")
  }
  func validateMenuItem(_ item: NSMenuItem) -> Bool {
    switch item.action {
    case #selector(zoomIn): return view.pageZoom < App.zoomSteps.last! - 0.001
    case #selector(zoomOut): return view.pageZoom > App.zoomSteps.first! + 0.001
    case #selector(actualSize): return abs(view.pageZoom - 1) > 0.001
    default: return true
    }
  }

  @objc func find() { view.evaluateJavaScript("document.querySelector('.top-search input, #q')?.focus()") }

  func menu() -> NSMenu {
    let bar = NSMenu()
    func add(_ title: String, _ items: [NSMenuItem]) {
      let top = NSMenuItem(), sub = NSMenu(title: title)
      items.forEach(sub.addItem)
      top.submenu = sub
      bar.addItem(top)
    }
    func item(_ title: String, _ action: Selector?, _ key: String, _ mods: NSEvent.ModifierFlags = .command) -> NSMenuItem {
      let i = NSMenuItem(title: title, action: action, keyEquivalent: key)
      i.keyEquivalentModifierMask = mods
      return i
    }
    add("Animetro", [item("About Animetro", #selector(NSApplication.orderFrontStandardAboutPanel(_:)), ""), .separator(),
                     item("Hide Animetro", #selector(NSApplication.hide(_:)), "h"),
                     item("Quit Animetro", #selector(NSApplication.terminate(_:)), "q")])
    // Without an Edit menu, ⌘C / ⌘V don't work in text fields.
    add("Edit", [item("Undo", Selector(("undo:")), "z"), item("Redo", Selector(("redo:")), "z", [.command, .shift]), .separator(),
                 item("Cut", #selector(NSText.cut(_:)), "x"), item("Copy", #selector(NSText.copy(_:)), "c"),
                 item("Paste", #selector(NSText.paste(_:)), "v"), item("Select All", #selector(NSText.selectAll(_:)), "a")])
    // ⌘= zooms in too (the same key as + without Shift); a hidden item still answers its shortcut
    let zoomInToo = item("Zoom In", #selector(zoomIn), "=")
    zoomInToo.isHidden = true
    add("View", [item("Zoom In", #selector(zoomIn), "+"), zoomInToo, item("Zoom Out", #selector(zoomOut), "-"),
                 item("Actual Size", #selector(actualSize), "0")])
    add("Go", [item("Home", #selector(goHome), "h", [.command, .shift]), item("Find a Series", #selector(find), "f"),
               item("Back", #selector(goBack), "["), item("Forward", #selector(goForward), "]"), item("Reload", #selector(reload), "r")])
    add("Window", [item("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"), item("Zoom", #selector(NSWindow.performZoom(_:)), ""),
                   item("Close", #selector(NSWindow.performClose(_:)), "w")])
    return bar
  }
}

// The app starts here (build.sh compiles with -parse-as-library so @main can be used). macos/test.sh builds this
// file with ANIMETRO_TESTS and its own main.swift, which runs the tests instead.
#if !ANIMETRO_TESTS
@main enum Main {
  static let delegate = App() // NSApplication holds its delegate weakly
  static func main() {
    let app = NSApplication.shared
    app.delegate = delegate
    app.setActivationPolicy(.regular)
    app.run()
  }
}
#endif
