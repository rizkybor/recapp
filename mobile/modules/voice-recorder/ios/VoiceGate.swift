import AVFoundation
import SoundAnalysis

/// Menyimpan suara ke berkas hanya saat ada orang berbicara.
/// Semua fungsi dan properti dipakai dari satu antrean yang sama (`queue`).
final class VoiceGate: NSObject, SNResultsObserving {
  static let sampleRate = 48_000.0
  static let format = AVAudioFormat(standardFormatWithSampleRate: sampleRate, channels: 1)!

  /// Suara sebelum ucapan terdeteksi yang ikut disimpan, agar kata pertama tidak terpotong.
  private static let preRoll = AVAudioFramePosition(2.5 * sampleRate)
  /// Lama hening sebelum kembali menunggu. Jeda berpikir yang pendek tetap terekam.
  private static let hold = AVAudioFramePosition(3 * sampleRate)
  /// Bila pengenal suara tidak memberi hasil selama ini, semuanya direkam: lebih baik berlebih daripada hilang.
  private static let patience = AVAudioFramePosition(5 * sampleRate)
  /// Sengaja rendah, karena melewatkan ucapan lebih merugikan daripada merekam sedikit bising.
  private static let threshold = 0.3
  private static let voices: Set<String> = ["speech", "shout", "yell", "whispering", "babble", "chatter", "laughter"]

  private let queue: DispatchQueue
  private var file: AVAudioFile?
  private var analyzer: SNAudioStreamAnalyzer?
  private var waiting: [AVAudioPCMBuffer] = []
  private var position: AVAudioFramePosition = 0
  private var lastVoice: AVAudioFramePosition?
  private var lastResult: AVAudioFramePosition = 0
  private var analyzerStart: AVAudioFramePosition = 0

  private(set) var isCapturing = false
  private(set) var savedFrames: AVAudioFramePosition = 0
  var savedMs: Double { Double(savedFrames) / Self.sampleRate * 1000 }

  init(url: URL, queue: DispatchQueue) throws {
    self.queue = queue
    file = try AVAudioFile(
      forWriting: url,
      settings: [
        AVFormatIDKey: kAudioFormatMPEG4AAC,
        AVSampleRateKey: Self.sampleRate,
        AVNumberOfChannelsKey: 1,
        AVEncoderBitRateKey: 64_000,
      ],
      commonFormat: .pcmFormatFloat32,
      interleaved: false)
    super.init()
    startAnalyzer()
  }

  private func startAnalyzer() {
    analyzer = nil
    analyzerStart = position
    lastResult = position
    guard let request = try? SNClassifySoundRequest(classifierIdentifier: .version1) else { return }
    request.windowDuration = CMTime(seconds: 1, preferredTimescale: 48_000)
    request.overlapFactor = 0.5
    let next = SNAudioStreamAnalyzer(format: Self.format)
    guard (try? next.add(request, withObserver: self)) != nil else { return }
    analyzer = next
  }

  /// Dipanggil setelah jeda: mulai lagi dari menunggu, tanpa sisa suara sebelum jeda.
  func reset() {
    waiting = []
    isCapturing = false
    lastVoice = nil
    startAnalyzer()
  }

  func process(_ buffer: AVAudioPCMBuffer) throws {
    analyzer?.analyze(buffer, atAudioFramePosition: position - analyzerStart)
    position += AVAudioFramePosition(buffer.frameLength)

    let blind = position - lastResult > Self.patience
    let speaking = lastVoice.map { position - $0 < Self.hold } ?? false
    if speaking || blind {
      isCapturing = true
      let early = waiting
      waiting = []
      for item in early { try write(item) }
      try write(buffer)
    } else {
      isCapturing = false
      waiting.append(buffer)
      var frames = waiting.reduce(AVAudioFramePosition(0)) { $0 + AVAudioFramePosition($1.frameLength) }
      while let first = waiting.first, frames - AVAudioFramePosition(first.frameLength) >= Self.preRoll {
        frames -= AVAudioFramePosition(first.frameLength)
        waiting.removeFirst()
      }
    }
    // Pengenal yang gagal dicoba lagi secara berkala; selama itu semuanya tetap direkam.
    if blind, analyzer == nil || position - analyzerStart > 6 * Self.patience {
      let keep = lastResult
      startAnalyzer()
      lastResult = keep
    }
  }

  private func write(_ buffer: AVAudioPCMBuffer) throws {
    try file?.write(from: buffer)
    savedFrames += AVAudioFramePosition(buffer.frameLength)
  }

  /// Menutup berkas supaya bisa dibaca.
  func close() {
    analyzer?.removeAllRequests()
    analyzer = nil
    file = nil
  }

  func request(_ request: SNRequest, didProduce result: SNResult) {
    guard let result = result as? SNClassificationResult else { return }
    let voice = result.classifications.contains { Self.voices.contains($0.identifier) && $0.confidence >= Self.threshold }
    let end = AVAudioFramePosition(result.timeRange.end.seconds * Self.sampleRate)
    let source = analyzer
    queue.async { [weak self] in
      guard let self, self.analyzer === source else { return }
      self.lastResult = self.analyzerStart + end
      if voice { self.lastVoice = self.analyzerStart + end }
    }
  }

  func request(_ request: SNRequest, didFailWithError error: Error) {
    queue.async { [weak self] in self?.analyzer = nil }
  }
}
