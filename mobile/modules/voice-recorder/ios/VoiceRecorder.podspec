Pod::Spec.new do |s|
  s.name           = 'VoiceRecorder'
  s.version        = '1.0.0'
  s.summary        = 'Perekam yang hanya menyimpan saat ada orang berbicara'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'Jendela Cakra Digital'
  s.homepage       = 'https://recapp.jcdigital.co.id'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'AVFoundation', 'SoundAnalysis'
  s.source_files   = '**/*.swift'
end
