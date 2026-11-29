program KJVTruthTests;

{ ---------------------------------------------------------------------------
  KJVTruthTests - console checks for the counting engine (no GUI needed).

  Run:  tests\KJVTruthTests.exe [path\to\KJV.txt]
  It prints PASS/FAIL lines plus "COUNT" lines that tests\verify_counts.ps1
  compares against an independent regular-expression count of KJV.txt.
  Exit code 0 = every internal check passed.
  --------------------------------------------------------------------------- }

{$mode objfpc}{$H+}

uses
  Classes, SysUtils, BibleData, SearchEngine, CompareEngine, CrossRefs,
  NumberStats, PdfReport, VerseOfDay;

var
  Bible: TBible;
  Engine: TSearchEngine;
  Compare: TCompareEngine;
  XRefs: TCrossReferences;
  Failures: Integer = 0;
  Checks: Integer = 0;

procedure Check(Ok: Boolean; const What: string);
begin
  Inc(Checks);
  if Ok then
    WriteLn('PASS  ', What)
  else
  begin
    Inc(Failures);
    WriteLn('FAIL  ', What);
  end;
end;

function DefaultOptions: TSearchOptions;
begin
  Result.Mode := smAnyWord;
  Result.Scope := ssWholeBible;
  Result.ScopeBook := 0;
  Result.ScopeChapterIndex := 0;
  Result.IncludeStopWords := True;
  Result.CaseSensitive := False;
  Result.WholeWords := True;
  Result.IncludePossessives := True;
  Result.IncludeSupplied := True;
end;

{ Every internal total must agree with every breakdown. }
procedure CheckConsistency(R: TSearchResult; const Name: string);
var
  T, B, C, V, SumB, SumC, SumOT, SpanTotal: Integer;
  Spans: TMatchSpanArray;
begin
  for T := 0 to High(R.Terms) do
  begin
    SumB := 0;
    for B := 0 to High(R.Terms[T].PerBook) do Inc(SumB, R.Terms[T].PerBook[B]);
    SumC := 0;
    for C := 0 to High(R.Terms[T].PerChapter) do Inc(SumC, R.Terms[T].PerChapter[C]);
    SumOT := R.Terms[T].OTOccurrences + R.Terms[T].NTOccurrences;
    Check((SumB = R.Terms[T].Occurrences) and (SumC = R.Terms[T].Occurrences) and
      (SumOT = R.Terms[T].Occurrences),
      Format('%s: term "%s" book/chapter/testament totals agree (%d)',
        [Name, R.Terms[T].Display, R.Terms[T].Occurrences]));
  end;
  SumB := 0;
  for B := 0 to High(R.BookOcc) do Inc(SumB, R.BookOcc[B]);
  SumC := 0;
  for C := 0 to High(R.ChapterOcc) do Inc(SumC, R.ChapterOcc[C]);
  Check((SumB = R.TotalOccurrences) and (SumC = R.TotalOccurrences),
    Format('%s: matching-verse totals agree (%d)', [Name, R.TotalOccurrences]));
  // highlight spans must equal the counted occurrences in every matching verse
  SpanTotal := 0;
  for V := 0 to R.MatchCount - 1 do
  begin
    Spans := Engine.FindSpans(R, R.Verses[V]);
    Inc(SpanTotal, Length(Spans));
  end;
  Check(SpanTotal = R.TotalOccurrences,
    Format('%s: highlighted spans = occurrences (%d = %d)', [Name, SpanTotal, R.TotalOccurrences]));
end;

procedure EmitCounts(const Words: array of string; CaseSensitive: Boolean);
var
  Opt: TSearchOptions;
  R: TSearchResult;
  I: Integer;
begin
  Opt := DefaultOptions;
  Opt.CaseSensitive := CaseSensitive;
  for I := 0 to High(Words) do
  begin
    R := Engine.Execute(Words[I], Opt);
    try
      if Length(R.Terms) = 1 then
        WriteLn(Format('COUNT|%s|%s|%d|%d',
          [BoolToStr(CaseSensitive, 'cs', 'ci'), Words[I],
           R.Terms[0].Occurrences, R.Terms[0].VerseCount]));
      CheckConsistency(R, 'word ' + Words[I]);
    finally
      R.Free;
    end;
  end;
end;

procedure RunPhraseChecks;
var
  Opt: TSearchOptions;
  R, Poss, Plain: TSearchResult;
begin
  Opt := DefaultOptions;
  Opt.Mode := smPhrase;
  R := Engine.Execute('son of man', Opt);
  try
    WriteLn(Format('PHRASE|son of man|%d|%d', [R.Terms[0].Occurrences, R.MatchCount]));
    CheckConsistency(R, 'phrase son of man');
  finally
    R.Free;
  end;
  R := Engine.Execute('holy ghost', Opt);
  try
    WriteLn(Format('PHRASE|holy ghost|%d|%d', [R.Terms[0].Occurrences, R.MatchCount]));
    CheckConsistency(R, 'phrase holy ghost');
  finally
    R.Free;
  end;

  // all-words mode
  Opt := DefaultOptions;
  Opt.Mode := smAllWords;
  Opt.IncludeStopWords := False;
  R := Engine.Execute('faith hope charity', Opt);
  try
    Check(R.MatchCount > 0, Format('all words "faith hope charity" -> %d verses', [R.MatchCount]));
    CheckConsistency(R, 'all words faith hope charity');
  finally
    R.Free;
  end;

  // stop words are dropped when not wanted
  R := Engine.Execute('the and of', Opt);
  try
    Check((Length(R.Terms) = 0) and (R.Message <> ''), 'stop-word-only query is refused when stop words are off');
  finally
    R.Free;
  end;

  // substring + wildcard
  Opt := DefaultOptions;
  Opt.WholeWords := False;
  R := Engine.Execute('god', Opt);
  try
    WriteLn(Format('SUBSTR|god|%d|%d', [R.Terms[0].Occurrences, R.Terms[0].VerseCount]));
    CheckConsistency(R, 'substring god');
  finally
    R.Free;
  end;
  Opt := DefaultOptions;
  R := Engine.Execute('bless*', Opt);
  try
    WriteLn(Format('GLOB|bless*|%d|%d', [R.Terms[0].Occurrences, R.Terms[0].VerseCount]));
    CheckConsistency(R, 'wildcard bless*');
  finally
    R.Free;
  end;

  // possessive switch
  Opt := DefaultOptions;
  Opt.IncludePossessives := False;
  R := Engine.Execute('God', Opt);
  try
    WriteLn(Format('NOPOSS|god|%d|%d', [R.Terms[0].Occurrences, R.Terms[0].VerseCount]));
  finally
    R.Free;
  end;
  Opt := DefaultOptions;
  R := Engine.Execute('God''s', Opt);
  try
    WriteLn(Format('POSSONLY|god''s|%d|%d', [R.Terms[0].Occurrences, R.Terms[0].VerseCount]));
  finally
    R.Free;
  end;

  // possessives: plain + possessive-only must add up to the full count
  Opt := DefaultOptions;
  R := Engine.Execute('brother', Opt);
  try
    Opt.IncludePossessives := False;
    Check(R.Terms[0].Occurrences > 0, 'brother total > 0');
    Poss := Engine.Execute('brother''s', DefaultOptions);
    Plain := Engine.Execute('brother', Opt);
    try
      Check((Poss.Terms[0].Occurrences > 0) and
        (Plain.Terms[0].Occurrences + Poss.Terms[0].Occurrences = R.Terms[0].Occurrences),
        Format('brother: %d plain + %d possessive = %d total',
          [Plain.Terms[0].Occurrences, Poss.Terms[0].Occurrences, R.Terms[0].Occurrences]));
    finally
      Poss.Free;
      Plain.Free;
    end;
  finally
    R.Free;
  end;

  // supplied words switch
  Opt := DefaultOptions;
  Opt.IncludeSupplied := False;
  R := Engine.Execute('was', Opt);
  try
    WriteLn(Format('NOSUPPLIED|was|%d|%d', [R.Terms[0].Occurrences, R.Terms[0].VerseCount]));
  finally
    R.Free;
  end;

  // scope
  Opt := DefaultOptions;
  Opt.Scope := ssNewTestament;
  R := Engine.Execute('Jesus', Opt);
  try
    Check(R.Terms[0].OTOccurrences = 0, 'New Testament scope has no Old Testament hits');
  finally
    R.Free;
  end;
end;

procedure RunStructureChecks;
var
  C, V, Total: Integer;
  Ok: Boolean;
begin
  Check(Bible.VerseCount = 31102, Format('verse count = 31102 (%d)', [Bible.VerseCount]));
  Check(Length(Bible.Books) = 66, Format('book count = 66 (%d)', [Length(Bible.Books)]));
  Check(Length(Bible.Chapters) = 1189, Format('chapter count = 1189 (%d)', [Length(Bible.Chapters)]));
  Ok := True;
  for C := 0 to High(Bible.Chapters) do
    for V := Bible.Chapters[C].FirstVerse to Bible.Chapters[C].LastVerse do
      if Bible.Verses[V].Verse <> V - Bible.Chapters[C].FirstVerse + 1 then Ok := False;
  Check(Ok, 'verse numbers run 1..n in every chapter');
  Check(Bible.FindVerse(Bible.FindBook('Psalm'), 119, 176) >= 0, 'Psalm 119:176 exists');
  Check(Bible.FindVerse(Bible.FindBook('Psalm'), 119, 177) < 0, 'Psalm 119:177 does not exist');
  Check(Bible.Verses[Bible.FindVerse(Bible.FindBook('John'), 11, 35)].Text = 'Jesus wept.',
    'John 11:35 = "Jesus wept."');
  Total := 0;
  for V := 0 to Bible.VerseCount - 1 do Inc(Total, Length(Bible.Verses[V].Tokens));
  Check(Total = Bible.TotalTokens, Format('total words = %d', [Total]));
  WriteLn(Format('TOTALWORDS|%d', [Bible.TotalTokens]));
  WriteLn(Format('DISTINCTWORDS|%d|%d', [Bible.WordCount, Bible.ExactCount]));
end;

procedure RunCompareChecks;
var
  Opt: TCompareOptions;
  Sim: TSimilarArray;
  Ph: TPhraseArray;
  X: TXRefArray;
  V, I, Deut83: Integer;
  Found: Boolean;
begin
  Opt.IncludeStopWords := False;
  Opt.IncludeSupplied := True;
  Opt.MinSharedWords := 2;
  Opt.MinPhraseWords := 3;
  Opt.MaxResults := 200;
  Opt.OtherTestamentOnly := False;
  // Matthew 4:4 quotes Deuteronomy 8:3
  V := Bible.FindVerse(Bible.FindBook('Matthew'), 4, 4);
  Deut83 := Bible.FindVerse(Bible.FindBook('Deuteronomy'), 8, 3);
  Ph := Compare.FindSharedPhrases(V, Opt);
  Found := False;
  for I := 0 to High(Ph) do
    if Ph[I].Verse = Deut83 then
    begin
      Found := True;
      WriteLn('      shared phrase with Deut 8:3: "', Ph[I].Phrase, '" (', Ph[I].WordCount, ' words)');
    end;
  Check(Found, 'Matthew 4:4 shares a phrase with Deuteronomy 8:3');
  Sim := Compare.FindSimilar(V, Opt);
  Found := False;
  for I := 0 to High(Sim) do
    if Sim[I].Verse = Deut83 then Found := True;
  Check(Found, 'Deuteronomy 8:3 is among the verses similar to Matthew 4:4');
  if XRefs.Loaded then
  begin
    X := XRefs.Lookup(V, 0, False);
    Found := False;
    for I := 0 to High(X) do
      if (Deut83 >= X[I].StartVerse) and (Deut83 <= X[I].EndVerse) then Found := True;
    Check(Found, 'cross references link Matthew 4:4 and Deuteronomy 8:3');
    WriteLn(Format('XREFS|%d|skipped %d', [XRefs.Count, XRefs.Skipped]));
  end;
end;

procedure RunNumbersAndPdfChecks;
var
  V, I, B, C, VN: Integer;
  Rows: TNumberRowArray;
  AllExact: Boolean;
  Data: TResearchReportData;
  Opt: TCompareOptions;
  SOpt: TSearchOptions;
  SR: TSearchResult;
  PdfPath: string;
  FS: TFileStream;
  Header: array[0..4] of AnsiChar;
begin
  V := Bible.FindVerse(Bible.FindBook('Genesis'), 1, 1);
  Rows := BuildNumberStats(Bible, Engine, V, nil);
  Check(Length(Rows) > 10, Format('Genesis 1:1 number stats rows = %d', [Length(Rows)]));
  AllExact := True;
  for I := 0 to High(Rows) do
  begin
    if (Rows[I].Times3 <> Rows[I].Total * 3) or
       (Rows[I].Times7 <> Rows[I].Total * 7) or
       (Rows[I].Div3Quot * 3 + Rows[I].Div3Rem <> Rows[I].Total) or
       (Rows[I].Div7Quot * 7 + Rows[I].Div7Rem <> Rows[I].Total) then
      AllExact := False;
  end;
  Check(AllExact, 'all x3, /3, x7, /7 calculations and remainders are 100% exact');

  // Test PDF generation end-to-end
  Opt.IncludeStopWords := False;
  Opt.IncludeSupplied := True;
  Opt.MinSharedWords := 2;
  Opt.MinPhraseWords := 3;
  Opt.MaxResults := 20;
  Opt.OtherTestamentOnly := False;
  SOpt := DefaultOptions;
  SR := Engine.Execute('God', SOpt);
  PdfPath := ExtractFilePath(ParamStr(0)) + 'test_report.pdf';
  try
    Data.Bible := Bible;
    Data.Engine := Engine;
    Data.XRefs := XRefs;
    Data.VerseIndex := V;
    Data.Similar := Compare.FindSimilar(V, Opt);
    Data.Phrases := Compare.FindSharedPhrases(V, Opt);
    Data.CrossRefs := XRefs.Lookup(V, 10, False);
    Data.StatsResult := SR;
    Data.IsUserSearch := True;
    Data.MaxSearchVerses := 10;
    Data.NumberRows := BuildNumberStats(Bible, Engine, V, SR);
    ExportResearchPdf(PdfPath, Data);
    Check(FileExists(PdfPath), 'PDF report file created');
    FS := TFileStream.Create(PdfPath, fmOpenRead);
    try
      Check(FS.Size > 2000, Format('PDF report size = %d bytes', [FS.Size]));
      FS.ReadBuffer(Header, 5);
      Check(Copy(Header, 1, 5) = '%PDF-', 'PDF report has valid %PDF- header');
    finally
      FS.Free;
    end;
  finally
    SR.Free;
    if FileExists(PdfPath) then DeleteFile(PdfPath);
  end;

  // Verify all 60 Verse of the Day references resolve cleanly
  AllExact := True;
  for I := 0 to VOTD_COUNT - 1 do
    if not Bible.ParseReference(VOTD_REFS[I], B, C, VN) then AllExact := False;
  Check(AllExact, Format('all %d Verse of the Day references are valid KJV verses', [VOTD_COUNT]));
  WriteLn('VOTD_TODAY|', VerseOfDayRef(Date));
end;

var
  Path, XPath: string;
  Stops: TStringList;
begin
  if ParamCount >= 1 then Path := ParamStr(1)
  else Path := ExtractFilePath(ParamStr(0)) + '..' + PathDelim + 'KJV.txt';
  XPath := ExtractFilePath(Path) + 'cross_references.txt';
  Bible := TBible.Create;
  Stops := TStringList.Create;
  try
    Bible.LoadFromFile(Path);
    Engine := TSearchEngine.Create(Bible);
    Stops.CommaText := 'the,and,of,to,in,a,that,is,for,as,it,be,he,his,i,unto,shall,they,with,all';
    Engine.SetStopWords(Stops);
    Compare := TCompareEngine.Create(Bible, Engine);
    XRefs := TCrossReferences.Create(Bible);
    XRefs.LoadFromFile(XPath);

    RunStructureChecks;
    EmitCounts(['God', 'LORD', 'Jesus', 'Christ', 'love', 'faith', 'grace', 'the',
      'and', 'heaven', 'Israel', 'David', 'Moses', 'spirit', 'joint-heirs', 'God-ward',
      'sin', 'blood', 'amen', 'selah', 'hell', 'mercy', 'truth', 'word', 'light'], False);
    EmitCounts(['God', 'GOD', 'god', 'LORD', 'Lord', 'lord', 'Spirit', 'spirit'], True);
    RunPhraseChecks;
    RunCompareChecks;
    RunNumbersAndPdfChecks;
    WriteLn;
    WriteLn(Format('%d checks, %d failures', [Checks, Failures]));
  finally
    Stops.Free;
    XRefs.Free;
    Compare.Free;
    Engine.Free;
    Bible.Free;
  end;
  if Failures > 0 then Halt(1);
end.
