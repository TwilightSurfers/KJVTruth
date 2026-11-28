unit PdfReport;

{ ---------------------------------------------------------------------------
  PdfReport - exports a multi-page PDF research report using FPC's built-in
  fppdf unit (no external packages or font files required).

  Includes:
    1. Selected verse and context
    2. Words in verse & Numbers (3 & 7) analysis
    3. Similar verses
    4. Shared phrases
    5. Cross references
    6. Counts summary, Counts by book, Counts by chapter
    7. Active search results (if a search is active)
  --------------------------------------------------------------------------- }

{$mode objfpc}{$H+}

interface

uses
  Classes, SysUtils, Math, fpPDF,
  BibleData, SearchEngine, CompareEngine, CrossRefs, NumberStats;

type
  TResearchReportData = record
    Bible: TBible;
    Engine: TSearchEngine;
    XRefs: TCrossReferences;
    VerseIndex: Integer;
    Similar: TSimilarArray;
    Phrases: TPhraseArray;
    CrossRefs: TXRefArray;
    StatsResult: TSearchResult;   // either active search or verse-word study
    IsUserSearch: Boolean;        // True if StatsResult came from the search box
    MaxSearchVerses: Integer;
    NumberRows: TNumberRowArray;
  end;

procedure ExportResearchPdf(const AFileName: string; const Data: TResearchReportData);

implementation

const
  PAGE_W = 215.9;     // US Letter width in mm
  PAGE_H = 279.4;     // US Letter height in mm
  MARGIN_L = 15.0;
  MARGIN_R = 15.0;
  MARGIN_T = 16.0;
  MARGIN_B = 16.0;
  CONTENT_W = PAGE_W - MARGIN_L - MARGIN_R;

  COL_NAVY  = $1B365D;
  COL_RED   = $8B0000;
  COL_GRAY  = $555555;
  COL_RULE  = $CCCCCC;
  COL_TEXT  = $111111;

type
  TPdfWriter = class
  private
    Doc: TPDFDocument;
    Sec: TPDFSection;
    Page: TPDFPage;
    FontReg, FontBold, FontItalic, FontMono, FontMonoBold: Integer;
    Y: TPDFFloat;
    PageNum: Integer;
    HeaderTitle: string;
    procedure NewPage;
    procedure EnsureSpace(NeededMm: TPDFFloat);
    function CleanText(const S: string): string;
    procedure WriteWrapped(const S: string; X, MaxWidthMm: TPDFFloat;
      AFont, ASize: Integer; AColor: TARGBColor; LineH: TPDFFloat;
      CharsPerLine: Integer);
  public
    constructor Create(const ATitle: string);
    destructor Destroy; override;
    procedure AddTitleBanner(const MainTitle, SubTitle: string);
    procedure AddSectionHeader(const Title: string);
    procedure AddSubHeader(const Title: string);
    procedure AddBodyLine(const S: string; AColor: TARGBColor = COL_TEXT; Italic: Boolean = False);
    procedure AddMonoLine(const S: string; Bold: Boolean = False; AColor: TARGBColor = COL_TEXT);
    procedure AddGap(Mm: TPDFFloat = 3.0);
    procedure FinalizeAndSave(const AFileName: string);
  end;

function GroupInt(N: Int64): string;
begin
  Result := FormatFloat('#,##0', N);
end;

{ TPdfWriter }

constructor TPdfWriter.Create(const ATitle: string);
begin
  inherited Create;
  HeaderTitle := ATitle;
  Doc := TPDFDocument.Create(nil);
  Doc.Options := [poPageOriginAtTop, poNoEmbeddedFonts, poCompressText];
  Doc.DefaultPaperType := ptLetter;
  Doc.DefaultOrientation := ppoPortrait;
  Doc.DefaultUnitOfMeasure := uomMillimeters;
  Doc.Infos.Title := ATitle;
  Doc.Infos.Author := 'Elmer Twilley Jr. (Twilight Surfers Development)';
  Doc.Infos.Producer := 'KJV Truth';
  Doc.Infos.CreationDate := Now;
  Doc.StartDocument;

  FontReg := Doc.AddFont('Helvetica');
  FontBold := Doc.AddFont('Helvetica-Bold');
  FontItalic := Doc.AddFont('Helvetica-Oblique');
  FontMono := Doc.AddFont('Courier');
  FontMonoBold := Doc.AddFont('Courier-Bold');

  Sec := Doc.Sections.AddSection;
  PageNum := 0;
  NewPage;
end;

destructor TPdfWriter.Destroy;
begin
  Doc.Free;
  inherited Destroy;
end;

function TPdfWriter.CleanText(const S: string): string;
var
  T: string;
  I: Integer;
begin
  // Convert UTF-8 curly quotes and em-dash to standard WinAnsi ASCII
  T := NormalizeApostrophes(S);
  T := StringReplace(T, #$E2#$80#$94, ' -- ', [rfReplaceAll]); // em-dash
  T := StringReplace(T, #$E2#$80#$93, '-', [rfReplaceAll]);    // en-dash
  T := StringReplace(T, #$E2#$80#$9C, '"', [rfReplaceAll]);    // left double quote
  T := StringReplace(T, #$E2#$80#$9D, '"', [rfReplaceAll]);    // right double quote
  T := StringReplace(T, #9, '    ', [rfReplaceAll]);
  Result := '';
  for I := 1 to Length(T) do
    if (Ord(T[I]) >= 32) and (Ord(T[I]) <= 126) then
      Result := Result + T[I]
    else if T[I] in [#10, #13] then
      Result := Result + ' ';
end;

procedure TPdfWriter.NewPage;
begin
  Page := Doc.Pages.AddPage;
  Page.PaperType := ptLetter;
  Page.Orientation := ppoPortrait;
  Page.UnitOfMeasure := uomMillimeters;
  Sec.AddPage(Page);
  Inc(PageNum);
  Y := MARGIN_T;
  if PageNum > 1 then
  begin
    Page.SetFont(FontItalic, 8);
    Page.SetColor(COL_GRAY, False);
    Page.WriteText(MARGIN_L, 10.5, CleanText(HeaderTitle));
    Page.SetColor(COL_RULE, True);
    Page.DrawLine(MARGIN_L, 12.0, PAGE_W - MARGIN_R, 12.0, 0.25);
  end;
end;

procedure TPdfWriter.EnsureSpace(NeededMm: TPDFFloat);
begin
  if Y + NeededMm > PAGE_H - MARGIN_B then
    NewPage;
end;

procedure TPdfWriter.WriteWrapped(const S: string; X, MaxWidthMm: TPDFFloat;
  AFont, ASize: Integer; AColor: TARGBColor; LineH: TPDFFloat;
  CharsPerLine: Integer);
var
  Clean, Rem, Chunk: string;
  Cut, I: Integer;
begin
  Clean := CleanText(S);
  if Clean = '' then
  begin
    EnsureSpace(LineH);
    Y := Y + LineH;
    Exit;
  end;
  Rem := Clean;
  while Rem <> '' do
  begin
    if Length(Rem) <= CharsPerLine then
    begin
      Chunk := Rem;
      Rem := '';
    end
    else
    begin
      Cut := CharsPerLine;
      for I := CharsPerLine downto Max(1, CharsPerLine - 25) do
        if Rem[I] = ' ' then
        begin
          Cut := I;
          Break;
        end;
      Chunk := TrimRight(Copy(Rem, 1, Cut));
      Rem := TrimLeft(Copy(Rem, Cut + 1, MaxInt));
    end;
    EnsureSpace(LineH);
    Page.SetFont(AFont, ASize);
    Page.SetColor(AColor, False);
    Page.WriteText(X, Y, Chunk);
    Y := Y + LineH;
  end;
  if MaxWidthMm < 0 then Exit; // keep parameter clean
end;

procedure TPdfWriter.AddTitleBanner(const MainTitle, SubTitle: string);
begin
  EnsureSpace(18.0);
  Page.SetFont(FontBold, 16);
  Page.SetColor(COL_NAVY, False);
  Page.WriteText(MARGIN_L, Y, CleanText(MainTitle));
  Y := Y + 6.5;
  Page.SetFont(FontItalic, 9);
  Page.SetColor(COL_GRAY, False);
  Page.WriteText(MARGIN_L, Y, CleanText(SubTitle));
  Y := Y + 3.5;
  Page.SetColor(COL_NAVY, True);
  Page.DrawLine(MARGIN_L, Y, PAGE_W - MARGIN_R, Y, 0.6);
  Y := Y + 5.5;
end;

procedure TPdfWriter.AddSectionHeader(const Title: string);
begin
  EnsureSpace(12.0);
  Y := Y + 2.5;
  Page.SetFont(FontBold, 12);
  Page.SetColor(COL_RED, False);
  Page.WriteText(MARGIN_L, Y, CleanText(Title));
  Y := Y + 2.0;
  Page.SetColor(COL_RULE, True);
  Page.DrawLine(MARGIN_L, Y, PAGE_W - MARGIN_R, Y, 0.3);
  Y := Y + 4.5;
end;

procedure TPdfWriter.AddSubHeader(const Title: string);
begin
  EnsureSpace(7.0);
  Page.SetFont(FontBold, 9);
  Page.SetColor(COL_NAVY, False);
  Page.WriteText(MARGIN_L, Y, CleanText(Title));
  Y := Y + 4.2;
end;

procedure TPdfWriter.AddBodyLine(const S: string; AColor: TARGBColor; Italic: Boolean);
var
  F: Integer;
begin
  if Italic then F := FontItalic else F := FontReg;
  WriteWrapped(S, MARGIN_L + 2.0, CONTENT_W - 2.0, F, 9, AColor, 4.1, 100);
end;

procedure TPdfWriter.AddMonoLine(const S: string; Bold: Boolean; AColor: TARGBColor);
var
  F: Integer;
begin
  if Bold then F := FontMonoBold else F := FontMono;
  EnsureSpace(3.6);
  Page.SetFont(F, 7);
  Page.SetColor(AColor, False);
  Page.WriteText(MARGIN_L, Y, Copy(CleanText(S), 1, 122));
  Y := Y + 3.4;
end;

procedure TPdfWriter.AddGap(Mm: TPDFFloat);
begin
  Y := Y + Mm;
end;

procedure TPdfWriter.FinalizeAndSave(const AFileName: string);
var
  I, TotalPages: Integer;
  P: TPDFPage;
begin
  TotalPages := Doc.Pages.Count;
  for I := 0 to TotalPages - 1 do
  begin
    P := Doc.Pages[I];
    P.SetColor(COL_RULE, True);
    P.DrawLine(MARGIN_L, PAGE_H - 12.0, PAGE_W - MARGIN_R, PAGE_H - 12.0, 0.25);
    P.SetFont(FontItalic, 8);
    P.SetColor(COL_GRAY, False);
    P.WriteText(MARGIN_L, PAGE_H - 8.5,
      'KJV Truth - Elmer Twilley Jr. (Twilight Surfers Development)');
    P.WriteText(PAGE_W - MARGIN_R - 22.0, PAGE_H - 8.5,
      Format('Page %d of %d', [I + 1, TotalPages]));
  end;
  Doc.SaveToFile(AFileName);
end;

{ ---- public export routine ----------------------------------------------- }

procedure ExportResearchPdf(const AFileName: string; const Data: TResearchReportData);
var
  W: TPdfWriter;
  Ref, Sub, Dir, InV: string;
  I, V, Shown: Integer;
  SumLines: TStringList;
  R: TSearchResult;
  B, CI: Integer;
begin
  if (Data.Bible = nil) or (Data.VerseIndex < 0) then
    raise Exception.Create('No verse is selected.');

  Ref := Data.Bible.VerseRef(Data.VerseIndex);
  Sub := Format('Generated %s  |  King James Bible (Pure Cambridge Edition)',
    [FormatDateTime('yyyy-mm-dd hh:nn', Now)]);

  W := TPdfWriter.Create('KJV Truth Research Report - ' + Ref);
  try
    W.AddTitleBanner('KJV Truth Research Report: ' + Ref, Sub);

    // 1. Selected Verse
    W.AddSectionHeader('1. Selected Verse');
    W.AddSubHeader(Ref);
    W.AddBodyLine(Data.Bible.Verses[Data.VerseIndex].Text);
    W.AddGap(2.0);

    // 2. Words in Verse & Numbers (3 & 7) Analysis
    W.AddSectionHeader('2. Word Totals & Number 3 / Number 7 Analysis');
    if Length(Data.NumberRows) = 0 then
      W.AddBodyLine('No numeric data available.', COL_GRAY, True)
    else
    begin
      W.AddMonoLine(Format('%-34s %5s %9s %10s %-15s %10s %-15s %s',
        ['Item / Word', 'Verse', 'Total', 'x 3', '/ 3', 'x 7', '/ 7', 'Divisibility']),
        True, COL_NAVY);
      W.AddMonoLine(StringOfChar('-', 120), False, COL_GRAY);
      for I := 0 to High(Data.NumberRows) do
      begin
        if Data.NumberRows[I].InVerse > 0 then
          InV := IntToStr(Data.NumberRows[I].InVerse)
        else
          InV := '-';
        W.AddMonoLine(Format('%-34s %5s %9s %10s %-15s %10s %-15s %s',
          [Copy(Data.NumberRows[I].LabelText, 1, 34), InV,
           GroupInt(Data.NumberRows[I].Total),
           GroupInt(Data.NumberRows[I].Times3),
           FormatDiv(Data.NumberRows[I].Total, 3),
           GroupInt(Data.NumberRows[I].Times7),
           FormatDiv(Data.NumberRows[I].Total, 7),
           Copy(Data.NumberRows[I].Note, 1, 24)]),
          Data.NumberRows[I].Exact21 or Data.NumberRows[I].Exact7,
          COL_TEXT);
      end;
    end;
    W.AddGap(2.0);

    // 3. Similar Verses
    W.AddSectionHeader(Format('3. Similar Verses (%d)', [Length(Data.Similar)]));
    if Length(Data.Similar) = 0 then
      W.AddBodyLine('No similar verses found with the current Compare options.', COL_GRAY, True)
    else
      for I := 0 to High(Data.Similar) do
      begin
        W.AddSubHeader(Format('%s  |  %s%% similar  |  %d shared words',
          [Data.Bible.VerseRef(Data.Similar[I].Verse),
           FormatFloat('0.0', Data.Similar[I].Score),
           Data.Similar[I].SharedCount]));
        W.AddBodyLine(Data.Bible.Verses[Data.Similar[I].Verse].Text);
        W.AddBodyLine('Shared: ' + Data.Similar[I].SharedWords, COL_GRAY, True);
        W.AddGap(1.5);
      end;

    // 4. Shared Phrases
    W.AddSectionHeader(Format('4. Shared Phrases (%d)', [Length(Data.Phrases)]));
    if Length(Data.Phrases) = 0 then
      W.AddBodyLine('No shared phrases found with the current Compare options.', COL_GRAY, True)
    else
      for I := 0 to High(Data.Phrases) do
      begin
        W.AddSubHeader(Format('%s  |  %d consecutive words (%d significant)',
          [Data.Bible.VerseRef(Data.Phrases[I].Verse),
           Data.Phrases[I].WordCount, Data.Phrases[I].ContentWords]));
        W.AddBodyLine(Data.Bible.Verses[Data.Phrases[I].Verse].Text);
        W.AddBodyLine('Shared phrase: "' + Data.Phrases[I].Phrase + '"', COL_GRAY, True);
        W.AddGap(1.5);
      end;

    // 5. Cross References
    W.AddSectionHeader(Format('5. Cross References (%d)', [Length(Data.CrossRefs)]));
    if (Data.XRefs = nil) or (not Data.XRefs.Loaded) then
      W.AddBodyLine('cross_references.txt is not loaded.', COL_GRAY, True)
    else if Length(Data.CrossRefs) = 0 then
      W.AddBodyLine('No cross references found with the current options.', COL_GRAY, True)
    else
      for I := 0 to High(Data.CrossRefs) do
      begin
        if Data.Bible.IsNewTestament(Data.Bible.Verses[Data.CrossRefs[I].StartVerse].Book) then
          Dir := 'NT'
        else
          Dir := 'OT';
        W.AddSubHeader(Format('%s  |  %s  |  %s  |  %d votes',
          [Data.XRefs.RangeRef(Data.CrossRefs[I].StartVerse, Data.CrossRefs[I].EndVerse),
           DirectionText(Data.CrossRefs[I].Direction), Dir, Data.CrossRefs[I].Votes]));
        for V := Data.CrossRefs[I].StartVerse to Min(Data.CrossRefs[I].EndVerse, Data.CrossRefs[I].StartVerse + 5) do
          W.AddBodyLine(Data.Bible.Verses[V].Text);
        if Data.CrossRefs[I].EndVerse > Data.CrossRefs[I].StartVerse + 5 then
          W.AddBodyLine('... range continues', COL_GRAY, True);
        W.AddGap(1.5);
      end;

    // 6. Counts Summary, By Book, By Chapter
    R := Data.StatsResult;
    if (R <> nil) and (R.Message = '') then
    begin
      if Data.IsUserSearch then
        W.AddSectionHeader('6. Search Counts Summary ("' + R.Query + '")')
      else
        W.AddSectionHeader('6. Verse Words Counts Summary (' + Ref + ')');

      SumLines := TStringList.Create;
      try
        Data.Engine.WriteSummary(R, SumLines);
        for I := 0 to SumLines.Count - 1 do
          W.AddMonoLine(SumLines[I]);
      finally
        SumLines.Free;
      end;
      W.AddGap(2.0);

      // Counts by Book
      W.AddSectionHeader('7. Counts by Book');
      W.AddMonoLine(Format('%-22s %8s %10s %12s %16s',
        ['Book', 'Verses', 'Hits', '% of hits', 'Hits / 1,000 w']), True, COL_NAVY);
      W.AddMonoLine(StringOfChar('-', 74), False, COL_GRAY);
      for B := 0 to High(Data.Bible.Books) do
      begin
        if R.BookOcc[B] = 0 then Continue;
        W.AddMonoLine(Format('%-22s %8s %10s %12s %16s',
          [Copy(Data.Bible.Books[B].Name, 1, 22),
           GroupInt(R.BookVerses[B]),
           GroupInt(R.BookOcc[B]),
           Percent(R.BookOcc[B], R.TotalOccurrences),
           FormatFloat('0.00', R.BookOcc[B] * 1000.0 / Max(1, Data.Bible.Books[B].TokenCount))]));
      end;
      W.AddMonoLine(StringOfChar('-', 74), False, COL_GRAY);
      W.AddMonoLine(Format('%-22s %8s %10s %12s %16s',
        ['TOTAL', GroupInt(R.MatchCount), GroupInt(R.TotalOccurrences),
         '100.00%', FormatFloat('0.00', R.TotalOccurrences * 1000.0 / Max(1, R.ScopeTokens))]),
        True, COL_NAVY);
      W.AddGap(2.0);

      // Counts by Chapter
      W.AddSectionHeader('8. Counts by Chapter');
      W.AddMonoLine(Format('%-22s %8s %10s %12s %16s',
        ['Chapter', 'Verses', 'Hits', '% of hits', 'Hits / 1,000 w']), True, COL_NAVY);
      W.AddMonoLine(StringOfChar('-', 74), False, COL_GRAY);
      Shown := 0;
      for CI := 0 to High(Data.Bible.Chapters) do
      begin
        if R.ChapterOcc[CI] = 0 then Continue;
        Inc(Shown);
        W.AddMonoLine(Format('%-22s %8s %10s %12s %16s',
          [Copy(Data.Bible.ChapterRef(CI), 1, 22),
           GroupInt(R.ChapterVerses[CI]),
           GroupInt(R.ChapterOcc[CI]),
           Percent(R.ChapterOcc[CI], R.TotalOccurrences),
           FormatFloat('0.00', R.ChapterOcc[CI] * 1000.0 / Max(1, Data.Bible.Chapters[CI].TokenCount))]));
      end;
      if Shown = 0 then
        W.AddBodyLine('No chapter matches.', COL_GRAY, True);
      W.AddGap(2.0);

      // 9. Active Search Results (if user ran a search)
      if Data.IsUserSearch and (R.MatchCount > 0) then
      begin
        W.AddSectionHeader(Format('9. Search Results ("%s" - %s matching verses)',
          [R.Query, GroupInt(R.MatchCount)]));
        Shown := Min(R.MatchCount, Max(1, Data.MaxSearchVerses));
        for I := 0 to Shown - 1 do
        begin
          W.AddSubHeader(Format('%s  |  %d hit(s)',
            [Data.Bible.VerseRef(R.Verses[I]), R.VerseOcc[I]]));
          W.AddBodyLine(Data.Bible.Verses[R.Verses[I]].Text);
          W.AddGap(1.0);
        end;
        if Shown < R.MatchCount then
          W.AddBodyLine(Format('... %s additional matching verses omitted (display limit %s).',
            [GroupInt(R.MatchCount - Shown), GroupInt(Shown)]), COL_GRAY, True);
      end;
    end;

    W.FinalizeAndSave(AFileName);
  finally
    W.Free;
  end;
end;

end.
