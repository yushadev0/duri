Pod::Spec.new do |s|
  s.name           = 'DuriNative'
  s.version        = '1.0.0'
  s.summary        = "Duri Mobile's own native code"
  s.description    = "Duri Mobile's own native code"
  s.license        = 'MIT'
  s.author         = 'yushadev0'
  s.homepage       = 'https://github.com/yushadev0/duri'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/yushadev0/duri.git' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
