unit KJVHighlighter;

{ ---------------------------------------------------------------------------
  KJVHighlighter - a custom SynEdit highlighter for Bible text.

  It colors, in this order of priority:
    1. search hits (the words being searched or compared),
    2. words and phrases from the editable highlight rules
       (God, LORD, Jesus, Christ, Holy Ghost ...),
    3. result headers (lines that start with ">> ") and detail lines
       (lines that start with three spaces).
  Everything else is drawn as normal text.

  The rules live in THighlightRuleList (HighlightRules.pas) and are edited on
  the Settings page; call RulesChanged after the list changes.
  --------------------------------------------------------------------------- }

{$mode objfpc}{$H+}

interface

uses
  Classes, SysUtils, Graphics, Contnrs, SynEditHighlighter, SynEditTypes,
  BibleData, HighlightRules, SearchEngine, AppTheme;

const
  HEADER_PREFIX = '>> ';
  INFO_PREFIX = '   ';

  tkPlain = 0;
  tkHeader = 1;
  tkInfo = 2;
  tkRule = 3;
  tkHit = 4;

type
  TKJVToken = record
    Start: Integer;   // 1-based
    Len: Integer;
    Kind: Integer;
    Rule: Integer;    // rule index for tkRule / tkHit (or -1)
  end;

  { TKJVHighlighter }

  TKJVHighlighter = class(TSynCustomHighlighter)
  private
    FRules: THighlightRuleList;
    FRulesVersion: Integer;
    FEnabled: Boolean;
    FDarkMode: Boolean;
    FLineText: string;
    FTokens: array of TKJVToken;
    FTokenCount: Integer;
    FTokenIndex: Integer;
    FPlainAttr, FHeaderAttr, FInfoAttr, FHitAttr: TSynHighlighterAttributes;
    FRuleAttrs: TObjectList;     // one attribute per rule
    FRuleHitAttrs: TObjectList;  // same colors with a search-hit background
    FSearchWords: TStringList;
    FSearchPhrases: array of TStringArray;
    FSearchWhole: Boolean;
    FSearchCase: Boolean;
    FHitColor: TColor;
    procedure BuildAttributes;
    function MatchPattern(const Pat, Word: string): Boolean;
    function IsHit(const Word: string): Boolean;
    procedure AddToken(AStart, ALen, AKind, ARule: Integer);
    procedure Tokenize(const S: string);
  protected
    function GetDefaultAttribute(Index: Integer): TSynHighlighterAttributes; override;
  public
    class function GetLanguageName: string; override;
    constructor Create(AOwner: TComponent); override;
    destructor Destroy; override;
    procedure SetRules(ARules: THighlightRuleList);
    procedure SetDarkMode(ADark: Boolean);
    procedure RulesChanged;
    procedure SetSearch(AWords: TStrings; AWholeWords, ACaseSensitive: Boolean);
    procedure ClearSearch;
    procedure SetLine(const NewValue: string; LineNumber: Integer); override;
    procedure Next; override;
    function GetEol: Boolean; override;
    function GetToken: string; override;
    procedure GetTokenEx(out TokenStart: PChar; out TokenLength: Integer); override;
    function GetTokenAttribute: TSynHighlighterAttributes; override;
    function GetTokenKind: Integer; override;
    function GetTokenPos: Integer; override;
    property Enabled: Boolean read FEnabled write FEnabled;
  end;

implementation

{ TKJVHighlighter }

class function TKJVHighlighter.GetLanguageName: string;
begin
  Result := 'KJV Bible';
end;

constructor TKJVHighlighter.Create(AOwner: TComponent);
begin
  inherited Create(AOwner);
  FEnabled := True;
  FHitColor := $0080FFFF;   // light yellow (BGR)
  FRuleAttrs := TObjectList.Create(True);
  FRuleHitAttrs := TObjectList.Create(True);
  FSearchWords := TStringList.Create;
  FSearchWhole := True;
  FPlainAttr := TSynHighlighterAttributes.Create('Plain', 'Plain');
  FHeaderAttr := TSynHighlighterAttributes.Create('Header', 'Header');
  FInfoAttr := TSynHighlighterAttributes.Create('Info', 'Info');
  FHitAttr := TSynHighlighterAttributes.Create('Hit', 'Hit');
  FHeaderAttr.Foreground := $00804000;
  FHeaderAttr.Style := [fsBold];
  FHeaderAttr.StyleMask := [fsBold];
  FInfoAttr.Foreground := clGrayText;
  FInfoAttr.Style := [fsItalic];
  FInfoAttr.StyleMask := [fsItalic];
  FHitAttr.Foreground := clBlack;
  FHitAttr.Background := FHitColor;
  FHitAttr.Style := [fsBold];
  FHitAttr.StyleMask := [fsBold];
end;

destructor TKJVHighlighter.Destroy;
begin
  FRuleAttrs.Free;
  FRuleHitAttrs.Free;
  FSearchWords.Free;
  FPlainAttr.Free;
  FHeaderAttr.Free;
  FInfoAttr.Free;
  FHitAttr.Free;
  inherited Destroy;
end;

function TKJVHighlighter.GetDefaultAttribute(Index: Integer): TSynHighlighterAttributes;
begin
  Result := FPlainAttr;
end;

procedure TKJVHighlighter.BuildAttributes;
var
  I: Integer;
  A, H: TSynHighlighterAttributes;
  S: TFontStyles;
  Fg: TColor;
begin
  if FDarkMode then
  begin
    FPlainAttr.Foreground := TColor($E6E6E6);
    FPlainAttr.Background := clNone;
    FHeaderAttr.Foreground := TColor($EEB46C); // soft sky blue (BGR)
    FInfoAttr.Foreground := TColor($A6A6A6);
    FHitColor := TColor($004F78);              // warm deep amber-gold (BGR)
    FHitAttr.Foreground := TColor($80FFFF);    // crisp bright yellow text
    FHitAttr.Background := FHitColor;
  end
  else
  begin
    FPlainAttr.Foreground := clWindowText;
    FPlainAttr.Background := clNone;
    FHeaderAttr.Foreground := TColor($804000);
    FInfoAttr.Foreground := clGrayText;
    FHitColor := TColor($80FFFF);              // light yellow (BGR)
    FHitAttr.Foreground := clBlack;
    FHitAttr.Background := FHitColor;
  end;
  FRuleAttrs.Clear;
  FRuleHitAttrs.Clear;
  if FRules = nil then Exit;
  for I := 0 to FRules.Count - 1 do
  begin
    S := [];
    if FRules[I].Bold then Include(S, fsBold);
    if FRules[I].Italic then Include(S, fsItalic);
    Fg := FRules[I].Color;
    if FDarkMode then Fg := LiftColorForDark(Fg);
    A := TSynHighlighterAttributes.Create('Rule' + IntToStr(I), 'Rule' + IntToStr(I));
    A.Foreground := Fg;
    A.Style := S;
    A.StyleMask := [fsBold, fsItalic];
    FRuleAttrs.Add(A);
    H := TSynHighlighterAttributes.Create('RuleHit' + IntToStr(I), 'RuleHit' + IntToStr(I));
    H.Foreground := Fg;
    H.Background := FHitColor;
    H.Style := S + [fsBold];
    H.StyleMask := [fsBold, fsItalic];
    FRuleHitAttrs.Add(H);
  end;
  FRulesVersion := FRules.Version;
end;

procedure TKJVHighlighter.SetDarkMode(ADark: Boolean);
begin
  if FDarkMode = ADark then Exit;
  FDarkMode := ADark;
  BuildAttributes;
  DefHighlightChange(Self);
end;

procedure TKJVHighlighter.SetRules(ARules: THighlightRuleList);
begin
  FRules := ARules;
  RulesChanged;
end;

procedure TKJVHighlighter.RulesChanged;
begin
  BuildAttributes;
  DefHighlightChange(Self);
end;

procedure TKJVHighlighter.SetSearch(AWords: TStrings; AWholeWords, ACaseSensitive: Boolean);
var
  I, J, N: Integer;
  W: string;
  Parts: TStringArray;
  Clean: TStringArray;
begin
  FSearchWords.Clear;
  FSearchPhrases := nil;
  FSearchWhole := AWholeWords;
  FSearchCase := ACaseSensitive;
  for I := 0 to AWords.Count - 1 do
  begin
    W := Trim(AWords[I]);
    if not ACaseSensitive then W := LowerCase(W);
    if W = '' then Continue;
    if Pos(' ', W) > 0 then
    begin
      Parts := W.Split([' ']);
      Clean := nil;
      N := 0;
      for J := 0 to High(Parts) do
        if Trim(Parts[J]) <> '' then
        begin
          SetLength(Clean, N + 1);
          Clean[N] := Trim(Parts[J]);
          Inc(N);
        end;
      if Length(Clean) > 1 then
      begin
        SetLength(FSearchPhrases, Length(FSearchPhrases) + 1);
        FSearchPhrases[High(FSearchPhrases)] := Clean;
      end
      else if Length(Clean) = 1 then
        FSearchWords.Add(Clean[0]);
    end
    else
      FSearchWords.Add(W);
  end;
  DefHighlightChange(Self);
end;

procedure TKJVHighlighter.ClearSearch;
begin
  FSearchWords.Clear;
  FSearchPhrases := nil;
  DefHighlightChange(Self);
end;

function TKJVHighlighter.MatchPattern(const Pat, Word: string): Boolean;
var
  W: string;
begin
  if FSearchCase then W := Word else W := LowerCase(Word);
  if (Pos('*', Pat) > 0) or (Pos('?', Pat) > 0) then
  begin
    if FSearchWhole then
      Result := GlobMatch(Pat, W)
    else
      Result := GlobMatch('*' + Pat + '*', W);
  end
  else if FSearchWhole then
    Result := (Pat = W)
  else
    Result := Pos(Pat, W) > 0;
end;

function TKJVHighlighter.IsHit(const Word: string): Boolean;
var
  I: Integer;
begin
  Result := False;
  if FSearchWords.Count = 0 then Exit;
  for I := 0 to FSearchWords.Count - 1 do
  begin
    if MatchPattern(FSearchWords[I], Word) then
    begin
      Result := True;
      Exit;
    end;
  end;
end;

procedure TKJVHighlighter.AddToken(AStart, ALen, AKind, ARule: Integer);
begin
  if ALen <= 0 then Exit;
  if FTokenCount >= Length(FTokens) then
    SetLength(FTokens, Length(FTokens) * 2 + 16);
  FTokens[FTokenCount].Start := AStart;
  FTokens[FTokenCount].Len := ALen;
  FTokens[FTokenCount].Kind := AKind;
  FTokens[FTokenCount].Rule := ARule;
  Inc(FTokenCount);
end;

procedure TKJVHighlighter.Tokenize(const S: string);
type
  TW = record
    Start, Len, BaseLen: Integer;
    Base, Fold: string;
    Rule: Integer;
    Hit: Boolean;
    Used: Boolean;
  end;
var
  Words: array of TW;
  NW, I, L, J, K, P, Pos0, Last: Integer;
  Ph: TPhraseEntry;
  Ok, SpacesOnly: Boolean;
  Part: string;
  Kind, Rule: Integer;

  procedure AddWord(AStart, ALen, ABaseLen: Integer);
  begin
    if NW >= Length(Words) then SetLength(Words, Length(Words) * 2 + 16);
    Words[NW].Start := AStart;
    Words[NW].Len := ALen;
    Words[NW].BaseLen := ABaseLen;
    Words[NW].Base := Copy(S, AStart, ABaseLen);
    Words[NW].Fold := LowerCase(Words[NW].Base);
    Words[NW].Rule := -1;
    Words[NW].Hit := False;
    Words[NW].Used := False;
    Inc(NW);
  end;

begin
  FTokenCount := 0;
  L := Length(S);
  if L = 0 then Exit;
  if Copy(S, 1, Length(HEADER_PREFIX)) = HEADER_PREFIX then
  begin
    AddToken(1, L, tkHeader, -1);
    Exit;
  end;
  if Copy(S, 1, Length(INFO_PREFIX)) = INFO_PREFIX then
  begin
    AddToken(1, L, tkInfo, -1);
    Exit;
  end;

  // split the line into words
  NW := 0;
  I := 1;
  while I <= L do
  begin
    if IsAsciiLetter(S[I]) then
    begin
      Pos0 := I;
      while (I <= L) and IsAsciiLetter(S[I]) do Inc(I);
      while (I < L) and (S[I] = '-') and IsAsciiLetter(S[I + 1]) do
      begin
        Inc(I);
        while (I <= L) and IsAsciiLetter(S[I]) do Inc(I);
      end;
      K := I - Pos0;     // base length
      // keep a possessive 's with the word
      if (I + 3 <= L) and (Ord(S[I]) = $E2) and (Ord(S[I + 1]) = $80) and
         (Ord(S[I + 2]) in [$98, $99]) and (S[I + 3] in ['s', 'S']) and
         ((I + 4 > L) or not IsAsciiLetter(S[I + 4])) then
        Inc(I, 4)
      else if (I + 1 <= L) and (S[I] = '''') and (S[I + 1] in ['s', 'S']) and
         ((I + 2 > L) or not IsAsciiLetter(S[I + 2])) then
        Inc(I, 2);
      AddWord(Pos0, I - Pos0, K);
    end
    else
      Inc(I);
  end;

  // classify words: rules first, then phrases, then search hits
  if FEnabled and (FRules <> nil) then
  begin
    for I := 0 to NW - 1 do
      Words[I].Rule := FRules.Lookup(Words[I].Base);
    for P := 0 to FRules.PhraseCount - 1 do
    begin
      Ph := FRules.PhraseAt(P);
      for I := 0 to NW - Length(Ph.Parts) do
      begin
        Ok := True;
        SpacesOnly := True;
        for J := 0 to High(Ph.Parts) do
        begin
          if Ph.CaseSensitive then Part := Words[I + J].Base else Part := Words[I + J].Fold;
          if Part <> Ph.Parts[J] then begin Ok := False; Break; end;
          if J > 0 then
            for K := Words[I + J - 1].Start + Words[I + J - 1].Len to Words[I + J].Start - 1 do
              if S[K] <> ' ' then SpacesOnly := False;
        end;
        if Ok and SpacesOnly then
          for J := 0 to High(Ph.Parts) do
          begin
            Words[I + J].Rule := Ph.Rule;
            Words[I + J].Used := (J > 0);   // merged into the first word's token
          end;
      end;
    end;
  end;
  for I := 0 to NW - 1 do
    Words[I].Hit := IsHit(Words[I].Base);

  // exact-phrase search hits: only highlight consecutive runs that match the full phrase
  for P := 0 to High(FSearchPhrases) do
  begin
    if Length(FSearchPhrases[P]) = 0 then Continue;
    I := 0;
    while I <= NW - Length(FSearchPhrases[P]) do
    begin
      Ok := True;
      for J := 0 to High(FSearchPhrases[P]) do
        if not MatchPattern(FSearchPhrases[P][J], Words[I + J].Base) then
        begin
          Ok := False;
          Break;
        end;
      if Ok then
      begin
        Words[I].Used := False;
        for J := 0 to High(FSearchPhrases[P]) do
        begin
          Words[I + J].Hit := True;
          if J > 0 then Words[I + J].Used := True;
        end;
        if (I + Length(FSearchPhrases[P]) < NW) and Words[I + Length(FSearchPhrases[P])].Used then
          Words[I + Length(FSearchPhrases[P])].Used := False;
        Inc(I, Length(FSearchPhrases[P]));
      end
      else
        Inc(I);
    end;
  end;

  // emit tokens
  Last := 1;
  I := 0;
  while I < NW do
  begin
    if Words[I].Used then begin Inc(I); Continue; end;
    J := I;
    // a phrase run: following words flagged Used belong to this token
    while (J + 1 < NW) and Words[J + 1].Used do Inc(J);
    Rule := Words[I].Rule;
    Kind := tkPlain;
    if Words[I].Hit then Kind := tkHit
    else if Rule >= 0 then Kind := tkRule;
    if J > I then
      for K := I to J do
        if Words[K].Hit then Kind := tkHit;
    if (Kind <> tkPlain) and ((Rule >= 0) or (Kind = tkHit)) then
    begin
      AddToken(Last, Words[I].Start - Last, tkPlain, -1);
      AddToken(Words[I].Start, Words[J].Start + Words[J].Len - Words[I].Start, Kind, Rule);
      Last := Words[J].Start + Words[J].Len;
    end;
    I := J + 1;
  end;
  AddToken(Last, L - Last + 1, tkPlain, -1);
end;

procedure TKJVHighlighter.SetLine(const NewValue: string; LineNumber: Integer);
begin
  inherited SetLine(NewValue, LineNumber);
  if (FRules <> nil) and (FRules.Version <> FRulesVersion) then BuildAttributes;
  FLineText := NewValue;
  Tokenize(NewValue);
  FTokenIndex := 0;
end;

procedure TKJVHighlighter.Next;
begin
  Inc(FTokenIndex);
end;

function TKJVHighlighter.GetEol: Boolean;
begin
  Result := FTokenIndex >= FTokenCount;
end;

function TKJVHighlighter.GetToken: string;
begin
  if FTokenIndex < FTokenCount then
    Result := Copy(FLineText, FTokens[FTokenIndex].Start, FTokens[FTokenIndex].Len)
  else
    Result := '';
end;

procedure TKJVHighlighter.GetTokenEx(out TokenStart: PChar; out TokenLength: Integer);
begin
  if FTokenIndex < FTokenCount then
  begin
    TokenStart := PChar(FLineText) + FTokens[FTokenIndex].Start - 1;
    TokenLength := FTokens[FTokenIndex].Len;
  end
  else
  begin
    TokenStart := nil;
    TokenLength := 0;
  end;
end;

function TKJVHighlighter.GetTokenAttribute: TSynHighlighterAttributes;
var
  R: Integer;
begin
  Result := FPlainAttr;
  if FTokenIndex >= FTokenCount then Exit;
  R := FTokens[FTokenIndex].Rule;
  case FTokens[FTokenIndex].Kind of
    tkHeader: Result := FHeaderAttr;
    tkInfo: Result := FInfoAttr;
    tkRule:
      if (R >= 0) and (R < FRuleAttrs.Count) then
        Result := TSynHighlighterAttributes(FRuleAttrs[R]);
    tkHit:
      if (R >= 0) and (R < FRuleHitAttrs.Count) then
        Result := TSynHighlighterAttributes(FRuleHitAttrs[R])
      else
        Result := FHitAttr;
  end;
end;

function TKJVHighlighter.GetTokenKind: Integer;
begin
  if FTokenIndex < FTokenCount then
    Result := FTokens[FTokenIndex].Kind
  else
    Result := tkPlain;
end;

function TKJVHighlighter.GetTokenPos: Integer;
begin
  if FTokenIndex < FTokenCount then
    Result := FTokens[FTokenIndex].Start - 1
  else
    Result := Length(FLineText);
end;

end.
