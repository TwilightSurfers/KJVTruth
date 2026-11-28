unit ResultView;

{ ---------------------------------------------------------------------------
  ResultView - turns engine results into the plain text shown in the result
  tabs and the count tables. No forms in here, so the formatting is easy to
  find and change.

  Result text layout (understood by KJVHighlighter and by "open reference"):
      >> Romans 1:20 | 63.2% match | 7 shared words      <- header line
      For the invisible things of him ...                 <- verse text
         shared: God, power, ...                          <- detail line
  --------------------------------------------------------------------------- }

{$mode objfpc}{$H+}

interface

uses
  Classes, SysUtils, Math, StrUtils, ComCtrls, BibleData, SearchEngine, CompareEngine,
  CrossRefs, KJVHighlighter, NumberStats;

procedure FillReader(Bible: TBible; ChapterIndex: Integer; Lines: TStrings);
procedure FillSimilar(Bible: TBible; const Items: TSimilarArray; Lines: TStrings);
procedure FillPhrases(Bible: TBible; const Items: TPhraseArray; Lines: TStrings);
procedure FillCrossRefs(Bible: TBible; XRefs: TCrossReferences; const Items: TXRefArray;
  Lines: TStrings);
procedure FillSearchResults(Engine: TSearchEngine; R: TSearchResult; MaxVerses: Integer;
  Lines: TStrings);
procedure FillBookList(Bible: TBible; R: TSearchResult; LV: TListView);
procedure FillChapterList(Bible: TBible; R: TSearchResult; LV: TListView);
procedure FillVerseWords(Bible: TBible; Engine: TSearchEngine; VerseIndex: Integer;
  LV: TListView);
procedure FillNumberStatsList(const Rows: TNumberRowArray; LV: TListView);
function HeaderReference(Lines: TStrings; LineIndex: Integer): string;
function GroupDigits(N: Int64): string;

implementation

function GroupDigits(N: Int64): string;
begin
  Result := FormatFloat('#,##0', N);
end;

procedure FillReader(Bible: TBible; ChapterIndex: Integer; Lines: TStrings);
var
  V: Integer;
begin
  Lines.BeginUpdate;
  try
    Lines.Clear;
    if (ChapterIndex < 0) or (ChapterIndex > High(Bible.Chapters)) then Exit;
    Lines.Add(HEADER_PREFIX + Bible.ChapterRef(ChapterIndex) + ' | ' +
      IntToStr(Bible.Chapters[ChapterIndex].LastVerse - Bible.Chapters[ChapterIndex].FirstVerse + 1) +
      ' verses, ' + GroupDigits(Bible.Chapters[ChapterIndex].TokenCount) + ' words');
    for V := Bible.Chapters[ChapterIndex].FirstVerse to Bible.Chapters[ChapterIndex].LastVerse do
      Lines.Add(IntToStr(Bible.Verses[V].Verse) + '  ' + Bible.Verses[V].Text);
  finally
    Lines.EndUpdate;
  end;
end;

procedure FillSimilar(Bible: TBible; const Items: TSimilarArray; Lines: TStrings);
var
  I: Integer;
begin
  Lines.BeginUpdate;
  try
    Lines.Clear;
    if Length(Items) = 0 then
    begin
      Lines.Add(INFO_PREFIX + 'No similar verses found with the current Compare options.');
      Exit;
    end;
    for I := 0 to High(Items) do
    begin
      Lines.Add(Format('%s%s | %s%% similar | %d shared words', [HEADER_PREFIX,
        Bible.VerseRef(Items[I].Verse), FormatFloat('0.0', Items[I].Score), Items[I].SharedCount]));
      Lines.Add(Bible.Verses[Items[I].Verse].Text);
      Lines.Add(INFO_PREFIX + 'shared: ' + Items[I].SharedWords);
      Lines.Add('');
    end;
  finally
    Lines.EndUpdate;
  end;
end;

procedure FillPhrases(Bible: TBible; const Items: TPhraseArray; Lines: TStrings);
var
  I: Integer;
begin
  Lines.BeginUpdate;
  try
    Lines.Clear;
    if Length(Items) = 0 then
    begin
      Lines.Add(INFO_PREFIX + 'No shared phrases found with the current Compare options.');
      Exit;
    end;
    for I := 0 to High(Items) do
    begin
      Lines.Add(Format('%s%s | %d words in a row (%d significant)', [HEADER_PREFIX,
        Bible.VerseRef(Items[I].Verse), Items[I].WordCount, Items[I].ContentWords]));
      Lines.Add(Bible.Verses[Items[I].Verse].Text);
      Lines.Add(INFO_PREFIX + 'shared phrase: "' + Items[I].Phrase + '"');
      Lines.Add('');
    end;
  finally
    Lines.EndUpdate;
  end;
end;

procedure FillCrossRefs(Bible: TBible; XRefs: TCrossReferences; const Items: TXRefArray;
  Lines: TStrings);
var
  I, V: Integer;
  Dir: string;
begin
  Lines.BeginUpdate;
  try
    Lines.Clear;
    if not XRefs.Loaded then
    begin
      Lines.Add(INFO_PREFIX + 'cross_references.txt was not found next to the program.');
      Exit;
    end;
    if Length(Items) = 0 then
    begin
      Lines.Add(INFO_PREFIX + 'No cross references for this verse with the current options.');
      Exit;
    end;
    for I := 0 to High(Items) do
    begin
      if Bible.IsNewTestament(Bible.Verses[Items[I].StartVerse].Book) then Dir := 'NT' else Dir := 'OT';
      Lines.Add(Format('%s%s | %s | %s | %d votes', [HEADER_PREFIX,
        XRefs.RangeRef(Items[I].StartVerse, Items[I].EndVerse),
        DirectionText(Items[I].Direction), Dir, Items[I].Votes]));
      for V := Items[I].StartVerse to Min(Items[I].EndVerse, Items[I].StartVerse + 9) do
        Lines.Add(Bible.Verses[V].Text);
      if Items[I].EndVerse > Items[I].StartVerse + 9 then
        Lines.Add(INFO_PREFIX + '... range continues');
      Lines.Add('');
    end;
  finally
    Lines.EndUpdate;
  end;
end;

procedure FillSearchResults(Engine: TSearchEngine; R: TSearchResult; MaxVerses: Integer;
  Lines: TStrings);
var
  I, Shown: Integer;
  Bible: TBible;
begin
  Bible := Engine.Bible;
  Lines.BeginUpdate;
  try
    Lines.Clear;
    if R = nil then Exit;
    if R.Message <> '' then
    begin
      Lines.Add(INFO_PREFIX + R.Message);
      Exit;
    end;
    if R.MatchCount = 0 then
    begin
      Lines.Add(INFO_PREFIX + 'No verses matched.');
      Exit;
    end;
    Shown := Min(R.MatchCount, MaxVerses);
    for I := 0 to Shown - 1 do
    begin
      Lines.Add(Format('%s%s | %d %s', [HEADER_PREFIX, Bible.VerseRef(R.Verses[I]),
        R.VerseOcc[I], IfThen(R.VerseOcc[I] = 1, 'hit', 'hits')]));
      Lines.Add(Bible.Verses[R.Verses[I]].Text);
      Lines.Add('');
    end;
    if Shown < R.MatchCount then
      Lines.Add(INFO_PREFIX + Format('... %s more matching verses not listed (limit %s, change it in ' +
        'Tools > Settings). Counts above include every verse.',
        [GroupDigits(R.MatchCount - Shown), GroupDigits(MaxVerses)]));
  finally
    Lines.EndUpdate;
  end;
end;

procedure SetupColumns(LV: TListView; const First: string; R: TSearchResult);
var
  T: Integer;
  C: TListColumn;
begin
  LV.Columns.Clear;
  C := LV.Columns.Add; C.Caption := First; C.Width := 150;
  C := LV.Columns.Add; C.Caption := 'Verses'; C.Width := 80; C.Alignment := taRightJustify;
  C := LV.Columns.Add; C.Caption := 'Hits'; C.Width := 80; C.Alignment := taRightJustify;
  C := LV.Columns.Add; C.Caption := '% of all hits'; C.Width := 100; C.Alignment := taRightJustify;
  C := LV.Columns.Add; C.Caption := 'Hits per 1,000 words'; C.Width := 140; C.Alignment := taRightJustify;
  if Length(R.Terms) > 1 then
    for T := 0 to Min(High(R.Terms), 7) do
    begin
      C := LV.Columns.Add;
      C.Caption := '"' + R.Terms[T].Display + '"';
      C.Width := 100;
      C.Alignment := taRightJustify;
    end;
end;

procedure FillBookList(Bible: TBible; R: TSearchResult; LV: TListView);
var
  B, T: Integer;
  It: TListItem;
  TotV, TotO: Integer;
begin
  LV.Items.BeginUpdate;
  try
    LV.Items.Clear;
    if (R = nil) or (R.Message <> '') then Exit;
    SetupColumns(LV, 'Book', R);
    TotV := 0;
    TotO := 0;
    for B := 0 to High(Bible.Books) do
    begin
      if R.BookOcc[B] = 0 then Continue;
      It := LV.Items.Add;
      It.Caption := Bible.Books[B].Name;
      It.Data := Pointer(PtrInt(B + 1));
      It.SubItems.Add(GroupDigits(R.BookVerses[B]));
      It.SubItems.Add(GroupDigits(R.BookOcc[B]));
      It.SubItems.Add(Percent(R.BookOcc[B], R.TotalOccurrences));
      It.SubItems.Add(FormatFloat('0.00', R.BookOcc[B] * 1000.0 / Max(1, Bible.Books[B].TokenCount)));
      if Length(R.Terms) > 1 then
        for T := 0 to Min(High(R.Terms), 7) do
          It.SubItems.Add(GroupDigits(R.BookTermOcc[B][T]));
      Inc(TotV, R.BookVerses[B]);
      Inc(TotO, R.BookOcc[B]);
    end;
    It := LV.Items.Add;
    It.Caption := 'TOTAL';
    It.Data := Pointer(PtrInt(100000));
    It.SubItems.Add(GroupDigits(TotV));
    It.SubItems.Add(GroupDigits(TotO));
    It.SubItems.Add(Percent(TotO, R.TotalOccurrences));
    It.SubItems.Add(FormatFloat('0.00', TotO * 1000.0 / Max(1, R.ScopeTokens)));
    if Length(R.Terms) > 1 then
      for T := 0 to Min(High(R.Terms), 7) do
        It.SubItems.Add(GroupDigits(R.Terms[T].OccInMatches));
  finally
    LV.Items.EndUpdate;
  end;
end;

procedure FillChapterList(Bible: TBible; R: TSearchResult; LV: TListView);
var
  C, T: Integer;
  It: TListItem;
begin
  LV.Items.BeginUpdate;
  try
    LV.Items.Clear;
    if (R = nil) or (R.Message <> '') then Exit;
    SetupColumns(LV, 'Chapter', R);
    for C := 0 to High(Bible.Chapters) do
    begin
      if R.ChapterOcc[C] = 0 then Continue;
      It := LV.Items.Add;
      It.Caption := Bible.ChapterRef(C);
      It.Data := Pointer(PtrInt(C + 1));
      It.SubItems.Add(GroupDigits(R.ChapterVerses[C]));
      It.SubItems.Add(GroupDigits(R.ChapterOcc[C]));
      It.SubItems.Add(Percent(R.ChapterOcc[C], R.TotalOccurrences));
      It.SubItems.Add(FormatFloat('0.00', R.ChapterOcc[C] * 1000.0 / Max(1, Bible.Chapters[C].TokenCount)));
      if Length(R.Terms) > 1 then
        for T := 0 to Min(High(R.Terms), 7) do
          It.SubItems.Add(GroupDigits(R.ChapterTermOcc[C][T]));
    end;
  finally
    LV.Items.EndUpdate;
  end;
end;

procedure FillVerseWords(Bible: TBible; Engine: TSearchEngine; VerseIndex: Integer;
  LV: TListView);
var
  I, W, N: Integer;
  Seen: array of Integer;
  Words: TIntArray;
  It: TListItem;
  InVerse: TIntArray;
begin
  LV.Items.BeginUpdate;
  try
    LV.Items.Clear;
    if (VerseIndex < 0) or (VerseIndex >= Bible.VerseCount) then Exit;
    SetLength(Seen, Bible.WordCount);
    SetLength(InVerse, Bible.WordCount);
    N := 0;
    SetLength(Words, Length(Bible.Verses[VerseIndex].Tokens));
    for I := 0 to High(Bible.Verses[VerseIndex].Tokens) do
    begin
      W := Bible.Verses[VerseIndex].Tokens[I].WordId;
      Inc(InVerse[W]);
      if Seen[W] = 0 then
      begin
        Seen[W] := 1;
        Words[N] := W;
        Inc(N);
      end;
    end;
    for I := 0 to N - 1 do
    begin
      W := Words[I];
      It := LV.Items.Add;
      It.Caption := Bible.Words[W];
      It.Data := Pointer(PtrInt(W + 1));
      It.SubItems.Add(IntToStr(InVerse[W]));
      It.SubItems.Add(GroupDigits(Bible.WordTokenCount[W]));
      It.SubItems.Add(GroupDigits(Bible.WordVerseCount[W]));
      if Engine.IsStopWord(W) then It.SubItems.Add('stop word') else It.SubItems.Add('');
    end;
  finally
    LV.Items.EndUpdate;
  end;
end;

procedure FillNumberStatsList(const Rows: TNumberRowArray; LV: TListView);
var
  I: Integer;
  It: TListItem;
begin
  LV.Items.BeginUpdate;
  try
    LV.Items.Clear;
    for I := 0 to High(Rows) do
    begin
      It := LV.Items.Add;
      It.Caption := Rows[I].LabelText;
      It.Data := Pointer(PtrUInt(I + 1));
      It.SubItems.Add(Rows[I].Category);
      if Rows[I].InVerse > 0 then
        It.SubItems.Add(IntToStr(Rows[I].InVerse))
      else
        It.SubItems.Add('-');
      It.SubItems.Add(GroupDigits(Rows[I].Total));
      It.SubItems.Add(GroupDigits(Rows[I].Times3));
      It.SubItems.Add(FormatDiv(Rows[I].Total, 3));
      It.SubItems.Add(GroupDigits(Rows[I].Times7));
      It.SubItems.Add(FormatDiv(Rows[I].Total, 7));
      It.SubItems.Add(Rows[I].Note);
    end;
  finally
    LV.Items.EndUpdate;
  end;
end;

function HeaderReference(Lines: TStrings; LineIndex: Integer): string;
var
  I, P: Integer;
  S: string;
begin
  Result := '';
  if LineIndex >= Lines.Count then LineIndex := Lines.Count - 1;
  for I := LineIndex downto 0 do
    if Copy(Lines[I], 1, Length(HEADER_PREFIX)) = HEADER_PREFIX then
    begin
      S := Copy(Lines[I], Length(HEADER_PREFIX) + 1, MaxInt);
      P := Pos(' | ', S);
      if P > 0 then S := Copy(S, 1, P - 1);
      // "Romans 1:19-20" or "Genesis 1:1 - Genesis 2:3" -> first verse only
      P := Pos(' - ', S);
      if P > 0 then S := Copy(S, 1, P - 1);
      P := Pos('-', S);
      if P > 0 then S := Copy(S, 1, P - 1);
      Exit(Trim(S));
    end;
end;

end.
