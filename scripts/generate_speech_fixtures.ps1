Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer

$aiFile = "storage/test_corpus/ai_lecture_speech.wav"
$synth.SetOutputToWaveFile($aiFile)
$synth.Speak("This lecture covers artificial intelligence, multi-head transformer self-attention mechanisms, and dense vector embeddings.")

$dbFile = "storage/test_corpus/db_lecture_speech.wav"
$synth.SetOutputToWaveFile($dbFile)
$synth.Speak("This lecture explains relational database management systems, balanced B-Trees, write ahead logging, and ACID transaction durability.")

$synth.Dispose()
Write-Host "Generated real spoken speech fixtures successfully."
