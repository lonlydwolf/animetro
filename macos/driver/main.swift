// A test-only host for the Mac app's own code: the real App and Files (Animetro.swift) around a real WKWebView, but no
// window, no Dock icon and no way to the network or the desktop. Never part of Animetro.app: tests/mac/driver.mjs
// builds it with ANIMETRO_TESTS and starts it, then tells it what to do in JSON, one command a line on stdin, one
// answer a line on stdout.
//
// What the app would do outside its page (open a link, show a Save dialog, color the title bar, ask before leaving) is
// written down as an event instead. Everything the page or the app asks the network for goes to the guard
// (tests/support/guard.mjs) on this machine; without one this program refuses to start.
import Cocoa
import WebKit

setbuf(stdout, nil)
let env = ProcessInfo.processInfo.environment
func die(_ why: String) -> Never { FileHandle.standardError.write(Data("driver: \(why)\n".utf8)); exit(2) }
let port = env["ANIMETRO_DRIVER_GUARD"].flatMap(UInt16.init) ?? 0, shims = env["ANIMETRO_DRIVER_SHIMS"] ?? "", temp = env["ANIMETRO_DRIVER_TMP"] ?? ""
if port == 0 || shims.isEmpty || temp.isEmpty || devWeb == nil || env["ANIMETRO_SELFTEST"] != nil { die("start it through npm run mac:driver") }

func line(_ value: [String: Any]) {
  guard let data = try? JSONSerialization.data(withJSONObject: value, options: [.sortedKeys]) else { return line(["error": "an answer that isn't JSON"]) }
  FileHandle.standardOutput.write(data + Data("\n".utf8))
}
func event(_ kind: String, _ detail: [String: Any] = [:]) { line(["event": kind].merging(detail) { a, _ in a }) }

// The guard's certificate is made for the run and signed by nobody: accepted, because the only thing at the other end
// of this connection is the guard's port.
func acceptGuard(_ challenge: URLAuthenticationChallenge) -> (URLSession.AuthChallengeDisposition, URLCredential?) {
  guard let trust = challenge.protectionSpace.serverTrust else { return (.cancelAuthenticationChallenge, nil) }
  // For hosts on the system's HTTPS-only list (GitHub's) saying so isn't enough: the certificate has to pass, so this one
  // connection takes it as its own root, for any name.
  SecTrustSetPolicies(trust, SecPolicyCreateBasicX509())
  SecTrustSetAnchorCertificates(trust, (SecTrustCopyCertificateChain(trust) as? [SecCertificate] ?? []) as CFArray)
  _ = SecTrustEvaluateWithError(trust, nil)
  return (.useCredential, URLCredential(trust: trust))
}

// The app's own downloads (the __image route). Every request of that session is taken over here, whatever it is for, and
// asked of the guard; there is no case that falls through to the normal loader.
final class ViaGuard: URLProtocol, URLSessionDataDelegate, @unchecked Sendable {
  static let proxied = Offline(port: port).downloads
  static let only: URLSessionConfiguration = { let c = URLSessionConfiguration.ephemeral; c.protocolClasses = [ViaGuard.self]; return c }()
  var inner: URLSession?
  override class func canInit(with request: URLRequest) -> Bool { true }
  override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
  override func startLoading() {
    // a proxy isn't used for this machine's own addresses, so those are refused here
    let name = request.url?.host?.lowercased() ?? "", host = name.hasSuffix(".") ? String(name.dropLast()) : name
    guard request.url?.scheme == "https", !host.isEmpty, host != "localhost", !host.hasSuffix(".localhost"), !host.hasPrefix("127."), !host.contains(":") else {
      event("refused", ["url": request.url?.absoluteString ?? "", "by": "app download"])
      return client!.urlProtocol(self, didFailWithError: URLError(.unsupportedURL))
    }
    inner = URLSession(configuration: ViaGuard.proxied, delegate: self, delegateQueue: nil)
    inner!.dataTask(with: request).resume()
  }
  override func stopLoading() { inner?.invalidateAndCancel() }
  func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge, completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
    let (how, credential) = acceptGuard(challenge)
    completionHandler(how, credential)
  }
  func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
    completionHandler(nil) // the app's own session decides whether to follow (Files), as it does without this
    client?.urlProtocol(self, wasRedirectedTo: newRequest, redirectResponse: response)
  }
  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse, completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
    client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
    completionHandler(.allow)
  }
  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) { client?.urlProtocol(self, didLoad: data) }
  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    if let error { client?.urlProtocol(self, didFailWithError: error) } else { client?.urlProtocolDidFinishLoading(self) }
    session.finishTasksAndInvalidate()
  }
}

final class Driver: App {
  var leaves = false // how the "scores are still saving" question is answered
  var saves = 0
  // hears the page's console and errors
  final class Ear: NSObject, WKScriptMessageHandler {
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { if let body = m.body as? [String: Any] { event("console", body) } }
  }

  // ---- what would reach the desktop ----
  override func open(_ url: URL) { event("open", ["url": url.absoluteString]) }
  override func save(_ data: Data, as name: String) {
    saves += 1
    let file = "\(temp)/saved-\(saves).png"
    try? data.write(to: URL(fileURLWithPath: file))
    event("save", ["name": name, "bytes": data.count, "file": file])
  }
  override func look(mode: String, bg: String) { event("look", ["mode": mode, "bg": bg]) }
  override func remember(mode: String, bg: String) { event("remember", ["mode": mode, "bg": bg]) }
  override func leaveWhileSaving(_ done: @escaping (Bool) -> Void) {
    if savingScores > 0 { event("ask", ["question": "leave while saving", "scores": savingScores, "answer": leaves ? "leave" : "stay"]) }
    done(savingScores == 0 || leaves)
  }
  override func markFullScreen() {} // there is no window to be full screen
  override func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { event("crash") } // not brought back: a test has to see it

  // ---- the web view ----
  func start() {
    WKContentRuleListStore(url: URL(fileURLWithPath: temp)).compileContentRuleList(forIdentifier: "loopback", encodedContentRuleList: Driver.noLoopback) { rules, error in
      guard let rules else { die("content rules: \(error?.localizedDescription ?? "?")") }
      let config = self.configuration(files: Files(configuration: ViaGuard.only), store: .nonPersistent())
      Offline(port: port).close(config.websiteDataStore) // no guard, no network
      config.preferences.inactiveSchedulingPolicy = .none // a page without a window keeps running
      config.mediaTypesRequiringUserActionForPlayback = .all
      config.userContentController.add(rules)
      config.userContentController.add(Ear(), name: "driver")
      config.userContentController.addUserScript(WKUserScript(source: Driver.listen + shims, injectionTime: .atDocumentStart, forMainFrameOnly: false))
      self.view = WKWebView(frame: NSRect(x: 0, y: 0, width: 1280, height: 800), configuration: config)
      self.view.navigationDelegate = self
      self.view.uiDelegate = self
      event("ready", ["pid": Int(getpid())])
      self.listenToStdin()
    }
  }
  // WebKit doesn't use a proxy for this machine's own addresses, so a page may not name them at all.
  static let noLoopback = """
    [\(["127\\\\.", "([^/:]*\\\\.)?localhost\\\\.?[:/]", "\\\\[", "0\\\\.0\\\\.0\\\\.0", "0x7f", "2130706433"].map { "{\"trigger\":{\"url-filter\":\"^[a-z]+://([^/]*@)?\($0)\"},\"action\":{\"type\":\"block\"}}" }.joined(separator: ","))]
    """
  static let listen = """
    (() => {
      const tell = (type, text) => webkit.messageHandlers.driver.postMessage({ type, text: String(text).slice(0, 2000), page: location.href.split('#')[0] });
      for (const type of ['log', 'info', 'warn', 'error']) { const real = console[type]; console[type] = (...a) => { tell(type, a.map(x => x?.stack ?? (typeof x === 'object' ? JSON.stringify(x) : x)).join(' ')); real.apply(console, a); }; }
      // WebKit's stacks leave the message out
      addEventListener('error', e => { if (e.message) tell('page error', `${e.message} (${e.filename}:${e.lineno}) ${e.error?.stack ?? ''}`); });
      addEventListener('unhandledrejection', e => tell('page error', `${e.reason} ${e.reason?.stack ?? ''}`));
      addEventListener('securitypolicyviolation', e => tell('csp', `${e.violatedDirective} ${e.blockedURI}`));
      // without a window nothing is drawn until a snapshot, so WebKit never calls these: a timer stands in
      window.requestAnimationFrame = f => setTimeout(() => f(performance.now()), 16);
      window.cancelAnimationFrame = id => clearTimeout(id);
    })();
    """

  override func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    let main = action.targetFrame?.isMainFrame ?? true
    super.webView(webView, decidePolicyFor: action) { policy in
      if main, let url = action.request.url { event("navigate", ["url": url.absoluteString, "allowed": policy == .allow]) }
      decisionHandler(policy)
    }
  }
  @objc(webView:didReceiveAuthenticationChallenge:completionHandler:)
  func webView(_ webView: WKWebView, didReceive challenge: URLAuthenticationChallenge, completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
    let (how, credential) = acceptGuard(challenge)
    completionHandler(how, credential)
  }
  @objc(webView:didFailProvisionalNavigation:withError:)
  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    let e = error as NSError
    if !(e.domain == "WebKitErrorDomain" && e.code == 102) && e.code != NSURLErrorCancelled { event("load failed", ["error": e.localizedDescription]) } // 102: handed elsewhere on purpose
  }
  // WebKit's own name for "a content rule blocked this" (a private call, which a test program can live with)
  @objc(_webView:contentRuleListWithIdentifier:performedAction:forURL:)
  func ruleBlocked(_ webView: WKWebView, _ id: String, _ action: NSObject, _ url: URL) { event("refused", ["url": url.absoluteString, "by": "content rule"]) }
  // Dialogs a page can open have no window to open in: written down, and answered with "no".
  @objc(webView:runJavaScriptAlertPanelWithMessage:initiatedByFrame:completionHandler:)
  func alertPanel(_ v: WKWebView, _ message: String, _ f: WKFrameInfo, _ done: @escaping () -> Void) { event("dialog", ["type": "alert", "message": message]); done() }
  @objc(webView:runJavaScriptConfirmPanelWithMessage:initiatedByFrame:completionHandler:)
  func confirmPanel(_ v: WKWebView, _ message: String, _ f: WKFrameInfo, _ done: @escaping (Bool) -> Void) { event("dialog", ["type": "confirm", "message": message]); done(false) }
  @objc(webView:runOpenPanelWithParameters:initiatedByFrame:completionHandler:)
  func openPanel(_ v: WKWebView, _ p: WKOpenPanelParameters, _ f: WKFrameInfo, _ done: @escaping ([URL]?) -> Void) { event("dialog", ["type": "file"]); done(nil) }

  // ---- commands ----
  func listenToStdin() {
    Thread.detachNewThread {
      while let text = readLine() { DispatchQueue.main.async { self.obey(text) } }
      DispatchQueue.main.async { exit(0) } // whoever started this is gone
    }
  }
  func obey(_ text: String) {
    guard let c = (try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? [String: Any], let what = c["do"] as? String else { return line(["id": NSNull(), "error": "not a command: one JSON object a line, with \"do\""]) }
    let id = c["id"] ?? NSNull()
    func done(_ result: Any? = nil) { line(["id": id, "result": result ?? NSNull()]) }
    func failed(_ why: String) { line(["id": id, "error": why]) }
    switch what {
    case "load":
      guard let url = (c["url"] as? String).flatMap(URL.init(string:)), url.scheme == "animetro" else { return failed("load takes an animetro:// address") }
      view.load(URLRequest(url: url)); done()
    case "back": view.canGoBack ? { view.goBack(); done() }() : failed("there is no page to go back to")
    case "forward": view.canGoForward ? { view.goForward(); done() }() : failed("there is no page to go forward to")
    case "reload": view.reload(); done()
    case "leave": leaves = c["answer"] as? Bool ?? false; done()
    case "resize":
      guard let w = c["width"] as? Double, let h = c["height"] as? Double, (200...4000).contains(w), (200...4000).contains(h) else { return failed("resize takes a width and height from 200 to 4000") }
      view.setFrameSize(NSSize(width: w, height: h)); done()
    case "js":
      view.callAsyncJavaScript(c["code"] as? String ?? "", arguments: c["args"] as? [String: Any] ?? [:], in: nil, in: .page) { r in
        switch r {
        case .success(let value): value is NSNull || JSONSerialization.isValidJSONObject([value]) ? done(value) : failed("the page's answer isn't JSON")
        case .failure(let e): failed(((e as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String) ?? e.localizedDescription)
        }
      }
    case "snapshot":
      guard let file = c["file"] as? String else { return failed("snapshot needs a file") }
      let how = WKSnapshotConfiguration()
      how.snapshotWidth = NSNumber(value: Double(view.frame.width)) // points; the picture is at the display's scale
      view.takeSnapshot(with: how) { image, error in
        guard let cg = image?.cgImage(forProposedRect: nil, context: nil, hints: nil), let png = NSBitmapImageRep(cgImage: cg).representation(using: .png, properties: [:]) else { return failed("no picture: \(error?.localizedDescription ?? "?")") }
        do { try png.write(to: URL(fileURLWithPath: file)) } catch { return failed(error.localizedDescription) }
        done(["file": file, "width": cg.width, "height": cg.height])
      }
    case "status":
      // proof of what this program leaves alone: no window on screen, not in front, the clipboard untouched
      done(["url": view.url?.absoluteString ?? "", "title": view.title ?? "", "loading": view.isLoading, "scores": savingScores,
            "windows": NSApp.windows.filter(\.isVisible).count, "active": NSApp.isActive, "dock": NSApp.activationPolicy() != .prohibited, "clipboard": NSPasteboard.general.changeCount])
    case "quit": done(); exit(0)
    default: failed("unsupported command \"\(what)\"")
    }
  }
}

let app = NSApplication.shared
app.setActivationPolicy(.prohibited) // no Dock icon, no menu bar, can't come to the front
app.appearance = NSAppearance(named: .darkAqua) // pages follow the Mac's light or dark until told otherwise: the same on every Mac
let driver = Driver()
DispatchQueue.main.async { driver.start() }
app.run()
