$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName System.Speech
$engine = [System.Speech.Recognition.SpeechRecognitionEngine]::new([cultureinfo]'zh-CN')
$pcm = New-Object System.IO.MemoryStream
try {
  $engine.LoadGrammar([System.Speech.Recognition.DictationGrammar]::new())
  [Console]::OpenStandardInput().CopyTo($pcm)
  $pcm.Position = 0
  $format = [System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
  $engine.SetInputToAudioStream($pcm,$format)
  $lines = @()
  for($i=0; $i -lt 60; $i++) {
    try {$phrase = $engine.Recognize([TimeSpan]::FromSeconds(12))}
    catch [System.InvalidOperationException] {
      if($pcm.Position -ge $pcm.Length){break}
      throw
    }
    if($null -eq $phrase){break}
    if($phrase.Text){$lines += $phrase.Text}
  }
  [Console]::Write($lines -join [char]0x3002)
} finally {
  $engine.Dispose()
  $pcm.Dispose()
}
