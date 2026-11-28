unit CompareEngine;

{ ---------------------------------------------------------------------------
  CompareEngine - finds verses related to the verse being read.

  Similar verses
    Every distinct word of the verse (minus stop words unless they are
    wanted) is weighted by how rare it is in the Bible (inverse document
    frequency: ln(total verses / verses containing the word)). A verse's
    score is the weight of the words it shares divided by the weight of all
    the words in the selected verse, as a percentage. Rare words such as
    names and key terms therefore count for much more than common ones.

  Shared phrases (quotations)
    For each candidate verse the longest run of consecutive words that both
    verses share is found (all words, including stop words). A run counts
    when it is at least MinPhraseWords long and holds at least two words
    that are not stop words. This finds Old Testament passages quoted in
    the New Testament, repeated sayings, refrains, and parallel passages.
  --------------------------------------------------------------------------- }

{$mode objfpc}{$H+}

interface

uses
  Classes, SysUtils, Math, Generics.Collections, Generics.Defaults,
  BibleData, SearchEngine;

type
  TCompareOptions = record
    IncludeStopWords: Boolean;
    IncludeSupplied: Boolean;
    MinSharedWords: Integer;   // similar verses: distinct shared words needed
    MinPhraseWords: Integer;   // shared phrases: consecutive words needed
    MaxResults: Integer;
    OtherTestamentOnly: Boolean;
  end;

  TSimilarItem = record
    Verse: Integer;
    Score: Double;          // 0..100
    SharedCount: Integer;
    SharedWords: string;
    SharedIds: TIntArray;   // WordIds shared (for highlighting)
  end;
  TSimilarArray = array of TSimilarItem;

  TPhraseItem = record
    Verse: Integer;
    WordCount: Integer;     // length of the longest shared run
    ContentWords: Integer;  // non-stop words in that run
    Phrase: string;         // text of the run as printed in the other verse
    SrcStart, SrcLen: Integer;    // byte span in the selected verse
    DstStart, DstLen: Integer;    // byte span in the other verse
  end;
  TPhraseArray = array of TPhraseItem;

  { TCompareEngine }

  TCompareEngine = class
  private
    FBible: TBible;
    FSearch: TSearchEngine;
    FIdf: array of Double;
    FStamp: TIntArray;
    FStampValue: Integer;
    function Included(const T: TToken; const Opt: TCompareOptions): Boolean; inline;
    function TestamentOk(A, B: Integer; const Opt: TCompareOptions): Boolean;
    procedure NextStamp;
  public
    constructor Create(ABible: TBible; ASearch: TSearchEngine);
    function Idf(WordId: Integer): Double;
    function FindSimilar(VerseIndex: Integer; const Opt: TCompareOptions): TSimilarArray;
    function FindSharedPhrases(VerseIndex: Integer; const Opt: TCompareOptions): TPhraseArray;
  end;

implementation

{ TCompareEngine }

constructor TCompareEngine.Create(ABible: TBible; ASearch: TSearchEngine);
var
  I, N: Integer;
begin
  inherited Create;
  FBible := ABible;
  FSearch := ASearch;
  SetLength(FIdf, FBible.WordCount);
  N := FBible.VerseCount;
  for I := 0 to High(FIdf) do
    if FBible.WordVerseCount[I] > 0 then
      FIdf[I] := Ln(N / FBible.WordVerseCount[I])
    else
      FIdf[I] := 0;
  SetLength(FStamp, FBible.VerseCount);
  FStampValue := 0;
end;

function TCompareEngine.Idf(WordId: Integer): Double;
begin
  Result := FIdf[WordId];
end;

function TCompareEngine.Included(const T: TToken; const Opt: TCompareOptions): Boolean;
begin
  Result := Opt.IncludeSupplied or ((T.Flags and TOKEN_SUPPLIED) = 0);
end;

function TCompareEngine.TestamentOk(A, B: Integer; const Opt: TCompareOptions): Boolean;
begin
  if not Opt.OtherTestamentOnly then Exit(True);
  Result := FBible.IsNewTestament(FBible.Verses[A].Book) <>
            FBible.IsNewTestament(FBible.Verses[B].Book);
end;

procedure TCompareEngine.NextStamp;
var
  I: Integer;
begin
  Inc(FStampValue);
  if FStampValue = MaxInt then
  begin
    for I := 0 to High(FStamp) do FStamp[I] := 0;
    FStampValue := 1;
  end;
end;

function SortSimilar(constref A, B: TSimilarItem): Integer;
begin
  if A.Score > B.Score then Result := -1
  else if A.Score < B.Score then Result := 1
  else if A.SharedCount > B.SharedCount then Result := -1
  else if A.SharedCount < B.SharedCount then Result := 1
  else Result := A.Verse - B.Verse;
end;

function TCompareEngine.FindSimilar(VerseIndex: Integer;
  const Opt: TCompareOptions): TSimilarArray;
var
  Q: TIntArray;            // distinct query WordIds in reading order
  QWeight: Double;
  Candidates: TIntArray;
  NCand, I, J, K, V, N, Shared: Integer;
  Present: array of Boolean;
  Score: Double;
  Item: TSimilarItem;
  Words: string;
  Seen: array of Boolean;
begin
  Result := nil;
  if (VerseIndex < 0) or (VerseIndex >= FBible.VerseCount) then Exit;

  // distinct words of the selected verse
  SetLength(Seen, FBible.WordCount);
  Q := nil;
  QWeight := 0;
  for I := 0 to High(FBible.Verses[VerseIndex].Tokens) do
    with FBible.Verses[VerseIndex].Tokens[I] do
    begin
      if not Included(FBible.Verses[VerseIndex].Tokens[I], Opt) then Continue;
      if (not Opt.IncludeStopWords) and FSearch.IsStopWord(WordId) then Continue;
      if Seen[WordId] then Continue;
      Seen[WordId] := True;
      SetLength(Q, Length(Q) + 1);
      Q[High(Q)] := WordId;
      QWeight := QWeight + FIdf[WordId];
    end;
  if (Length(Q) = 0) or (QWeight <= 0) then Exit;

  // candidate verses = any verse sharing at least one query word
  NextStamp;
  NCand := 0;
  SetLength(Candidates, 1024);
  for I := 0 to High(Q) do
    for J := 0 to High(FBible.Postings[Q[I]]) do
    begin
      V := FBible.Postings[Q[I]][J];
      if (V = VerseIndex) or (FStamp[V] = FStampValue) then Continue;
      FStamp[V] := FStampValue;
      if NCand >= Length(Candidates) then SetLength(Candidates, NCand * 2);
      Candidates[NCand] := V;
      Inc(NCand);
    end;

  // exact shared-word check for every candidate (honours the options)
  SetLength(Present, FBible.WordCount);
  N := 0;
  for K := 0 to NCand - 1 do
  begin
    V := Candidates[K];
    if not TestamentOk(VerseIndex, V, Opt) then Continue;
    for I := 0 to High(FBible.Verses[V].Tokens) do
      if Included(FBible.Verses[V].Tokens[I], Opt) then
        Present[FBible.Verses[V].Tokens[I].WordId] := True;
    Shared := 0;
    Score := 0;
    Words := '';
    Item.SharedIds := nil;
    for I := 0 to High(Q) do
      if Present[Q[I]] then
      begin
        Inc(Shared);
        Score := Score + FIdf[Q[I]];
        if Words <> '' then Words := Words + ', ';
        Words := Words + FBible.Words[Q[I]];
        SetLength(Item.SharedIds, Length(Item.SharedIds) + 1);
        Item.SharedIds[High(Item.SharedIds)] := Q[I];
      end;
    for I := 0 to High(FBible.Verses[V].Tokens) do
      Present[FBible.Verses[V].Tokens[I].WordId] := False;
    if Shared < Max(1, Opt.MinSharedWords) then Continue;
    Item.Verse := V;
    Item.Score := Score / QWeight * 100.0;
    Item.SharedCount := Shared;
    Item.SharedWords := Words;
    if N >= Length(Result) then SetLength(Result, N * 2 + 64);
    Result[N] := Item;
    Inc(N);
  end;
  SetLength(Result, N);

  // best score first
  if N > 1 then
    specialize TArrayHelper<TSimilarItem>.Sort(Result,
      specialize TComparer<TSimilarItem>.Construct(@SortSimilar));
  if (Opt.MaxResults > 0) and (N > Opt.MaxResults) then
    SetLength(Result, Opt.MaxResults);
end;

function SortPhrase(constref A, B: TPhraseItem): Integer;
begin
  if A.WordCount <> B.WordCount then Result := B.WordCount - A.WordCount
  else if A.ContentWords <> B.ContentWords then Result := B.ContentWords - A.ContentWords
  else Result := A.Verse - B.Verse;
end;

function TCompareEngine.FindSharedPhrases(VerseIndex: Integer;
  const Opt: TCompareOptions): TPhraseArray;
var
  Src, Dst: TIntArray;       // token indexes of included tokens
  SrcIds: TIntArray;
  NS, ND, I, J, K, V, N, Best, BestI, BestJ, Content: Integer;
  Prev, Cur: TIntArray;
  Candidates: TIntArray;
  NCand: Integer;
  Item: TPhraseItem;
  STok, DTok: TTokenArray;

  function IncludedIdx(const Toks: TTokenArray; out Idx: TIntArray): Integer;
  var
    X: Integer;
  begin
    SetLength(Idx, Length(Toks));
    Result := 0;
    for X := 0 to High(Toks) do
      if Included(Toks[X], Opt) then
      begin
        Idx[Result] := X;
        Inc(Result);
      end;
  end;

begin
  Result := nil;
  if (VerseIndex < 0) or (VerseIndex >= FBible.VerseCount) then Exit;
  STok := FBible.Verses[VerseIndex].Tokens;
  NS := IncludedIdx(STok, Src);
  if NS < Max(2, Opt.MinPhraseWords) then Exit;
  SetLength(SrcIds, NS);
  for I := 0 to NS - 1 do SrcIds[I] := STok[Src[I]].WordId;

  // candidates: verses sharing at least one non-stop word
  NextStamp;
  NCand := 0;
  SetLength(Candidates, 1024);
  for I := 0 to NS - 1 do
  begin
    if FSearch.IsStopWord(SrcIds[I]) then Continue;
    for J := 0 to High(FBible.Postings[SrcIds[I]]) do
    begin
      V := FBible.Postings[SrcIds[I]][J];
      if (V = VerseIndex) or (FStamp[V] = FStampValue) then Continue;
      FStamp[V] := FStampValue;
      if NCand >= Length(Candidates) then SetLength(Candidates, NCand * 2);
      Candidates[NCand] := V;
      Inc(NCand);
    end;
  end;

  N := 0;
  SetLength(Prev, NS + 1);
  SetLength(Cur, NS + 1);
  for K := 0 to NCand - 1 do
  begin
    V := Candidates[K];
    if not TestamentOk(VerseIndex, V, Opt) then Continue;
    DTok := FBible.Verses[V].Tokens;
    ND := IncludedIdx(DTok, Dst);
    if ND < Opt.MinPhraseWords then Continue;
    // longest common run of words (dynamic programming)
    for I := 0 to NS do Prev[I] := 0;
    Best := 0; BestI := 0; BestJ := 0;
    for J := 1 to ND do
    begin
      Cur[0] := 0;
      for I := 1 to NS do
      begin
        if SrcIds[I - 1] = DTok[Dst[J - 1]].WordId then
        begin
          Cur[I] := Prev[I - 1] + 1;
          if Cur[I] > Best then
          begin
            Best := Cur[I];
            BestI := I;
            BestJ := J;
          end;
        end
        else
          Cur[I] := 0;
      end;
      for I := 0 to NS do Prev[I] := Cur[I];
    end;
    if Best < Max(2, Opt.MinPhraseWords) then Continue;
    Content := 0;
    for I := BestI - Best to BestI - 1 do
      if not FSearch.IsStopWord(SrcIds[I]) then Inc(Content);
    if Content < 2 then Continue;

    Item.Verse := V;
    Item.WordCount := Best;
    Item.ContentWords := Content;
    with STok[Src[BestI - Best]] do Item.SrcStart := StartPos;
    with STok[Src[BestI - 1]] do Item.SrcLen := StartPos + Len - Item.SrcStart;
    with DTok[Dst[BestJ - Best]] do Item.DstStart := StartPos;
    with DTok[Dst[BestJ - 1]] do Item.DstLen := StartPos + Len - Item.DstStart;
    Item.Phrase := Copy(FBible.Verses[V].Text, Item.DstStart, Item.DstLen);
    if N >= Length(Result) then SetLength(Result, N * 2 + 32);
    Result[N] := Item;
    Inc(N);
  end;
  SetLength(Result, N);

  // longest phrases first, then most content words, then canonical order
  if N > 1 then
    specialize TArrayHelper<TPhraseItem>.Sort(Result,
      specialize TComparer<TPhraseItem>.Construct(@SortPhrase));
  if (Opt.MaxResults > 0) and (N > Opt.MaxResults) then
    SetLength(Result, Opt.MaxResults);
end;

end.
