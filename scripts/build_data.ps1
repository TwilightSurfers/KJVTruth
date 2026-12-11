<#
  build_data.ps1 - Prepares static assets for KJV Truth Web Edition (Cloudflare Pages).

  1. Copies KJV.txt -> web/data/KJV.txt
  2. Packs cross_references.txt (8.3 MB text) -> web/data/xrefs.bin (~2.7 MB binary, ~0.9 MB Brotli)
     Binary format:
       Header (8 bytes): ASCII "KXRF" + uint32 count (little-endian)
       Records (8 bytes each): uint16 FromVerse, uint16 ToStart, uint16 ToEnd, int16 Votes
  3. Copies multi-DPI PNG icons from assets/icons/ -> web/icons/ and KJVTruth.ico -> web/favicon.ico
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$webDir = Join-Path $root 'web'
$dataDir = Join-Path $webDir 'data'
$iconDir = Join-Path $webDir 'icons'
New-Item -ItemType Directory -Force $dataDir, $iconDir | Out-Null

# 1. Copy KJV.txt
$kjvSrc = Join-Path $root 'KJV.txt'
$kjvDst = Join-Path $dataDir 'KJV.txt'
Copy-Item $kjvSrc $kjvDst -Force

# 2. Index verse references from KJV.txt so OSIS ids map to 0..31101
$osis = @(
  'Gen','Exod','Lev','Num','Deut','Josh','Judg','Ruth','1Sam','2Sam',
  '1Kgs','2Kgs','1Chr','2Chr','Ezra','Neh','Esth','Job','Ps','Prov',
  'Eccl','Song','Isa','Jer','Lam','Ezek','Dan','Hos','Joel','Amos',
  'Obad','Jonah','Mic','Nah','Hab','Zeph','Hag','Zech','Mal',
  'Matt','Mark','Luke','John','Acts','Rom','1Cor','2Cor','Gal','Eph',
  'Phil','Col','1Thess','2Thess','1Tim','2Tim','Titus','Phlm','Heb',
  'Jas','1Pet','2Pet','1John','2John','3John','Jude','Rev'
)
$verseMap = @{}
$bookIndex = -1
$lastBook = ''
$vIdx = 0
foreach ($line in [IO.File]::ReadAllLines($kjvSrc, [Text.Encoding]::UTF8)) {
  $tab = $line.IndexOf("`t")
  if ($tab -le 0) { continue }
  $ref = $line.Substring(0, $tab)
  $colon = $ref.LastIndexOf(':')
  if ($colon -le 0) { continue }
  $sp = $ref.LastIndexOf(' ', $colon)
  if ($sp -le 0) { continue }
  $bName = $ref.Substring(0, $sp)
  $chap = $ref.Substring($sp + 1, $colon - $sp - 1)
  $ver = $ref.Substring($colon + 1)
  if ($bName -ne $lastBook) {
    $bookIndex++
    $lastBook = $bName
  }
  $key = "$($osis[$bookIndex]).$chap.$ver"
  $verseMap[$key] = $vIdx
  $vIdx++
}
Write-Host "Indexed $vIdx verses across $($bookIndex + 1) books."

# 3. Pack cross_references.txt -> web/data/xrefs.bin
$xrefSrc = Join-Path $root 'cross_references.txt'
$xrefDst = Join-Path $dataDir 'xrefs.bin'
$records = New-Object 'System.Collections.Generic.List[uint16]'
$votesList = New-Object 'System.Collections.Generic.List[int16]'
$skipped = 0

foreach ($line in [IO.File]::ReadAllLines($xrefSrc, [Text.Encoding]::UTF8)) {
  if ([string]::IsNullOrEmpty($line) -or $line[0] -eq '#' -or $line.StartsWith('From')) { continue }
  $parts = $line -split "`t"
  if ($parts.Length -lt 2) { $skipped++; continue }
  $fromKey = $parts[0]
  if (-not $verseMap.ContainsKey($fromKey)) { $skipped++; continue }
  $fId = $verseMap[$fromKey]
  $toPart = $parts[1]
  $dash = $toPart.IndexOf('-')
  if ($dash -gt 0) {
    $aKey = $toPart.Substring(0, $dash)
    $zKey = $toPart.Substring($dash + 1)
  } else {
    $aKey = $toPart
    $zKey = $toPart
  }
  if (-not $verseMap.ContainsKey($aKey) -or -not $verseMap.ContainsKey($zKey)) { $skipped++; continue }
  $aId = $verseMap[$aKey]
  $zId = $verseMap[$zKey]
  if ($zId -lt $aId) { $skipped++; continue }
  $votes = 0
  if ($parts.Length -ge 3) { [void][int]::TryParse($parts[2].Trim(), [ref]$votes) }
  if ($votes -gt 32767) { $votes = 32767 }
  if ($votes -lt -32768) { $votes = -32768 }
  $records.Add([uint16]$fId)
  $records.Add([uint16]$aId)
  $records.Add([uint16]$zId)
  $votesList.Add([int16]$votes)
}

$count = $votesList.Count
$fs = [IO.File]::Create($xrefDst)
$bw = New-Object IO.BinaryWriter($fs)
$bw.Write([Text.Encoding]::ASCII.GetBytes('KXRF'))
$bw.Write([uint32]$count)
for ($i = 0; $i -lt $count; $i++) {
  $bw.Write($records[$i * 3])
  $bw.Write($records[$i * 3 + 1])
  $bw.Write($records[$i * 3 + 2])
  $bw.Write($votesList[$i])
}
$bw.Close()
$fs.Close()
Write-Host ("Packed {0} cross-references ({1} skipped) -> {2} ({3:N0} bytes)" -f $count, $skipped, $xrefDst, (Get-Item $xrefDst).Length)

# 4. Copy icons & favicon
Copy-Item (Join-Path $root 'assets\icons\*.png') $iconDir -Force
Copy-Item (Join-Path $root 'KJVTruth.ico') (Join-Path $webDir 'favicon.ico') -Force
Write-Host ("Copied {0} icons + favicon.ico." -f (Get-ChildItem $iconDir -Filter *.png).Count)
