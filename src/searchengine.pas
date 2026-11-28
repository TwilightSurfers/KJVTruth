unit SearchEngine;

{ ---------------------------------------------------------------------------
  SearchEngine - word / phrase search with exact occurrence statistics.

  How a query is read:
    * Words are separated by spaces. "Quoted words" form one phrase term.
    * In "Exact phrase" mode the whole query is one phrase.
    * * matches any run of letters, ? matches one letter (bless*, ?od).
    * A word typed with ’s or ' (God's, sons') only matches possessive forms.
    * Stop words (the, and, of ...) are dropped from single-word terms unless
      the "Include stop words" option is on. Phrases always keep them.

  How occurrences are counted (100% deterministic):
    * Whole-word mode: every token whose word equals the term counts once.
    * Substring mode: every non-overlapping appearance of the term inside a
      word counts once ("god" in "godliness" = 1).
    * A phrase counts once for each non-overlapping run of tokens that match
      its words in order.
    * Possessive forms (God’s) count for "God" only when the
      "Count possessive forms" option is on.
    * Supplied (italic, bracketed) words are skipped entirely when the
      "Include supplied words" option is off.
  --------------------------------------------------------------------------- }

{$mode objfpc}{$H+}

interface

uses
  Classes, SysUtils, StrUtils, Math, DateUtils, BibleData;

type
  TSearchMode = (smAllWords, smAnyWord, smPhrase);
  TSearchScope = (ssWholeBible, ssOldTestament, ssNewTestament, ssCurrentBook,
    ssCurrentChapter);

  TSearchOptions = record
    Mode: TSearchMode;
    Scope: TSearchScope;
    ScopeBook: Integer;          // used when Scope = ssCurrentBook
    ScopeChapterIndex: Integer;  // used when Scope = ssCurrentChapter
    IncludeStopWords: Boolean;
    CaseSensitive: Boolean;
    WholeWords: Boolean;
    IncludePossessives: Boolean;
    IncludeSupplied: Boolean;
  end;

  TTermPattern = record
    Text: string;          // the word as typed (apostrophe removed)
    Possessive: Boolean;   // typed as God's / sons'
    Weights: TIntArray;    // id -> occurrences in one token (0 = no match)
  end;

  TSearchTerm = record
    Display: string;
    Patterns: array of TTermPattern;
    { statistics over the whole search scope }
    Occurrences: Integer;
    VerseCount: Integer;
    ChapterCount: Integer;
    BookCount: Integer;
    OTOccurrences: Integer;
    NTOccurrences: Integer;
    FirstVerse: Integer;
    LastVerse: Integer;
    MaxInVerse: Integer;
    MaxVerse: Integer;
    PerBook: TIntArray;      // occurrences per book (scope)
    PerChapter: TIntArray;   // occurrences per chapter index (scope)
    FormCounts: TIntArray;   // ExactId -> occurrences (single-word terms)
    { statistics inside matching verses only }
    OccInMatches: Integer;
  end;

  TMatchSpan = record
    Start: Integer;  // 1-based byte position in the verse text
    Len: Integer;
    Term: Integer;
  end;
  TMatchSpanArray = array of TMatchSpan;

  { TSearchResult }

  TSearchResult = class
  public
    Query: string;
    Options: TSearchOptions;
    Terms: array of TSearchTerm;
    IgnoredStopWords: string;
    Message: string;              // non-empty when nothing could be searched
    Verses: TIntArray;            // matching verse indexes (canonical order)
    VerseOcc: TIntArray;          // occurrences of all terms in each matching verse
    BookVerses, BookOcc, BookChapters: TIntArray;   // per book (matching verses)
    BookTermOcc: array of TIntArray;                // [book][term]
    ChapterVerses, ChapterOcc: TIntArray;           // per chapter index
    ChapterTermOcc: array of TIntArray;             // [chapter][term]
    ScopeVerses: Integer;
    ScopeTokens: Integer;
    ScopeChapters: Integer;
    ScopeBooks: Integer;
    TotalOccurrences: Integer;    // all terms, inside matching verses
    ElapsedMs: Int64;
    function MatchCount: Integer;
    function TermCount: Integer;
  end;

  { TSearchEngine }

  TSearchEngine = class
  private
    FBible: TBible;
    FIsStop: array of Boolean;
    FStopList: TStringList;
    procedure BuildPattern(const Word: string; const Opt: TSearchOptions;
      out P: TTermPattern);
    function TokenWeight(const P: TTermPattern; const T: TToken;
      const Opt: TSearchOptions): Integer; inline;
    function CountTerm(const Term: TSearchTerm; VerseIndex: Integer;
      const Opt: TSearchOptions; FormCounts: PInteger): Integer;
    function ParseQuery(const Query: string; const Opt: TSearchOptions;
      R: TSearchResult): Boolean;
  public
    constructor Create(ABible: TBible);
    destructor Destroy; override;
    procedure SetStopWords(AList: TStrings);
    function IsStopWord(WordId: Integer): Boolean;
    function IsStopText(const S: string): Boolean;
    function InScope(VerseIndex: Integer; const Opt: TSearchOptions): Boolean;
    function Execute(const Query: string; const Opt: TSearchOptions): TSearchResult;
    function FindSpans(R: TSearchResult; VerseIndex: Integer): TMatchSpanArray;
    procedure WriteSummary(R: TSearchResult; Lines: TStrings);
    property Bible: TBible read FBible;
  end;

function SearchModeName(M: TSearchMode): string;
function SearchScopeName(S: TSearchScope): string;
function GlobMatch(const Pattern, S: string): Boolean;
function CountSubstring(const Sub, S: string): Integer;
function Percent(Part, Whole: Int64): string;

implementation

function SearchModeName(M: TSearchMode): string;
begin
  case M of
    smAllWords: Result := 'All words';
    smAnyWord: Result := 'Any word';
    smPhrase: Result := 'Exact phrase';
  end;
end;

function SearchScopeName(S: TSearchScope): string;
begin
  case S of
    ssWholeBible: Result := 'Whole Bible';
    ssOldTestament: Result := 'Old Testament';
    ssNewTestament: Result := 'New Testament';
    ssCurrentBook: Result := 'Current book';
    ssCurrentChapter: Result := 'Current chapter';
  end;
end;

function GlobMatchAt(const P: string; PI: Integer; const S: string; SI: Integer): Boolean;
begin
  while PI <= Length(P) do
  begin
    case P[PI] of
      '*':
        begin
          while (PI <= Length(P)) and (P[PI] = '*') do Inc(PI);
          if PI > Length(P) then Exit(True);
          while SI <= Length(S) do
          begin
            if GlobMatchAt(P, PI, S, SI) then Exit(True);
            Inc(SI);
          end;
          Exit(False);
        end;
      '?':
        begin
          if SI > Length(S) then Exit(False);
          Inc(PI);
          Inc(SI);
        end;
    else
      if (SI > Length(S)) or (P[PI] <> S[SI]) then Exit(False);
      Inc(PI);
      Inc(SI);
    end;
  end;
  Result := SI > Length(S);
end;

function GlobMatch(const Pattern, S: string): Boolean;
begin
  Result := GlobMatchAt(Pattern, 1, S, 1);
end;

function CountSubstring(const Sub, S: string): Integer;
var
  P, Offset: Integer;
begin
  Result := 0;
  if (Sub = '') or (Length(Sub) > Length(S)) then Exit;
  Offset := 1;
  repeat
    P := PosEx(Sub, S, Offset);
    if P > 0 then
    begin
      Inc(Result);
      Offset := P + Length(Sub);   // non-overlapping
    end;
  until P = 0;
end;

function Percent(Part, Whole: Int64): string;
begin
  if Whole <= 0 then
    Result := '0.00%'
  else
    Result := FormatFloat('0.00', Part * 100.0 / Whole) + '%';
end;

{ TSearchResult }

function TSearchResult.MatchCount: Integer;
begin
  Result := Length(Verses);
end;

function TSearchResult.TermCount: Integer;
begin
  Result := Length(Terms);
end;

{ TSearchEngine }

constructor TSearchEngine.Create(ABible: TBible);
begin
  inherited Create;
  FBible := ABible;
  FStopList := TStringList.Create;
  FStopList.Sorted := True;
  FStopList.Duplicates := dupIgnore;
  FStopList.CaseSensitive := False;
end;

destructor TSearchEngine.Destroy;
begin
  FStopList.Free;
  inherited Destroy;
end;

procedure TSearchEngine.SetStopWords(AList: TStrings);
var
  I, Id: Integer;
  W: string;
begin
  FStopList.Clear;
  SetLength(FIsStop, FBible.WordCount);
  for I := 0 to High(FIsStop) do FIsStop[I] := False;
  for I := 0 to AList.Count - 1 do
  begin
    W := LowerCase(Trim(AList[I]));
    if W = '' then Continue;
    FStopList.Add(W);
    Id := FBible.FindWord(W);
    if Id >= 0 then FIsStop[Id] := True;
  end;
end;

function TSearchEngine.IsStopWord(WordId: Integer): Boolean;
begin
  Result := (WordId >= 0) and (WordId <= High(FIsStop)) and FIsStop[WordId];
end;

function TSearchEngine.IsStopText(const S: string): Boolean;
begin
  Result := FStopList.IndexOf(LowerCase(S)) >= 0;
end;

function TSearchEngine.InScope(VerseIndex: Integer; const Opt: TSearchOptions): Boolean;
begin
  case Opt.Scope of
    ssWholeBible: Result := True;
    ssOldTestament: Result := FBible.Verses[VerseIndex].Book < FIRST_NT_BOOK;
    ssNewTestament: Result := FBible.Verses[VerseIndex].Book >= FIRST_NT_BOOK;
    ssCurrentBook: Result := FBible.Verses[VerseIndex].Book = Opt.ScopeBook;
    ssCurrentChapter: Result := FBible.Verses[VerseIndex].ChapterIndex = Opt.ScopeChapterIndex;
  else
    Result := True;
  end;
end;

procedure TSearchEngine.BuildPattern(const Word: string; const Opt: TSearchOptions;
  out P: TTermPattern);
var
  W, Form: string;
  I, N, Id: Integer;
  IsGlob: Boolean;
begin
  W := Word;
  P.Possessive := False;
  // possessive forms typed by the user: God's, LORD'S, sons'
  if (Length(W) > 2) and (W[Length(W) - 1] = '''') and (W[Length(W)] in ['s', 'S']) then
  begin
    P.Possessive := True;
    SetLength(W, Length(W) - 2);
  end
  else if (Length(W) > 1) and (W[Length(W)] = '''') then
  begin
    P.Possessive := True;
    SetLength(W, Length(W) - 1);
  end;
  W := StringReplace(W, '''', '', [rfReplaceAll]);
  P.Text := W;

  if Opt.CaseSensitive then N := FBible.ExactCount else N := FBible.WordCount;
  SetLength(P.Weights, N);
  for I := 0 to N - 1 do P.Weights[I] := 0;
  if W = '' then Exit;
  if not Opt.CaseSensitive then W := LowerCase(W);

  IsGlob := (Pos('*', W) > 0) or (Pos('?', W) > 0);
  if IsGlob or not Opt.WholeWords then
  begin
    for I := 0 to N - 1 do
    begin
      if Opt.CaseSensitive then Form := FBible.ExactWords[I] else Form := FBible.Words[I];
      if IsGlob then
      begin
        if Opt.WholeWords then
        begin
          if GlobMatch(W, Form) then P.Weights[I] := 1;
        end
        else if GlobMatch('*' + W + '*', Form) then
          P.Weights[I] := 1;
      end
      else
        P.Weights[I] := CountSubstring(W, Form);
    end;
  end
  else
  begin
    if Opt.CaseSensitive then Id := FBible.FindExact(W) else Id := FBible.FindWord(W);
    if Id >= 0 then P.Weights[Id] := 1;
  end;
end;

function TSearchEngine.TokenWeight(const P: TTermPattern; const T: TToken;
  const Opt: TSearchOptions): Integer;
begin
  if P.Possessive then
  begin
    if (T.Flags and TOKEN_POSSESSIVE) = 0 then Exit(0);
  end
  else if (not Opt.IncludePossessives) and ((T.Flags and TOKEN_POSSESSIVE) <> 0) then
    Exit(0);
  if Opt.CaseSensitive then
    Result := P.Weights[T.ExactId]
  else
    Result := P.Weights[T.WordId];
end;

function TSearchEngine.CountTerm(const Term: TSearchTerm; VerseIndex: Integer;
  const Opt: TSearchOptions; FormCounts: PInteger): Integer;
var
  Toks: TTokenArray;
  Inc_: TIntArray;
  I, K, N, W, PL: Integer;
  Ok: Boolean;
begin
  Result := 0;
  Toks := FBible.Verses[VerseIndex].Tokens;
  PL := Length(Term.Patterns);
  if PL = 0 then Exit;
  if PL = 1 then
  begin
    for I := 0 to High(Toks) do
    begin
      if (not Opt.IncludeSupplied) and ((Toks[I].Flags and TOKEN_SUPPLIED) <> 0) then
        Continue;
      W := TokenWeight(Term.Patterns[0], Toks[I], Opt);
      if W > 0 then
      begin
        Inc(Result, W);
        if FormCounts <> nil then
          Inc(FormCounts[Toks[I].ExactId], W);
      end;
    end;
    Exit;
  end;
  // phrase: build the list of included tokens, then scan without overlap
  SetLength(Inc_, Length(Toks));
  N := 0;
  for I := 0 to High(Toks) do
    if Opt.IncludeSupplied or ((Toks[I].Flags and TOKEN_SUPPLIED) = 0) then
    begin
      Inc_[N] := I;
      Inc(N);
    end;
  I := 0;
  while I <= N - PL do
  begin
    Ok := True;
    for K := 0 to PL - 1 do
      if TokenWeight(Term.Patterns[K], Toks[Inc_[I + K]], Opt) = 0 then
      begin
        Ok := False;
        Break;
      end;
    if Ok then
    begin
      Inc(Result);
      Inc(I, PL);
    end
    else
      Inc(I);
  end;
end;

function TSearchEngine.ParseQuery(const Query: string; const Opt: TSearchOptions;
  R: TSearchResult): Boolean;
var
  Q, Cur: string;
  Groups: array of TStringArray;
  InQuote: Boolean;
  I, J, G: Integer;
  C: Char;
  CurGroup: TStringArray;
  Ignored: TStringList;

  procedure FlushWord;
  var
    W: string;
  begin
    W := Cur;
    Cur := '';
    // trim stray hyphens / apostrophes at the start
    while (W <> '') and (W[1] in ['-', '''']) do Delete(W, 1, 1);
    while (W <> '') and (W[Length(W)] = '-') do SetLength(W, Length(W) - 1);
    if W = '' then Exit;
    if InQuote or (Opt.Mode = smPhrase) then
    begin
      SetLength(CurGroup, Length(CurGroup) + 1);
      CurGroup[High(CurGroup)] := W;
    end
    else
    begin
      SetLength(Groups, Length(Groups) + 1);
      SetLength(Groups[High(Groups)], 1);
      Groups[High(Groups)][0] := W;
    end;
  end;

  procedure FlushGroup;
  begin
    if Length(CurGroup) > 0 then
    begin
      SetLength(Groups, Length(Groups) + 1);
      Groups[High(Groups)] := CurGroup;
      CurGroup := nil;
    end;
  end;

  function SameDisplay(const A, B: string): Boolean;
  begin
    if Opt.CaseSensitive then Result := A = B
    else Result := SameText(A, B);
  end;

var
  Disp, BaseWord: string;
  Dup: Boolean;
begin
  Result := False;
  Q := NormalizeApostrophes(Query);
  Groups := nil;
  CurGroup := nil;
  Cur := '';
  InQuote := False;
  for I := 1 to Length(Q) do
  begin
    C := Q[I];
    if C = '"' then
    begin
      FlushWord;
      if InQuote then FlushGroup;
      InQuote := not InQuote;
    end
    else if (C in ['A'..'Z', 'a'..'z', '-', '''', '*', '?']) then
      Cur := Cur + C
    else
      FlushWord;
  end;
  FlushWord;
  FlushGroup;

  Ignored := TStringList.Create;
  try
    for G := 0 to High(Groups) do
    begin
      if Length(Groups[G]) = 1 then
      begin
        BaseWord := StringReplace(Groups[G][0], '''', '', [rfReplaceAll]);
        if (not Opt.IncludeStopWords) and (Opt.Mode <> smPhrase) and
           IsStopText(BaseWord) then
        begin
          if Ignored.IndexOf(LowerCase(Groups[G][0])) < 0 then
            Ignored.Add(LowerCase(Groups[G][0]));
          Continue;
        end;
      end;
      Disp := '';
      for J := 0 to High(Groups[G]) do
      begin
        if J > 0 then Disp := Disp + ' ';
        Disp := Disp + Groups[G][J];
      end;
      Dup := False;
      for J := 0 to High(R.Terms) do
        if SameDisplay(R.Terms[J].Display, Disp) then Dup := True;
      if Dup then Continue;

      SetLength(R.Terms, Length(R.Terms) + 1);
      with R.Terms[High(R.Terms)] do
      begin
        Display := Disp;
        SetLength(Patterns, Length(Groups[G]));
        for J := 0 to High(Groups[G]) do
          BuildPattern(Groups[G][J], Opt, Patterns[J]);
      end;
    end;
    Ignored.Delimiter := ',';
    Ignored.StrictDelimiter := True;
    R.IgnoredStopWords := StringReplace(Ignored.DelimitedText, ',', ', ', [rfReplaceAll]);
  finally
    Ignored.Free;
  end;

  if Length(R.Terms) = 0 then
  begin
    if R.IgnoredStopWords <> '' then
      R.Message := 'Only stop words were typed (' + R.IgnoredStopWords +
        '). Turn on Options > Include Stop Words to search for them.'
    else
      R.Message := 'Type a word or phrase to search.';
    Exit;
  end;
  Result := True;
end;

function TSearchEngine.Execute(const Query: string; const Opt: TSearchOptions): TSearchResult;
var
  R: TSearchResult;
  V, T, NT, NB, NC, Occ, B, CI, Total, MatchN: Integer;
  TermOcc: TIntArray;
  LastTermChapter, LastTermBook: TIntArray;
  LastMatchChapter, LastMatchBook, LastScopeChapter, LastScopeBook: Integer;
  Matches: Boolean;
  StartTime: TDateTime;
  FormPtr: PInteger;
begin
  StartTime := Now;
  R := TSearchResult.Create;
  Result := R;
  R.Query := Query;
  R.Options := Opt;
  NB := Length(FBible.Books);
  NC := Length(FBible.Chapters);
  SetLength(R.BookVerses, NB);
  SetLength(R.BookOcc, NB);
  SetLength(R.BookChapters, NB);
  SetLength(R.ChapterVerses, NC);
  SetLength(R.ChapterOcc, NC);
  if not ParseQuery(Query, Opt, R) then
  begin
    R.ElapsedMs := MilliSecondsBetween(Now, StartTime);
    Exit;
  end;

  NT := Length(R.Terms);
  SetLength(TermOcc, NT);
  SetLength(LastTermChapter, NT);
  SetLength(LastTermBook, NT);
  SetLength(R.BookTermOcc, NB);
  for B := 0 to NB - 1 do
  begin
    SetLength(R.BookTermOcc[B], NT);
    FillChar(R.BookTermOcc[B][0], NT * SizeOf(Integer), 0);
  end;
  SetLength(R.ChapterTermOcc, NC);
  for CI := 0 to NC - 1 do
  begin
    SetLength(R.ChapterTermOcc[CI], NT);
    FillChar(R.ChapterTermOcc[CI][0], NT * SizeOf(Integer), 0);
  end;
  for T := 0 to NT - 1 do
    with R.Terms[T] do
    begin
      Occurrences := 0; VerseCount := 0; ChapterCount := 0; BookCount := 0;
      OTOccurrences := 0; NTOccurrences := 0; FirstVerse := -1; LastVerse := -1;
      MaxInVerse := 0; MaxVerse := -1; OccInMatches := 0;
      SetLength(PerBook, NB);
      FillChar(PerBook[0], NB * SizeOf(Integer), 0);
      SetLength(PerChapter, NC);
      FillChar(PerChapter[0], NC * SizeOf(Integer), 0);
      if Length(Patterns) = 1 then
      begin
        SetLength(FormCounts, FBible.ExactCount);
        FillChar(FormCounts[0], FBible.ExactCount * SizeOf(Integer), 0);
      end
      else
        SetLength(FormCounts, 0);
      LastTermChapter[T] := -1;
      LastTermBook[T] := -1;
    end;

  SetLength(R.Verses, 0);
  SetLength(R.VerseOcc, 0);
  MatchN := 0;
  LastMatchChapter := -1; LastMatchBook := -1;
  LastScopeChapter := -1; LastScopeBook := -1;
  R.ScopeVerses := 0; R.ScopeTokens := 0; R.ScopeChapters := 0; R.ScopeBooks := 0;
  R.TotalOccurrences := 0;

  for V := 0 to FBible.VerseCount - 1 do
  begin
    if not InScope(V, Opt) then Continue;
    B := FBible.Verses[V].Book;
    CI := FBible.Verses[V].ChapterIndex;
    Inc(R.ScopeVerses);
    if Opt.IncludeSupplied then
      Inc(R.ScopeTokens, Length(FBible.Verses[V].Tokens))
    else
      for T := 0 to High(FBible.Verses[V].Tokens) do
        if (FBible.Verses[V].Tokens[T].Flags and TOKEN_SUPPLIED) = 0 then
          Inc(R.ScopeTokens);
    if CI <> LastScopeChapter then begin Inc(R.ScopeChapters); LastScopeChapter := CI; end;
    if B <> LastScopeBook then begin Inc(R.ScopeBooks); LastScopeBook := B; end;

    Total := 0;
    for T := 0 to NT - 1 do
    begin
      if Length(R.Terms[T].FormCounts) > 0 then
        FormPtr := @R.Terms[T].FormCounts[0]
      else
        FormPtr := nil;
      Occ := CountTerm(R.Terms[T], V, Opt, FormPtr);
      TermOcc[T] := Occ;
      if Occ > 0 then
        with R.Terms[T] do
        begin
          Inc(Occurrences, Occ);
          Inc(VerseCount);
          if CI <> LastTermChapter[T] then begin Inc(ChapterCount); LastTermChapter[T] := CI; end;
          if B <> LastTermBook[T] then begin Inc(BookCount); LastTermBook[T] := B; end;
          if B >= FIRST_NT_BOOK then Inc(NTOccurrences, Occ) else Inc(OTOccurrences, Occ);
          if FirstVerse < 0 then FirstVerse := V;
          LastVerse := V;
          if Occ > MaxInVerse then begin MaxInVerse := Occ; MaxVerse := V; end;
          Inc(PerBook[B], Occ);
          Inc(PerChapter[CI], Occ);
          Inc(Total, Occ);
        end;
    end;

    case Opt.Mode of
      smAllWords:
        begin
          Matches := True;
          for T := 0 to NT - 1 do
            if TermOcc[T] = 0 then begin Matches := False; Break; end;
        end;
    else
      Matches := Total > 0;
    end;

    if Matches then
    begin
      if MatchN >= Length(R.Verses) then
      begin
        SetLength(R.Verses, MatchN * 2 + 256);
        SetLength(R.VerseOcc, MatchN * 2 + 256);
      end;
      R.Verses[MatchN] := V;
      R.VerseOcc[MatchN] := Total;
      Inc(MatchN);
      Inc(R.TotalOccurrences, Total);
      Inc(R.BookVerses[B]);
      Inc(R.BookOcc[B], Total);
      Inc(R.ChapterVerses[CI]);
      Inc(R.ChapterOcc[CI], Total);
      if CI <> LastMatchChapter then
      begin
        Inc(R.BookChapters[B]);
        LastMatchChapter := CI;
      end;
      LastMatchBook := B;
      for T := 0 to NT - 1 do
      begin
        Inc(R.Terms[T].OccInMatches, TermOcc[T]);
        Inc(R.BookTermOcc[B][T], TermOcc[T]);
        Inc(R.ChapterTermOcc[CI][T], TermOcc[T]);
      end;
    end;
  end;
  if LastMatchBook < 0 then LastMatchBook := 0; // (kept for readability)
  SetLength(R.Verses, MatchN);
  SetLength(R.VerseOcc, MatchN);
  R.ElapsedMs := MilliSecondsBetween(Now, StartTime);
end;

function TSearchEngine.FindSpans(R: TSearchResult; VerseIndex: Integer): TMatchSpanArray;
var
  Toks: TTokenArray;
  Inc_: TIntArray;
  T, I, K, N, PL, Count, P, Offset: Integer;
  Opt: TSearchOptions;
  Ok: Boolean;
  Txt, Form, Sub: string;

  procedure AddSpan(AStart, ALen, ATerm: Integer);
  begin
    if Count >= Length(Result) then SetLength(Result, Count * 2 + 8);
    Result[Count].Start := AStart;
    Result[Count].Len := ALen;
    Result[Count].Term := ATerm;
    Inc(Count);
  end;

begin
  Result := nil;
  Count := 0;
  if (R = nil) or (Length(R.Terms) = 0) then Exit;
  if (VerseIndex < 0) or (VerseIndex >= FBible.VerseCount) then Exit;
  Opt := R.Options;
  Toks := FBible.Verses[VerseIndex].Tokens;
  Txt := FBible.Verses[VerseIndex].Text;
  SetLength(Inc_, Length(Toks));
  N := 0;
  for I := 0 to High(Toks) do
    if Opt.IncludeSupplied or ((Toks[I].Flags and TOKEN_SUPPLIED) = 0) then
    begin
      Inc_[N] := I;
      Inc(N);
    end;

  for T := 0 to High(R.Terms) do
  begin
    PL := Length(R.Terms[T].Patterns);
    if PL = 1 then
    begin
      for I := 0 to N - 1 do
        with Toks[Inc_[I]] do
          if TokenWeight(R.Terms[T].Patterns[0], Toks[Inc_[I]], Opt) > 0 then
          begin
            Sub := R.Terms[T].Patterns[0].Text;
            if Opt.WholeWords or (Pos('*', Sub) > 0) or (Pos('?', Sub) > 0) then
              AddSpan(StartPos, Len, T)
            else
            begin
              // highlight each appearance of the substring inside the word
              Form := Copy(Txt, StartPos, BaseLen);
              if not Opt.CaseSensitive then
              begin
                Form := LowerCase(Form);
                Sub := LowerCase(Sub);
              end;
              Offset := 1;
              repeat
                P := PosEx(Sub, Form, Offset);
                if P > 0 then
                begin
                  AddSpan(StartPos + P - 1, Length(Sub), T);
                  Offset := P + Length(Sub);
                end;
              until P = 0;
            end;
          end;
    end
    else if PL > 1 then
    begin
      I := 0;
      while I <= N - PL do
      begin
        Ok := True;
        for K := 0 to PL - 1 do
          if TokenWeight(R.Terms[T].Patterns[K], Toks[Inc_[I + K]], Opt) = 0 then
          begin
            Ok := False;
            Break;
          end;
        if Ok then
        begin
          AddSpan(Toks[Inc_[I]].StartPos,
            Toks[Inc_[I + PL - 1]].StartPos + Toks[Inc_[I + PL - 1]].Len -
            Toks[Inc_[I]].StartPos, T);
          Inc(I, PL);
        end
        else
          Inc(I);
      end;
    end;
  end;
  SetLength(Result, Count);
end;

procedure TSearchEngine.WriteSummary(R: TSearchResult; Lines: TStrings);
var
  T, I, B, Best, BestVal, CI, Forms: Integer;
  S: string;
  FormList: TStringList;
begin
  Lines.BeginUpdate;
  try
    Lines.Clear;
    Lines.Add('SEARCH SUMMARY');
    Lines.Add('==============');
    Lines.Add('Query        : ' + R.Query);
    Lines.Add('Mode         : ' + SearchModeName(R.Options.Mode));
    S := SearchScopeName(R.Options.Scope);
    if R.Options.Scope = ssCurrentBook then
      S := S + ' (' + FBible.Books[R.Options.ScopeBook].Name + ')'
    else if R.Options.Scope = ssCurrentChapter then
      S := S + ' (' + FBible.ChapterRef(R.Options.ScopeChapterIndex) + ')';
    Lines.Add('Scope        : ' + S);
    Lines.Add('Options      : ' +
      BoolToStr(R.Options.CaseSensitive, 'case sensitive', 'ignore case') + ', ' +
      BoolToStr(R.Options.WholeWords, 'whole words', 'substrings') + ', ' +
      BoolToStr(R.Options.IncludePossessives, 'possessives counted', 'possessives not counted') + ', ' +
      BoolToStr(R.Options.IncludeSupplied, 'supplied [italic] words counted', 'supplied [italic] words skipped') + ', ' +
      BoolToStr(R.Options.IncludeStopWords, 'stop words included', 'stop words ignored'));
    if R.IgnoredStopWords <> '' then
      Lines.Add('Ignored stop words: ' + R.IgnoredStopWords);
    if R.Message <> '' then
    begin
      Lines.Add('');
      Lines.Add(R.Message);
      Exit;
    end;
    Lines.Add(Format('Time         : %d ms', [R.ElapsedMs]));
    Lines.Add('');
    Lines.Add('SCOPE');
    Lines.Add(Format('  Books %d, chapters %d, verses %d, words %d',
      [R.ScopeBooks, R.ScopeChapters, R.ScopeVerses, R.ScopeTokens]));
    Lines.Add('');
    Lines.Add('MATCHING VERSES');
    Lines.Add(Format('  Verses matched        : %d (%s of verses in scope)',
      [R.MatchCount, Percent(R.MatchCount, R.ScopeVerses)]));
    B := 0; for I := 0 to High(R.BookVerses) do if R.BookVerses[I] > 0 then Inc(B);
    CI := 0; for I := 0 to High(R.ChapterVerses) do if R.ChapterVerses[I] > 0 then Inc(CI);
    Lines.Add(Format('  Chapters with matches : %d', [CI]));
    Lines.Add(Format('  Books with matches    : %d', [B]));
    Lines.Add(Format('  Occurrences in matches: %d', [R.TotalOccurrences]));
    if R.MatchCount > 0 then
    begin
      Lines.Add(Format('  First match           : %s', [FBible.VerseRef(R.Verses[0])]));
      Lines.Add(Format('  Last match            : %s', [FBible.VerseRef(R.Verses[R.MatchCount - 1])]));
      Best := 0;
      for I := 1 to R.MatchCount - 1 do
        if R.VerseOcc[I] > R.VerseOcc[Best] then Best := I;
      Lines.Add(Format('  Most in one verse     : %d (%s)',
        [R.VerseOcc[Best], FBible.VerseRef(R.Verses[Best])]));
      Best := 0; BestVal := -1;
      for I := 0 to High(R.ChapterOcc) do
        if R.ChapterOcc[I] > BestVal then begin BestVal := R.ChapterOcc[I]; Best := I; end;
      Lines.Add(Format('  Most in one chapter   : %d (%s)', [BestVal, FBible.ChapterRef(Best)]));
      Best := 0; BestVal := -1;
      for I := 0 to High(R.BookOcc) do
        if R.BookOcc[I] > BestVal then begin BestVal := R.BookOcc[I]; Best := I; end;
      Lines.Add(Format('  Most in one book      : %d (%s)', [BestVal, FBible.Books[Best].Name]));
      Lines.Add(Format('  Average per matching verse  : %s',
        [FormatFloat('0.00', R.TotalOccurrences / R.MatchCount)]));
      if CI > 0 then
        Lines.Add(Format('  Average per matching chapter: %s',
          [FormatFloat('0.00', R.TotalOccurrences / CI)]));
    end;
    for T := 0 to High(R.Terms) do
      with R.Terms[T] do
      begin
        Lines.Add('');
        Lines.Add(Format('TERM %d: "%s"', [T + 1, Display]));
        Lines.Add(Format('  Total occurrences in scope : %d', [Occurrences]));
        Lines.Add(Format('  Occurrences in matching verses: %d', [OccInMatches]));
        Lines.Add(Format('  Verses containing it       : %d', [VerseCount]));
        Lines.Add(Format('  Chapters containing it     : %d of %d', [ChapterCount, R.ScopeChapters]));
        Lines.Add(Format('  Books containing it        : %d of %d', [BookCount, R.ScopeBooks]));
        Lines.Add(Format('  Old Testament occurrences  : %d', [OTOccurrences]));
        Lines.Add(Format('  New Testament occurrences  : %d', [NTOccurrences]));
        if Occurrences > 0 then
          Lines.Add(Format('  Frequency                  : %s of all words in scope (1 in %s words)',
            [Percent(Occurrences, R.ScopeTokens),
             FormatFloat('#,##0.0', R.ScopeTokens / Occurrences)]))
        else
          Lines.Add('  Frequency                  : 0.00% of all words in scope');
        if FirstVerse >= 0 then
        begin
          Lines.Add('  First occurrence           : ' + FBible.VerseRef(FirstVerse));
          Lines.Add('  Last occurrence            : ' + FBible.VerseRef(LastVerse));
          Lines.Add(Format('  Most in one verse          : %d (%s)', [MaxInVerse, FBible.VerseRef(MaxVerse)]));
        end;
        if Length(FormCounts) > 0 then
        begin
          FormList := TStringList.Create;
          try
            Forms := 0;
            for I := 0 to High(FormCounts) do
              if FormCounts[I] > 0 then
              begin
                FormList.AddObject(Format('%.8d', [MaxInt - FormCounts[I]]) + #9 +
                  FBible.ExactWords[I], TObject(PtrInt(FormCounts[I])));
                Inc(Forms);
              end;
            FormList.Sort;
            if Forms > 0 then
            begin
              Lines.Add(Format('  Word forms found (%d):', [Forms]));
              for I := 0 to Min(FormList.Count, 60) - 1 do
                Lines.Add(Format('    %-20s %d', [Copy(FormList[I], Pos(#9, FormList[I]) + 1, MaxInt),
                  PtrInt(FormList.Objects[I])]));
              if FormList.Count > 60 then
                Lines.Add(Format('    ... and %d more forms', [FormList.Count - 60]));
            end;
          finally
            FormList.Free;
          end;
        end;
      end;
  finally
    Lines.EndUpdate;
  end;
end;

end.
