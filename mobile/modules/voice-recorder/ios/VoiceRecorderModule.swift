import AVFoundation
import ExpoModulesCore

public class VoiceRecorderModule: Module {
  private var recorder: VoiceRecorder?

  public func definition() -> ModuleDefinition {
    Name("VoiceRecorder")
    Events("onStatus")

    AsyncFunction("start") { (uri: URL) in
      self.recorder?.stop()
      let next = try VoiceRecorder(url: uri) { [weak self] status in self?.sendEvent("onStatus", status) }
      self.recorder = next
      try next.resume()
    }
    AsyncFunction("pause") { self.recorder?.pause() }
    AsyncFunction("resume") { try self.recorder?.resume() }
    AsyncFunction("stop") { () -> Double in
      let ms = self.recorder?.stop() ?? 0
      self.recorder = nil
      return ms
    }
    OnDestroy { self.recorder?.stop() }
  }
}

/// Mengalirkan mikrofon ke VoiceGate dan melaporkan keadaannya.
private final class VoiceRecorder {
  private let queue = DispatchQueue(label: "recapp.voice")
  private let gate: VoiceGate
  private let send: ([String: Any]) -> Void
  private var engine: AVAudioEngine?
  private var observers: [NSObjectProtocol] = []
  /// Keinginan pengguna; tetap true saat terhenti sebentar oleh telepon masuk.
  private var wanted = false
  /// Saat aplikasi tidak terlihat, hanya perubahan keadaan yang dikirim agar hemat baterai.
  private var visible = true
  private var lastState = ""

  init(url: URL, send: @escaping ([String: Any]) -> Void) throws {
    gate = try VoiceGate(url: url, queue: queue)
    self.send = send
    let center = NotificationCenter.default
    let session = AVAudioSession.sharedInstance()
    observers = [
      center.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: nil) { [weak self] _ in
        self?.queue.async { self?.visible = false }
      },
      center.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: nil) { [weak self] _ in
        self?.queue.async { self?.visible = true }
      },
      center.addObserver(forName: AVAudioSession.interruptionNotification, object: session, queue: nil) { [weak self] note in
        guard let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt else { return }
        let ended = raw == AVAudioSession.InterruptionType.ended.rawValue
        self?.queue.async { ended ? self?.restart() : self?.halt() }
      },
      // Mikrofon berganti, misalnya headset dipasang: sambungkan ulang dengan format yang baru.
      center.addObserver(forName: .AVAudioEngineConfigurationChange, object: nil, queue: nil) { [weak self] note in
        let changed = note.object as? AVAudioEngine
        self?.queue.async { if let self, changed === self.engine { self.restart() } }
      },
      center.addObserver(forName: AVAudioSession.mediaServicesWereResetNotification, object: nil, queue: nil) { [weak self] _ in
        self?.queue.async { self?.restart() }
      },
    ]
  }

  func resume() throws {
    try queue.sync {
      wanted = true
      gate.reset()
      do { try open() } catch {
        halt()
        throw error
      }
    }
  }

  func pause() {
    queue.sync {
      wanted = false
      halt()
    }
  }

  @discardableResult
  func stop() -> Double {
    observers.forEach(NotificationCenter.default.removeObserver)
    observers = []
    return queue.sync {
      wanted = false
      closeEngine()
      gate.close()
      return gate.savedMs
    }
  }

  private func restart() {
    guard wanted else { return }
    closeEngine()
    gate.reset()
    do { try open() } catch { halt() }
  }

  private func halt() {
    closeEngine()
    report("paused", level: -60)
  }

  private func closeEngine() {
    engine?.inputNode.removeTap(onBus: 0)
    engine?.stop()
    engine = nil
  }

  private func open() throws {
    closeEngine()
    let session = AVAudioSession.sharedInstance()
    try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetoothHFP])
    try session.setActive(true)
    let next = AVAudioEngine()
    let input = next.inputNode.outputFormat(forBus: 0)
    guard input.sampleRate > 0, input.channelCount > 0, let converter = AVAudioConverter(from: input, to: VoiceGate.format) else {
      throw Exception(name: "NoMicrophone", description: "Microphone is not available")
    }
    next.inputNode.installTap(onBus: 0, bufferSize: AVAudioFrameCount(input.sampleRate / 5), format: input) { [weak self, weak next] buffer, _ in
      // Penyangga dari mikrofon dipakai ulang oleh sistem, jadi disalin lewat konversi sebelum pindah antrean.
      guard let self, let copy = Self.convert(buffer, with: converter) else { return }
      self.queue.async {
        guard let next, self.engine === next else { return }
        do {
          try self.gate.process(copy)
          self.report(self.gate.isCapturing ? "recording" : "standby", level: Self.level(copy))
        } catch {
          // Biasanya karena penyimpanan penuh; yang sudah tersimpan tetap aman.
          self.wanted = false
          self.closeEngine()
          self.report("stopped", level: -60)
        }
      }
    }
    engine = next
    next.prepare()
    try next.start()
  }

  private func report(_ state: String, level: Float) {
    guard visible || state != lastState else { return }
    lastState = state
    send(["state": state, "durationMs": gate.savedMs, "level": level])
  }

  private static func convert(_ buffer: AVAudioPCMBuffer, with converter: AVAudioConverter) -> AVAudioPCMBuffer? {
    let ratio = VoiceGate.sampleRate / buffer.format.sampleRate
    guard let out = AVAudioPCMBuffer(pcmFormat: VoiceGate.format, frameCapacity: AVAudioFrameCount(Double(buffer.frameLength) * ratio) + 64) else { return nil }
    var given = false
    var error: NSError?
    converter.convert(to: out, error: &error) { _, status in
      status.pointee = given ? .noDataNow : .haveData
      defer { given = true }
      return given ? nil : buffer
    }
    return error == nil && out.frameLength > 0 ? out : nil
  }

  private static func level(_ buffer: AVAudioPCMBuffer) -> Float {
    guard let samples = buffer.floatChannelData?[0], buffer.frameLength > 0 else { return -60 }
    var sum: Float = 0
    for i in 0..<Int(buffer.frameLength) { sum += samples[i] * samples[i] }
    return max(-60, 10 * log10(sum / Float(buffer.frameLength) + 1e-9))
  }
}
