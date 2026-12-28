Pod::Spec.new do |s|
  s.name           = 'ReaderNative'
  s.version        = '1.0.0'
  s.summary        = 'Speech, on-device translation and document scanning'
  s.author         = 'Ibrahim Adel Elkerdawy'
  s.homepage       = 'https://github.com/IbrahimAdelDev/pdf-reader'
  s.license        = 'MIT'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/IbrahimAdelDev/pdf-reader.git' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.dependency 'GoogleMLKit/Translate', '~> 9.0'
  s.frameworks = 'AVFoundation', 'VisionKit'
  s.libraries = 'z'
  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
