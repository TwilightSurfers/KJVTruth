unit BibleData;

{ ---------------------------------------------------------------------------
  BibleData - loads KJV.txt into memory and splits every verse into words.

  KJV.txt format (UTF-8, one verse per line, after two header lines):
      Book Chapter:Verse<TAB>Verse text

  Word rules (these rules decide every count in the program):
    * A word is a run of the letters A-Z / a-z.
    * A hyphen between two letters joins them into ONE word
      (God-ward, joint-heirs, Beth-el).
    * An apostrophe (’ or ') followed by s, or an apostrophe at the end of a
      word, marks a possessive: "God’s" is the word "God" with the
      possessive flag, "sons’" is "sons" with the possessive flag.
    * Words inside [square brackets] are the italic "supplied" words of the
      KJV. They get the TOKEN_SUPPLIED flag so they can be counted or left
      out on request.
    * Everything else (digits, punctuation, brackets, dashes) separates words.
  --------------------------------------------------------------------------- }

{$mode objfpc}{$H+}

interface

uses
  Classes, SysUtils, Generics.Collections;

const
  TOKEN_SUPPLIED   = 1;  // word is inside [ ] (italic supplied word)
  TOKEN_POSSESSIVE = 2;  // word is followed by ’s or ’

  BOOK_COUNT = 66;
  FIRST_NT_BOOK = 39;    // index of Matthew (0-based)

  { OSIS abbreviations, in canonical order (used by the cross-reference file). }
  OSIS_BOOKS: array[0..BOOK_COUNT - 1] of string = (
    'Gen', 'Exod', 'Lev', 'Num', 'Deut', 'Josh', 'Judg', 'Ruth', '1Sam', '2Sam',
    '1Kgs', '2Kgs', '1Chr', '2Chr', 'Ezra', 'Neh', 'Esth', 'Job', 'Ps', 'Prov',
    'Eccl', 'Song', 'Isa', 'Jer', 'Lam', 'Ezek', 'Dan', 'Hos', 'Joel', 'Amos',
    'Obad', 'Jonah', 'Mic', 'Nah', 'Hab', 'Zeph', 'Hag', 'Zech', 'Mal',
    'Matt', 'Mark', 'Luke', 'John', 'Acts', 'Rom', '1Cor', '2Cor', 'Gal', 'Eph',
    'Phil', 'Col', '1Thess', '2Thess', '1Tim', '2Tim', 'Titus', 'Phlm', 'Heb',
    'Jas', '1Pet', '2Pet', '1John', '2John', '3John', 'Jude', 'Rev');

type
  TToken = record
    WordId: Integer;   // id of the lower-case base word (see TBible.Words)
    ExactId: Integer;  // id of the base word exactly as printed (see TBible.ExactWords)
    StartPos: Integer; // 1-based byte position of the word in the verse text
    Len: Integer;      // byte length including any possessive ’s
    BaseLen: Integer;  // byte length of the base word only
    Flags: Byte;       // TOKEN_SUPPLIED / TOKEN_POSSESSIVE
  end;
  TTokenArray = array of TToken;

  TVerse = record
    Book: Integer;         // 0..65
    Chapter: Integer;      // 1-based
    Verse: Integer;        // 1-based
    ChapterIndex: Integer; // 0..1188, counted through the whole Bible
    Text: string;
    Tokens: TTokenArray;
  end;

  TBook = record
    Name: string;
    FirstVerse, LastVerse: Integer;          // verse indexes
    FirstChapterIndex, ChapterCount: Integer;
    TokenCount: Integer;                     // words in the book
  end;

  TChapterInfo = record
    Book, Chapter: Integer;
    FirstVerse, LastVerse: Integer;
    TokenCount: Integer;
  end;

  TIntArray = array of Integer;

  TWordDictionary = specialize TDictionary<string, Integer>;

  { TBible }

  TBible = class
  private
    FWordIndex: TWordDictionary;
    FExactIndex: TWordDictionary;
    FFileName: string;
    function AddWord(const LowerForm: string): Integer;
    function AddExact(const ExactForm: string; WordId: Integer): Integer;
    procedure TokenizeVerse(var V: TVerse);
    procedure BuildIndexes;
  public
    Header: string;
    Verses: array of TVerse;
    Books: array of TBook;
    Chapters: array of TChapterInfo;
    Words: array of string;          // lower-case forms, by WordId
    ExactWords: array of string;     // printed forms, by ExactId
    ExactToWord: TIntArray;          // ExactId -> WordId
    WordTokenCount: TIntArray;       // WordId -> occurrences in the whole Bible
    WordVerseCount: TIntArray;       // WordId -> number of verses containing it
    Postings: array of TIntArray;    // WordId -> ascending verse indexes containing it
    TotalTokens: Integer;
    constructor Create;
    destructor Destroy; override;
    procedure LoadFromFile(const AFileName: string);
    function VerseCount: Integer;
    function WordCount: Integer;
    function ExactCount: Integer;
    function FindWord(const LowerForm: string): Integer;
    function FindExact(const ExactForm: string): Integer;
    function IsNewTestament(BookIndex: Integer): Boolean;
    function VerseRef(VerseIndex: Integer): string;
    function ChapterRef(ChapterIndex: Integer): string;
    function FindVerse(BookIndex, Chapter, Verse: Integer): Integer;
    function FindBook(const AName: string): Integer;
    function FindOsisBook(const Abbrev: string): Integer;
    function ParseReference(const S: string; out BookIndex, Chapter, Verse: Integer): Boolean;
    function TokenText(VerseIndex, TokenIndex: Integer): string;
    property FileName: string read FFileName;
  end;

function IsAsciiLetter(C: Char): Boolean; inline;
function NormalizeApostrophes(const S: string): string;
procedure LoadRawLines(const AFileName: string; Lines: TStrings);

implementation

function IsAsciiLetter(C: Char): Boolean; inline;
begin
  Result := (C in ['A'..'Z', 'a'..'z']);
end;

{ True when the 3 bytes at S[I] are a UTF-8 curly quote (U+2018 or U+2019).
  Compared byte by byte so no string code-page conversion can interfere. }
function IsCurlyQuote(const S: string; I: Integer): Boolean;
begin
  Result := (I + 2 <= Length(S)) and (Ord(S[I]) = $E2) and (Ord(S[I + 1]) = $80) and
    (Ord(S[I + 2]) in [$98, $99]);
end;

{ Loads a text file WITHOUT any code-page conversion, so the UTF-8 bytes of
  curly quotes reach the tokenizer exactly as stored in the file. }
procedure LoadRawLines(const AFileName: string; Lines: TStrings);
var
  FS: TFileStream;
  S: RawByteString;
begin
  FS := TFileStream.Create(AFileName, fmOpenRead or fmShareDenyWrite);
  try
    SetLength(S, FS.Size);
    if FS.Size > 0 then FS.ReadBuffer(S[1], FS.Size);
  finally
    FS.Free;
  end;
  SetCodePage(S, CP_NONE, False);
  Lines.Text := S;
end;

function NormalizeApostrophes(const S: string): string;
var
  I: Integer;
begin
  Result := '';
  I := 1;
  while I <= Length(S) do
    if IsCurlyQuote(S, I) then
    begin
      Result := Result + '''';
      Inc(I, 3);
    end
    else
    begin
      Result := Result + S[I];
      Inc(I);
    end;
end;

function NormalizeBookKey(const S: string): string;
var
  I: Integer;
begin
  Result := '';
  for I := 1 to Length(S) do
    if S[I] in ['A'..'Z', 'a'..'z', '0'..'9'] then
      Result := Result + LowerCase(S[I]);
end;

{ TBible }

constructor TBible.Create;
begin
  inherited Create;
  FWordIndex := TWordDictionary.Create;
  FExactIndex := TWordDictionary.Create;
end;

destructor TBible.Destroy;
begin
  FWordIndex.Free;
  FExactIndex.Free;
  inherited Destroy;
end;

function TBible.AddWord(const LowerForm: string): Integer;
begin
  if not FWordIndex.TryGetValue(LowerForm, Result) then
  begin
    Result := Length(Words);
    SetLength(Words, Result + 1);
    Words[Result] := LowerForm;
    FWordIndex.Add(LowerForm, Result);
  end;
end;

function TBible.AddExact(const ExactForm: string; WordId: Integer): Integer;
begin
  if not FExactIndex.TryGetValue(ExactForm, Result) then
  begin
    Result := Length(ExactWords);
    SetLength(ExactWords, Result + 1);
    SetLength(ExactToWord, Result + 1);
    ExactWords[Result] := ExactForm;
    ExactToWord[Result] := WordId;
    FExactIndex.Add(ExactForm, Result);
  end;
end;

procedure TBible.TokenizeVerse(var V: TVerse);
var
  S, Base: string;
  I, L, Start, BaseEnd, Count: Integer;
  InBracket: Boolean;
  T: TToken;
begin
  S := V.Text;
  L := Length(S);
  I := 1;
  Count := 0;
  InBracket := False;
  SetLength(V.Tokens, 0);
  while I <= L do
  begin
    if S[I] = '[' then
    begin
      InBracket := True;
      Inc(I);
    end
    else if S[I] = ']' then
    begin
      InBracket := False;
      Inc(I);
    end
    else if IsAsciiLetter(S[I]) then
    begin
      Start := I;
      while (I <= L) and IsAsciiLetter(S[I]) do Inc(I);
      // hyphen between letters joins the parts into one word
      while (I < L) and (S[I] = '-') and IsAsciiLetter(S[I + 1]) do
      begin
        Inc(I);
        while (I <= L) and IsAsciiLetter(S[I]) do Inc(I);
      end;
      BaseEnd := I;
      Base := Copy(S, Start, BaseEnd - Start);

      T.Flags := 0;
      if InBracket then T.Flags := T.Flags or TOKEN_SUPPLIED;
      T.StartPos := Start;
      T.BaseLen := BaseEnd - Start;

      // possessive: ’s / 's, or a trailing ’ / '
      if IsCurlyQuote(S, I) then
      begin
        if (I + 3 <= L) and (S[I + 3] in ['s', 'S']) and
           ((I + 4 > L) or not IsAsciiLetter(S[I + 4])) then
        begin
          T.Flags := T.Flags or TOKEN_POSSESSIVE;
          I := I + 4;
        end
        else if (I + 3 > L) or not IsAsciiLetter(S[I + 3]) then
        begin
          T.Flags := T.Flags or TOKEN_POSSESSIVE;
          I := I + 3;
        end;
      end
      else if (I <= L) and (S[I] = '''') then
      begin
        if (I + 1 <= L) and (S[I + 1] in ['s', 'S']) and
           ((I + 2 > L) or not IsAsciiLetter(S[I + 2])) then
        begin
          T.Flags := T.Flags or TOKEN_POSSESSIVE;
          I := I + 2;
        end
        else if (I + 1 > L) or not IsAsciiLetter(S[I + 1]) then
        begin
          T.Flags := T.Flags or TOKEN_POSSESSIVE;
          I := I + 1;
        end;
      end;
      T.Len := I - Start;
      T.WordId := AddWord(LowerCase(Base));
      T.ExactId := AddExact(Base, T.WordId);

      if Count >= Length(V.Tokens) then
        SetLength(V.Tokens, Count * 2 + 16);
      V.Tokens[Count] := T;
      Inc(Count);
    end
    else
      Inc(I);
  end;
  SetLength(V.Tokens, Count);
end;

procedure TBible.BuildIndexes;
var
  V, T, W, N: Integer;
  LastSeen: TIntArray;
  Fill: TIntArray;
begin
  N := Length(Words);
  SetLength(WordTokenCount, N);
  SetLength(WordVerseCount, N);
  SetLength(LastSeen, N);
  for W := 0 to N - 1 do
  begin
    WordTokenCount[W] := 0;
    WordVerseCount[W] := 0;
    LastSeen[W] := -1;
  end;
  TotalTokens := 0;
  for V := 0 to High(Verses) do
    for T := 0 to High(Verses[V].Tokens) do
    begin
      W := Verses[V].Tokens[T].WordId;
      Inc(WordTokenCount[W]);
      Inc(TotalTokens);
      if LastSeen[W] <> V then
      begin
        LastSeen[W] := V;
        Inc(WordVerseCount[W]);
      end;
    end;

  // postings (inverted index): word -> verses that contain it
  SetLength(Postings, N);
  SetLength(Fill, N);
  for W := 0 to N - 1 do
  begin
    SetLength(Postings[W], WordVerseCount[W]);
    Fill[W] := 0;
    LastSeen[W] := -1;
  end;
  for V := 0 to High(Verses) do
    for T := 0 to High(Verses[V].Tokens) do
    begin
      W := Verses[V].Tokens[T].WordId;
      if LastSeen[W] <> V then
      begin
        LastSeen[W] := V;
        Postings[W][Fill[W]] := V;
        Inc(Fill[W]);
      end;
    end;

  // word totals per book and per chapter
  for V := 0 to High(Books) do Books[V].TokenCount := 0;
  for V := 0 to High(Chapters) do Chapters[V].TokenCount := 0;
  for V := 0 to High(Verses) do
  begin
    Inc(Books[Verses[V].Book].TokenCount, Length(Verses[V].Tokens));
    Inc(Chapters[Verses[V].ChapterIndex].TokenCount, Length(Verses[V].Tokens));
  end;
end;

procedure TBible.LoadFromFile(const AFileName: string);
var
  Lines: TStringList;
  I, TabPos, ColonPos, SpacePos, VCount, C, VN: Integer;
  Line, RefPart, BookName: string;
  CurBook, CurChapter: Integer;
begin
  FFileName := AFileName;
  FWordIndex.Clear;
  FExactIndex.Clear;
  SetLength(Words, 0);
  SetLength(ExactWords, 0);
  SetLength(ExactToWord, 0);
  SetLength(Verses, 0);
  SetLength(Books, 0);
  SetLength(Chapters, 0);
  Header := '';

  Lines := TStringList.Create;
  try
    LoadRawLines(AFileName, Lines);
    SetLength(Verses, Lines.Count);
    VCount := 0;
    CurBook := -1;
    CurChapter := -1;
    for I := 0 to Lines.Count - 1 do
    begin
      Line := Lines[I];
      // strip a UTF-8 byte order mark on the first line
      if (I = 0) and (Copy(Line, 1, 3) = #$EF#$BB#$BF) then
        Delete(Line, 1, 3);
      TabPos := Pos(#9, Line);
      if TabPos <= 0 then
      begin
        if (Trim(Line) <> '') and (VCount = 0) then
        begin
          if Header <> '' then Header := Header + ' - ';
          Header := Header + Trim(Line);
        end;
        Continue;
      end;
      RefPart := Copy(Line, 1, TabPos - 1);
      ColonPos := LastDelimiter(':', RefPart);
      if ColonPos <= 0 then Continue;
      SpacePos := ColonPos;
      while (SpacePos > 1) and (RefPart[SpacePos] <> ' ') do Dec(SpacePos);
      if SpacePos <= 1 then Continue;
      BookName := Copy(RefPart, 1, SpacePos - 1);
      C := StrToIntDef(Copy(RefPart, SpacePos + 1, ColonPos - SpacePos - 1), 0);
      VN := StrToIntDef(Copy(RefPart, ColonPos + 1, MaxInt), 0);
      if (C <= 0) or (VN <= 0) then Continue;

      if (CurBook < 0) or (Books[CurBook].Name <> BookName) then
      begin
        CurBook := Length(Books);
        SetLength(Books, CurBook + 1);
        Books[CurBook].Name := BookName;
        Books[CurBook].FirstVerse := VCount;
        Books[CurBook].FirstChapterIndex := Length(Chapters);
        Books[CurBook].ChapterCount := 0;
        CurChapter := -1;
      end;
      if (CurChapter < 0) or (Chapters[CurChapter].Chapter <> C) then
      begin
        CurChapter := Length(Chapters);
        SetLength(Chapters, CurChapter + 1);
        Chapters[CurChapter].Book := CurBook;
        Chapters[CurChapter].Chapter := C;
        Chapters[CurChapter].FirstVerse := VCount;
        Inc(Books[CurBook].ChapterCount);
      end;

      Verses[VCount].Book := CurBook;
      Verses[VCount].Chapter := C;
      Verses[VCount].Verse := VN;
      Verses[VCount].ChapterIndex := CurChapter;
      Verses[VCount].Text := Copy(Line, TabPos + 1, MaxInt);
      TokenizeVerse(Verses[VCount]);
      Books[CurBook].LastVerse := VCount;
      Chapters[CurChapter].LastVerse := VCount;
      Inc(VCount);
    end;
    SetLength(Verses, VCount);
  finally
    Lines.Free;
  end;
  if Length(Books) <> BOOK_COUNT then
    raise Exception.CreateFmt('%s: expected %d books but found %d.',
      [AFileName, BOOK_COUNT, Length(Books)]);
  BuildIndexes;
end;

function TBible.VerseCount: Integer;
begin
  Result := Length(Verses);
end;

function TBible.WordCount: Integer;
begin
  Result := Length(Words);
end;

function TBible.ExactCount: Integer;
begin
  Result := Length(ExactWords);
end;

function TBible.FindWord(const LowerForm: string): Integer;
begin
  if not FWordIndex.TryGetValue(LowerForm, Result) then
    Result := -1;
end;

function TBible.FindExact(const ExactForm: string): Integer;
begin
  if not FExactIndex.TryGetValue(ExactForm, Result) then
    Result := -1;
end;

function TBible.IsNewTestament(BookIndex: Integer): Boolean;
begin
  Result := BookIndex >= FIRST_NT_BOOK;
end;

function TBible.VerseRef(VerseIndex: Integer): string;
begin
  if (VerseIndex < 0) or (VerseIndex > High(Verses)) then
    Exit('');
  with Verses[VerseIndex] do
    Result := Format('%s %d:%d', [Books[Book].Name, Chapter, Verse]);
end;

function TBible.ChapterRef(ChapterIndex: Integer): string;
begin
  if (ChapterIndex < 0) or (ChapterIndex > High(Chapters)) then
    Exit('');
  with Chapters[ChapterIndex] do
    Result := Format('%s %d', [Books[Book].Name, Chapter]);
end;

function TBible.FindVerse(BookIndex, Chapter, Verse: Integer): Integer;
var
  CI: Integer;
begin
  Result := -1;
  if (BookIndex < 0) or (BookIndex > High(Books)) then Exit;
  if (Chapter < 1) or (Chapter > Books[BookIndex].ChapterCount) then Exit;
  CI := Books[BookIndex].FirstChapterIndex + Chapter - 1;
  if (Verse < 1) then Exit;
  Result := Chapters[CI].FirstVerse + Verse - 1;
  if (Result > Chapters[CI].LastVerse) or (Verses[Result].Verse <> Verse) then
    Result := -1;
end;

function TBible.FindBook(const AName: string): Integer;
var
  Key, BookKey: string;
  I: Integer;
begin
  Result := -1;
  Key := NormalizeBookKey(AName);
  if Key = '' then Exit;
  // common alternate names
  if (Key = 'psalms') or (Key = 'pss') then Key := 'psalm';
  if (Key = 'songofsongs') or (Key = 'canticles') or (Key = 'sos') then Key := 'songofsolomon';
  if (Key = 'revelations') then Key := 'revelation';
  // exact name or OSIS abbreviation first
  for I := 0 to High(Books) do
    if (NormalizeBookKey(Books[I].Name) = Key) or
       (LowerCase(OSIS_BOOKS[I]) = Key) then
      Exit(I);
  // then unique-ish prefix (first match in canonical order)
  for I := 0 to High(Books) do
  begin
    BookKey := NormalizeBookKey(Books[I].Name);
    if Copy(BookKey, 1, Length(Key)) = Key then
      Exit(I);
  end;
end;

function TBible.FindOsisBook(const Abbrev: string): Integer;
var
  I: Integer;
begin
  for I := 0 to BOOK_COUNT - 1 do
    if OSIS_BOOKS[I] = Abbrev then
      Exit(I);
  Result := -1;
end;

function TBible.ParseReference(const S: string; out BookIndex, Chapter,
  Verse: Integer): Boolean;
var
  T, BookPart, NumPart: string;
  I, ColonPos: Integer;
begin
  Result := False;
  BookIndex := -1;
  Chapter := 0;
  Verse := 0;
  T := Trim(S);
  if T = '' then Exit;
  // book part = everything up to the last space before the first digit that
  // follows a letter (allows "1 John 3:16", "1John 3", "Gen 1:1")
  I := Length(T);
  while (I > 0) and (T[I] in ['0'..'9', ':', '.', ' ']) do Dec(I);
  if I = 0 then Exit;
  BookPart := Copy(T, 1, I);
  NumPart := Trim(Copy(T, I + 1, MaxInt));
  BookIndex := FindBook(BookPart);
  if BookIndex < 0 then Exit;
  if NumPart = '' then
  begin
    Chapter := 1;
    Verse := 1;
    Exit(True);
  end;
  NumPart := StringReplace(NumPart, '.', ':', [rfReplaceAll]);
  ColonPos := Pos(':', NumPart);
  if ColonPos > 0 then
  begin
    Chapter := StrToIntDef(Trim(Copy(NumPart, 1, ColonPos - 1)), 0);
    Verse := StrToIntDef(Trim(Copy(NumPart, ColonPos + 1, MaxInt)), 0);
  end
  else
  begin
    Chapter := StrToIntDef(NumPart, 0);
    Verse := 1;
  end;
  if (Chapter < 1) or (Chapter > Books[BookIndex].ChapterCount) then Exit;
  if Verse < 1 then Verse := 1;
  Result := FindVerse(BookIndex, Chapter, Verse) >= 0;
end;

function TBible.TokenText(VerseIndex, TokenIndex: Integer): string;
begin
  with Verses[VerseIndex].Tokens[TokenIndex] do
    Result := Copy(Verses[VerseIndex].Text, StartPos, Len);
end;

end.
