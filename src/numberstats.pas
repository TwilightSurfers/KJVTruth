unit NumberStats;

{ ---------------------------------------------------------------------------
  NumberStats - multiplies and divides verse word totals by 3 and 7.

  For the selected verse (and any active search), computes exact products
  (x 3, x 7) and exact quotients with remainders (/ 3, / 7, and / 21) for:
    * Every distinct word in the verse (its Bible-wide total occurrences)
    * Key verse, chapter, book, and search totals

  Every calculation uses 64-bit integer arithmetic for exact remainders and
  divisibility checks (mod 3 = 0, mod 7 = 0, mod 21 = 0).
  --------------------------------------------------------------------------- }

{$mode objfpc}{$H+}

interface

uses
  Classes, SysUtils, BibleData, SearchEngine;

type
  TNumberRow = record
    LabelText: string;
    Category: string;      // 'Total' or 'Word'
    InVerse: Integer;      // >0 for word rows, 0 for summary total rows
    Total: Int64;
    Times3: Int64;
    Div3Quot: Int64;
    Div3Rem: Integer;
    Times7: Int64;
    Div7Quot: Int64;
    Div7Rem: Integer;
    Exact3: Boolean;
    Exact7: Boolean;
    Exact21: Boolean;
    Note: string;
  end;
  TNumberRowArray = array of TNumberRow;

function BuildNumberStats(Bible: TBible; Engine: TSearchEngine;
  VerseIndex: Integer; SearchResult: TSearchResult): TNumberRowArray;
function FormatDiv(Total: Int64; Divisor: Integer): string;
function DivisibilityNote(Total: Int64; const Extra: string = ''): string;
procedure WriteNumberStatsText(const Rows: TNumberRowArray; Lines: TStrings);

implementation

function GroupNum(N: Int64): string;
begin
  Result := FormatFloat('#,##0', N);
end;

function FormatDiv(Total: Int64; Divisor: Integer): string;
var
  Q: Int64;
  R: Integer;
begin
  if Divisor = 0 then Exit('-');
  Q := Total div Divisor;
  R := Integer(Total mod Divisor);
  if R = 0 then
    Result := Format('%s (exact)', [GroupNum(Q)])
  else
    Result := Format('%s (R%d)', [FormatFloat('#,##0.00', Total / Divisor), R]);
end;

function DivisibilityNote(Total: Int64; const Extra: string = ''): string;
begin
  Result := '';
  if Total > 0 then
  begin
    if (Total mod 21) = 0 then
      Result := Format('Divisible by 3 & 7 (21 x %s)', [GroupNum(Total div 21)])
    else if (Total mod 7) = 0 then
      Result := Format('Divisible by 7 (7 x %s)', [GroupNum(Total div 7)])
    else if (Total mod 3) = 0 then
      Result := Format('Divisible by 3 (3 x %s)', [GroupNum(Total div 3)]);
  end;
  if Extra <> '' then
  begin
    if Result <> '' then Result := Result + '; ' + Extra
    else Result := Extra;
  end;
end;

function MakeRow(const ALabel, ACat: string; AInVerse: Integer;
  ATotal: Int64; const AExtraNote: string = ''): TNumberRow;
begin
  Result.LabelText := ALabel;
  Result.Category := ACat;
  Result.InVerse := AInVerse;
  Result.Total := ATotal;
  Result.Times3 := ATotal * 3;
  Result.Div3Quot := ATotal div 3;
  Result.Div3Rem := Integer(ATotal mod 3);
  Result.Times7 := ATotal * 7;
  Result.Div7Quot := ATotal div 7;
  Result.Div7Rem := Integer(ATotal mod 7);
  Result.Exact3 := (ATotal > 0) and (Result.Div3Rem = 0);
  Result.Exact7 := (ATotal > 0) and (Result.Div7Rem = 0);
  Result.Exact21 := Result.Exact3 and Result.Exact7;
  Result.Note := DivisibilityNote(ATotal, AExtraNote);
end;

function BuildNumberStats(Bible: TBible; Engine: TSearchEngine;
  VerseIndex: Integer; SearchResult: TSearchResult): TNumberRowArray;
var
  I, W, N, DistinctN, Letters, B, CI: Integer;
  SumAllTokens, SumDistinct, SumNonStop, SumVerseCounts: Int64;
  Seen, InVerse: TIntArray;
  WordOrder: TIntArray;
  Txt: string;
  T: Integer;

  procedure AddRow(const R: TNumberRow);
  begin
    SetLength(Result, Length(Result) + 1);
    Result[High(Result)] := R;
  end;

begin
  Result := nil;
  if (Bible = nil) or (VerseIndex < 0) or (VerseIndex >= Bible.VerseCount) then Exit;

  B := Bible.Verses[VerseIndex].Book;
  CI := Bible.Verses[VerseIndex].ChapterIndex;
  Txt := Bible.Verses[VerseIndex].Text;
  Letters := 0;
  for I := 1 to Length(Txt) do
    if IsAsciiLetter(Txt[I]) then Inc(Letters);

  SetLength(Seen, Bible.WordCount);
  SetLength(InVerse, Bible.WordCount);
  SetLength(WordOrder, Length(Bible.Verses[VerseIndex].Tokens));
  DistinctN := 0;
  SumAllTokens := 0;
  SumDistinct := 0;
  SumNonStop := 0;
  SumVerseCounts := 0;

  N := Length(Bible.Verses[VerseIndex].Tokens);
  for I := 0 to N - 1 do
  begin
    W := Bible.Verses[VerseIndex].Tokens[I].WordId;
    Inc(InVerse[W]);
    Inc(SumAllTokens, Bible.WordTokenCount[W]);
    if Seen[W] = 0 then
    begin
      Seen[W] := 1;
      WordOrder[DistinctN] := W;
      Inc(DistinctN);
      Inc(SumDistinct, Bible.WordTokenCount[W]);
      Inc(SumVerseCounts, Bible.WordVerseCount[W]);
      if (Engine = nil) or (not Engine.IsStopWord(W)) then
        Inc(SumNonStop, Bible.WordTokenCount[W]);
    end;
  end;

  // --- Summary totals for this verse, chapter, book, and active search ---
  AddRow(MakeRow('Words in verse (total)', 'Total', 0, N));
  AddRow(MakeRow('Distinct words in verse', 'Total', 0, DistinctN));
  AddRow(MakeRow('Letters in verse (A-Z)', 'Total', 0, Letters));
  AddRow(MakeRow('Sum of Bible counts (all verse words)', 'Total', 0, SumAllTokens));
  AddRow(MakeRow('Sum of Bible counts (distinct words)', 'Total', 0, SumDistinct));
  AddRow(MakeRow('Sum of Bible counts (non-stop words)', 'Total', 0, SumNonStop));
  AddRow(MakeRow('Sum of verse counts (distinct words)', 'Total', 0, SumVerseCounts));
  AddRow(MakeRow('Words in ' + Bible.ChapterRef(CI), 'Total', 0, Bible.Chapters[CI].TokenCount));
  AddRow(MakeRow('Verses in ' + Bible.ChapterRef(CI), 'Total', 0,
    Bible.Chapters[CI].LastVerse - Bible.Chapters[CI].FirstVerse + 1));
  AddRow(MakeRow('Words in ' + Bible.Books[B].Name, 'Total', 0, Bible.Books[B].TokenCount));
  AddRow(MakeRow('Verses in ' + Bible.Books[B].Name, 'Total', 0,
    Bible.Books[B].LastVerse - Bible.Books[B].FirstVerse + 1));

  if (SearchResult <> nil) and (SearchResult.Message = '') and (SearchResult.Query <> '') then
  begin
    AddRow(MakeRow('Search: matching verses', 'Search', 0, SearchResult.MatchCount));
    AddRow(MakeRow('Search: total occurrences', 'Search', 0, SearchResult.TotalOccurrences));
    for T := 0 to High(SearchResult.Terms) do
      AddRow(MakeRow('Search term "' + SearchResult.Terms[T].Display + '"', 'Search', 0,
        SearchResult.Terms[T].Occurrences));
  end;

  // --- Each distinct word in the verse (by its Bible-wide total) ---
  for I := 0 to DistinctN - 1 do
  begin
    W := WordOrder[I];
    if (Engine <> nil) and Engine.IsStopWord(W) then
      AddRow(MakeRow(Bible.Words[W], 'Word', InVerse[W], Bible.WordTokenCount[W], 'stop word'))
    else
      AddRow(MakeRow(Bible.Words[W], 'Word', InVerse[W], Bible.WordTokenCount[W]));
  end;
end;

procedure WriteNumberStatsText(const Rows: TNumberRowArray; Lines: TStrings);
var
  I: Integer;
  InV: string;
begin
  Lines.Add(Format('%-38s %6s %10s %11s %-16s %11s %-16s %s',
    ['Item / Word', 'Verse', 'Total', 'x 3', '/ 3', 'x 7', '/ 7', 'Notes']));
  Lines.Add(StringOfChar('-', 122));
  for I := 0 to High(Rows) do
  begin
    if Rows[I].InVerse > 0 then InV := IntToStr(Rows[I].InVerse) else InV := '-';
    Lines.Add(Format('%-38s %6s %10s %11s %-16s %11s %-16s %s',
      [Copy(Rows[I].LabelText, 1, 38), InV,
       GroupNum(Rows[I].Total), GroupNum(Rows[I].Times3), FormatDiv(Rows[I].Total, 3),
       GroupNum(Rows[I].Times7), FormatDiv(Rows[I].Total, 7), Rows[I].Note]));
  end;
end;

end.
