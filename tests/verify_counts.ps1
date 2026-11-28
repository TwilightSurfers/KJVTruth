<#
 verify_counts.ps1 - independent accuracy check.

 Runs tests\KJVTruthTests.exe, then recounts every "COUNT|..." and "PHRASE|..."
 line with plain regular expressions straight over KJV.txt (a completely
 different code path from the Pascal engine). Any difference is reported and
 the script exits with code 1.

 Usage (from the repo root):  powershell -File tests\verify_counts.ps1
#>
$root = Split-Path -Parent $PSScriptRoot
$kjv  = Join-Path $root 'KJV.txt'
$exe  = Join-Path $PSScriptRoot 'KJVTruthTests.exe'
if (-not (Test-Path $exe)) { Write-Error 'Build tests\KJVTruthTests.exe first (see BUILDING.md).'; exit 2 }

$out = & $exe $kjv
$verses = New-Object System.Collections.Generic.List[string]
foreach ($line in [IO.File]::ReadAllLines($kjv, [Text.Encoding]::UTF8) | Select-Object -Skip 2) {
    $t = $line.IndexOf("`t")
    if ($t -gt 0) { $verses.Add($line.Substring($t + 1)) }
}
Write-Host ("Verses read independently: {0}" -f $verses.Count)

function Count-Word([string]$word, [bool]$cs) {
    $opt = if ($cs) { [Text.RegularExpressions.RegexOptions]::None } else { [Text.RegularExpressions.RegexOptions]::IgnoreCase }
    $esc = [regex]::Escape($word)
    $re  = New-Object Text.RegularExpressions.Regex("(?<![A-Za-z]|[A-Za-z]-)$esc(?![A-Za-z]|-[A-Za-z])", $opt)
    $occ = 0; $vs = 0
    foreach ($v in $verses) { $m = $re.Matches($v).Count; if ($m -gt 0) { $occ += $m; $vs++ } }
    return @($occ, $vs)
}
function Count-Phrase([string]$phrase) {
    $parts = ($phrase -split ' ') | ForEach-Object { [regex]::Escape($_) }
    $re = New-Object Text.RegularExpressions.Regex(("(?<![A-Za-z])" + ($parts -join "[^A-Za-z]+") + "(?![A-Za-z])"), 'IgnoreCase')
    $occ = 0; $vs = 0
    foreach ($v in $verses) { $m = $re.Matches($v).Count; if ($m -gt 0) { $occ += $m; $vs++ } }
    return @($occ, $vs)
}

$bad = 0; $n = 0
foreach ($l in $out) {
    $p = $l -split '\|'
    if ($p[0] -eq 'COUNT') {
        $r = Count-Word $p[2] ($p[1] -eq 'cs')
        $n++
        if ($r[0] -ne [int]$p[3] -or $r[1] -ne [int]$p[4]) { $bad++; Write-Host "MISMATCH $($p[1]) '$($p[2])': engine $($p[3])/$($p[4]) regex $($r[0])/$($r[1])" -ForegroundColor Red }
        else { Write-Host ("OK  {0,-2} {1,-12} {2,6} occurrences in {3,6} verses" -f $p[1], $p[2], $r[0], $r[1]) }
    }
    elseif ($p[0] -eq 'PHRASE') {
        $r = Count-Phrase $p[1]
        $n++
        if ($r[0] -ne [int]$p[2] -or $r[1] -ne [int]$p[3]) { $bad++; Write-Host "MISMATCH phrase '$($p[1])': engine $($p[2])/$($p[3]) regex $($r[0])/$($r[1])" -ForegroundColor Red }
        else { Write-Host ("OK  phrase {0,-12} {1,6} occurrences in {2,6} verses" -f $p[1], $r[0], $r[1]) }
    }
}
Write-Host ("{0} independent comparisons, {1} mismatches" -f $n, $bad)
if ($bad -gt 0) { exit 1 }
