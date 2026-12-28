import AVFoundation
import ExpoModulesCore
import MLKitTranslate
import MLKitCommon
import UIKit
import VisionKit
import zlib

struct Say: Record {
  @Field var id: String = ""
  @Field var text: String = ""
  @Field var lang: String = "ar"
  @Field var voice: String?
  @Field var rate: Double = 1
}

final class ReaderError: Exception, @unchecked Sendable {
  private let message: String
  init(_ message: String) {
    self.message = message
    super.init()
  }
  override var reason: String { message }
}

final class SayUtterance: AVSpeechUtterance, @unchecked Sendable {
  var sayId = ""
}

final class SpeechDelegate: NSObject, AVSpeechSynthesizerDelegate {
  var emit: ((String, String, Int, Int) -> Void)?

  private func send(_ type: String, _ u: AVSpeechUtterance, _ a: Int = 0, _ b: Int = 0) {
    if let s = u as? SayUtterance { emit?(type, s.sayId, a, b) }
  }
  func speechSynthesizer(_ s: AVSpeechSynthesizer, didStart u: AVSpeechUtterance) { send("start", u) }
  func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish u: AVSpeechUtterance) { send("done", u) }
  func speechSynthesizer(_ s: AVSpeechSynthesizer, willSpeakRangeOfSpeechString r: NSRange, utterance u: AVSpeechUtterance) {
    send("range", u, r.location, r.location + r.length)
  }
}

final class ScanDelegate: NSObject, VNDocumentCameraViewControllerDelegate {
  var finish: (([UIImage]?, Error?) -> Void)?

  func documentCameraViewController(_ c: VNDocumentCameraViewController, didFinishWith scan: VNDocumentCameraScan) {
    let images = (0..<scan.pageCount).map { scan.imageOfPage(at: $0) }
    c.dismiss(animated: true)
    finish?(images, nil)
  }
  func documentCameraViewControllerDidCancel(_ c: VNDocumentCameraViewController) {
    c.dismiss(animated: true)
    finish?([], nil)
  }
  func documentCameraViewController(_ c: VNDocumentCameraViewController, didFailWithError error: Error) {
    c.dismiss(animated: true)
    finish?(nil, error)
  }
}

public class ReaderNativeModule: Module {
  private lazy var synth: AVSpeechSynthesizer = {
    let s = AVSpeechSynthesizer()
    s.delegate = speech
    return s
  }()
  private let speech = SpeechDelegate()
  private let scanner = ScanDelegate()
  private var interruption: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("ReaderNative")
    Events("onTts")

    OnCreate {
      self.speech.emit = { [weak self] type, id, start, end in
        self?.sendEvent("onTts", ["type": type, "id": id, "start": start, "end": end])
      }
      self.interruption = NotificationCenter.default.addObserver(
        forName: AVAudioSession.interruptionNotification, object: nil, queue: .main
      ) { [weak self] note in
        let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
        guard raw == AVAudioSession.InterruptionType.began.rawValue, let self, self.synth.isSpeaking else { return }
        self.synth.stopSpeaking(at: .immediate)
        self.sendEvent("onTts", ["type": "interrupted", "id": "", "start": 0, "end": 0])
      }
    }

    OnDestroy {
      if let i = self.interruption { NotificationCenter.default.removeObserver(i) }
    }

    AsyncFunction("voices") { () -> [[String: Any]] in
      AVSpeechSynthesisVoice.speechVoices().map {
        [
          "id": $0.identifier, "lang": $0.language, "name": $0.name,
          "quality": $0.quality.rawValue * 100 + 200, "network": false, "missing": false,
        ]
      }
    }

    AsyncFunction("speak") { (items: [Say], flush: Bool) in
      if flush { self.synth.stopSpeaking(at: .immediate) }
      let session = AVAudioSession.sharedInstance()
      try? session.setCategory(.playback, mode: .spokenAudio)
      try? session.setActive(true)
      for item in items {
        let u = SayUtterance(string: item.text)
        u.sayId = item.id
        guard let voice = item.voice.flatMap({ AVSpeechSynthesisVoice(identifier: $0) }) ?? AVSpeechSynthesisVoice(language: item.lang == "ar" ? "ar-001" : item.lang == "en" ? "en-US" : item.lang) else {
          throw ReaderError("Language not installed")
        }
        u.voice = voice
        // مقياس السرعة في iOS غير خطي: 0.5 هي السرعة العادية
        let r = Float(item.rate)
        u.rate = r <= 1 ? AVSpeechUtteranceDefaultSpeechRate * (0.4 + 0.6 * r) : AVSpeechUtteranceDefaultSpeechRate + (r - 1) * 0.16
        self.synth.speak(u)
      }
    }.runOnQueue(.main)

    AsyncFunction("stop") {
      self.synth.stopSpeaking(at: .immediate)
      try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }.runOnQueue(.main)

    AsyncFunction("voiceSettings") {
      if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
    }.runOnQueue(.main)

    AsyncFunction("hasModel") { (lang: String) -> Bool in
      ModelManager.modelManager().isModelDownloaded(TranslateRemoteModel.translateRemoteModel(language: TranslateLanguage(rawValue: lang)))
    }

    AsyncFunction("translate") { (texts: [String], from: String, to: String, promise: Promise) in
      let options = TranslatorOptions(sourceLanguage: TranslateLanguage(rawValue: from), targetLanguage: TranslateLanguage(rawValue: to))
      let translator = Translator.translator(options: options)
      let conditions = ModelDownloadConditions(allowsCellularAccess: true, allowsBackgroundDownloading: true)
      translator.downloadModelIfNeeded(with: conditions) { error in
        if let error {
          promise.reject(ReaderError(error.localizedDescription))
          return
        }
        var out: [String] = []
        func next(_ i: Int) {
          if i >= texts.count {
            promise.resolve(out)
            return
          }
          translator.translate(texts[i]) { result, error in
            if let error {
              promise.reject(ReaderError(error.localizedDescription))
              return
            }
            out.append(result ?? "")
            next(i + 1)
          }
        }
        next(0)
      }
    }

    AsyncFunction("scan") { (limit: Int, promise: Promise) in
      guard VNDocumentCameraViewController.isSupported, let top = self.appContext?.utilities?.currentViewController() else {
        promise.reject(ReaderError("Scanner not available"))
        return
      }
      self.scanner.finish = { images, error in
        self.scanner.finish = nil
        if let error {
          promise.reject(ReaderError(error.localizedDescription))
          return
        }
        DispatchQueue.global(qos: .userInitiated).async {
          let dir = FileManager.default.temporaryDirectory
          var uris: [String] = []
          for image in (images ?? []).prefix(limit) {
            let url = dir.appendingPathComponent("scan-\(UUID().uuidString).jpg")
            if let data = image.jpegData(compressionQuality: 0.88), (try? data.write(to: url)) != nil { uris.append(url.absoluteString) }
          }
          promise.resolve(uris)
        }
      }
      let camera = VNDocumentCameraViewController()
      camera.delegate = self.scanner
      top.present(camera, animated: true)
    }.runOnQueue(.main)

    AsyncFunction("crc32") { (uri: URL) -> Double in
      let handle = try FileHandle(forReadingFrom: uri)
      defer { try? handle.close() }
      var crc = zlib.crc32(0, nil, 0)
      while let data = try handle.read(upToCount: 1 << 16), !data.isEmpty {
        crc = data.withUnsafeBytes { zlib.crc32(crc, $0.bindMemory(to: Bytef.self).baseAddress, uInt(data.count)) }
      }
      return Double(crc)
    }
  }
}
