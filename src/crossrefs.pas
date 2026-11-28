unit CrossRefs;

{ ---------------------------------------------------------------------------
  CrossRefs - reads cross_references.txt (OpenBible.info, CC-BY) and answers
  "which verses does this verse point to" and "which verses point to it".

  File format (tab separated, one reference per line, first line = header):
      From Verse<TAB>To Verse<TAB>Votes
      Gen.1.1<TAB>Rom.1.19-Rom.1.20<TAB>60
  Verse ids use OSIS book abbreviations (see BibleData.OSIS_BOOKS).
  Votes are how many readers confirmed the link; higher is stronger.
  The file is plain text, so you may add your own lines in the same format.
  --------------------------------------------------------------------------- }

{$mode objfpc}{$H+}

interface

uses
  Classes, SysUtils, Generics.Collections, Generics.Defaults, BibleData;

type
  TCrossRef = record
    FromVerse: Integer;
    ToStart, ToEnd: Integer;   // verse index range (ToEnd = ToStart for one verse)
    Votes: Integer;
  end;

  TXRefDirection = (xdOutgoing, xdIncoming, xdBoth);

  TXRefItem = record
    StartVerse, EndVerse: Integer;
    Votes: Integer;
    Direction: TXRefDirection;
  end;
  TXRefArray = array of TXRefItem;

  { TCrossReferences }

  TCrossReferences = class
  private
    FBible: TBible;
    FRefs: array of TCrossRef;
    FOutFirst: TIntArray;     // verse -> first index into FOutList
    FOutList: TIntArray;      // ref indexes ordered by FromVerse
    FInFirst: TIntArray;      // verse -> first index into FInList
    FInList: TIntArray;       // ref indexes ordered by every verse in the To range
    FSkipped: Integer;
    FLoaded: Boolean;
    FFileName: string;
    function ParseOsis(const S: string): Integer;
    procedure BuildIndexes;
  public
    constructor Create(ABible: TBible);
    procedure LoadFromFile(const AFileName: string);
    function Count: Integer;
    function Lookup(VerseIndex, MinVotes: Integer; OtherTestamentOnly: Boolean): TXRefArray;
    function RangeRef(StartVerse, EndVerse: Integer): string;
    property Skipped: Integer read FSkipped;
    property Loaded: Boolean read FLoaded;
    property FileName: string read FFileName;
  end;

function DirectionText(D: TXRefDirection): string;

implementation

function DirectionText(D: TXRefDirection): string;
begin
  case D of
    xdOutgoing: Result := 'Refers to';
    xdIncoming: Result := 'Referred to by';
    xdBoth: Result := 'Both ways';
  end;
end;

{ TCrossReferences }

constructor TCrossReferences.Create(ABible: TBible);
begin
  inherited Create;
  FBible := ABible;
end;

function TCrossReferences.ParseOsis(const S: string): Integer;
var
  P1, P2, B, C, V: Integer;
begin
  Result := -1;
  P1 := Pos('.', S);
  if P1 = 0 then Exit;
  P2 := Pos('.', S, P1 + 1);
  if P2 = 0 then Exit;
  B := FBible.FindOsisBook(Copy(S, 1, P1 - 1));
  C := StrToIntDef(Copy(S, P1 + 1, P2 - P1 - 1), 0);
  V := StrToIntDef(Copy(S, P2 + 1, MaxInt), 0);
  Result := FBible.FindVerse(B, C, V);
end;

procedure TCrossReferences.LoadFromFile(const AFileName: string);
var
  Lines: TStringList;
  I, N, T1, T2, Dash, F, A, Z, Votes: Integer;
  Line, ToPart: string;
begin
  FFileName := AFileName;
  FLoaded := False;
  FSkipped := 0;
  SetLength(FRefs, 0);
  if not FileExists(AFileName) then Exit;
  Lines := TStringList.Create;
  try
    Lines.LoadFromFile(AFileName);
    SetLength(FRefs, Lines.Count);
    N := 0;
    for I := 0 to Lines.Count - 1 do
    begin
      Line := Lines[I];
      if (Line = '') or (Line[1] = '#') or (Copy(Line, 1, 4) = 'From') then Continue;
      T1 := Pos(#9, Line);
      if T1 = 0 then begin Inc(FSkipped); Continue; end;
      T2 := Pos(#9, Line, T1 + 1);
      if T2 = 0 then
      begin
        ToPart := Copy(Line, T1 + 1, MaxInt);
        Votes := 0;
      end
      else
      begin
        ToPart := Copy(Line, T1 + 1, T2 - T1 - 1);
        Votes := StrToIntDef(Trim(Copy(Line, T2 + 1, MaxInt)), 0);
      end;
      F := ParseOsis(Copy(Line, 1, T1 - 1));
      Dash := Pos('-', ToPart);
      if Dash > 0 then
      begin
        A := ParseOsis(Copy(ToPart, 1, Dash - 1));
        Z := ParseOsis(Copy(ToPart, Dash + 1, MaxInt));
      end
      else
      begin
        A := ParseOsis(ToPart);
        Z := A;
      end;
      if (F < 0) or (A < 0) or (Z < A) then
      begin
        Inc(FSkipped);
        Continue;
      end;
      FRefs[N].FromVerse := F;
      FRefs[N].ToStart := A;
      FRefs[N].ToEnd := Z;
      FRefs[N].Votes := Votes;
      Inc(N);
    end;
    SetLength(FRefs, N);
  finally
    Lines.Free;
  end;
  BuildIndexes;
  FLoaded := True;
end;

procedure TCrossReferences.BuildIndexes;
var
  NV, I, V, Total: Integer;
  Fill: TIntArray;
begin
  NV := FBible.VerseCount;
  // outgoing: counting sort by FromVerse
  SetLength(FOutFirst, NV + 1);
  for I := 0 to NV do FOutFirst[I] := 0;
  for I := 0 to High(FRefs) do Inc(FOutFirst[FRefs[I].FromVerse + 1]);
  for I := 1 to NV do Inc(FOutFirst[I], FOutFirst[I - 1]);
  SetLength(FOutList, Length(FRefs));
  SetLength(Fill, NV);
  for I := 0 to NV - 1 do Fill[I] := FOutFirst[I];
  for I := 0 to High(FRefs) do
  begin
    FOutList[Fill[FRefs[I].FromVerse]] := I;
    Inc(Fill[FRefs[I].FromVerse]);
  end;
  // incoming: every verse inside a To range points back to the ref
  SetLength(FInFirst, NV + 1);
  for I := 0 to NV do FInFirst[I] := 0;
  Total := 0;
  for I := 0 to High(FRefs) do
    for V := FRefs[I].ToStart to FRefs[I].ToEnd do
    begin
      Inc(FInFirst[V + 1]);
      Inc(Total);
    end;
  for I := 1 to NV do Inc(FInFirst[I], FInFirst[I - 1]);
  SetLength(FInList, Total);
  for I := 0 to NV - 1 do Fill[I] := FInFirst[I];
  for I := 0 to High(FRefs) do
    for V := FRefs[I].ToStart to FRefs[I].ToEnd do
    begin
      FInList[Fill[V]] := I;
      Inc(Fill[V]);
    end;
end;

function TCrossReferences.Count: Integer;
begin
  Result := Length(FRefs);
end;

function SortXRef(constref A, B: TXRefItem): Integer;
begin
  if A.Votes <> B.Votes then Result := B.Votes - A.Votes
  else Result := A.StartVerse - B.StartVerse;
end;

function TCrossReferences.Lookup(VerseIndex, MinVotes: Integer;
  OtherTestamentOnly: Boolean): TXRefArray;
var
  I, J, N, R: Integer;
  Item: TXRefItem;
  Found: Boolean;
  SelfNT: Boolean;

  procedure AddItem(const It: TXRefItem);
  var
    K: Integer;
  begin
    if It.Votes < MinVotes then Exit;
    if OtherTestamentOnly and
       (FBible.IsNewTestament(FBible.Verses[It.StartVerse].Book) = SelfNT) then Exit;
    Found := False;
    for K := 0 to N - 1 do
      if (Result[K].StartVerse = It.StartVerse) and (Result[K].EndVerse = It.EndVerse) then
      begin
        Found := True;
        if Result[K].Direction <> It.Direction then Result[K].Direction := xdBoth;
        if It.Votes > Result[K].Votes then Result[K].Votes := It.Votes;
        Break;
      end;
    if Found then Exit;
    if N >= Length(Result) then SetLength(Result, N * 2 + 16);
    Result[N] := It;
    Inc(N);
  end;

begin
  Result := nil;
  N := 0;
  if (not FLoaded) or (VerseIndex < 0) or (VerseIndex >= FBible.VerseCount) then Exit;
  SelfNT := FBible.IsNewTestament(FBible.Verses[VerseIndex].Book);
  for I := FOutFirst[VerseIndex] to FOutFirst[VerseIndex + 1] - 1 do
  begin
    R := FOutList[I];
    Item.StartVerse := FRefs[R].ToStart;
    Item.EndVerse := FRefs[R].ToEnd;
    Item.Votes := FRefs[R].Votes;
    Item.Direction := xdOutgoing;
    AddItem(Item);
  end;
  for J := FInFirst[VerseIndex] to FInFirst[VerseIndex + 1] - 1 do
  begin
    R := FInList[J];
    if FRefs[R].FromVerse = VerseIndex then Continue;
    Item.StartVerse := FRefs[R].FromVerse;
    Item.EndVerse := FRefs[R].FromVerse;
    Item.Votes := FRefs[R].Votes;
    Item.Direction := xdIncoming;
    AddItem(Item);
  end;
  SetLength(Result, N);
  if N > 1 then
    specialize TArrayHelper<TXRefItem>.Sort(Result,
      specialize TComparer<TXRefItem>.Construct(@SortXRef));
end;

function TCrossReferences.RangeRef(StartVerse, EndVerse: Integer): string;
begin
  Result := FBible.VerseRef(StartVerse);
  if EndVerse > StartVerse then
  begin
    if FBible.Verses[EndVerse].ChapterIndex = FBible.Verses[StartVerse].ChapterIndex then
      Result := Result + '-' + IntToStr(FBible.Verses[EndVerse].Verse)
    else
      Result := Result + ' - ' + FBible.VerseRef(EndVerse);
  end;
end;

end.
