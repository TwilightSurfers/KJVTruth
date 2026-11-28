unit HighlightRules;

{ ---------------------------------------------------------------------------
  HighlightRules - the editable list of "important names" that get colored.

  A rule is a named group (for example "Deity") with a color, bold/italic
  flags and a list of words or short phrases ("Holy Ghost", "Son of man").
  Rules are stored in the plain-text file highlights.ini next to the program,
  so they can be edited by hand or on the Settings page:

      [Highlights]
      Count=2
      [Rule1]
      Name=Deity
      Enabled=1
      Color=#C00000
      Bold=1
      Italic=0
      CaseSensitive=0
      Words=God;LORD;Jehovah;Holy Ghost

  Words are separated by semicolons. When two rules contain the same word,
  the rule that is higher in the list wins.
  --------------------------------------------------------------------------- }

{$mode objfpc}{$H+}

interface

uses
  Classes, SysUtils, Contnrs, Graphics, IniFiles, Generics.Collections;

type
  { THighlightRule }

  THighlightRule = class
  public
    Name: string;
    Enabled: Boolean;
    Color: TColor;
    Bold: Boolean;
    Italic: Boolean;
    CaseSensitive: Boolean;
    Words: TStringList;       // words and phrases, one per item
    constructor Create;
    destructor Destroy; override;
    procedure Assign(Source: THighlightRule);
    function WordsAsText: string;           // "God; LORD; Holy Ghost"
    procedure SetWordsFromText(const S: string);
  end;

  TRuleIndexDictionary = specialize TDictionary<string, Integer>;

  TPhraseEntry = record
    Parts: array of string;   // lower-case words of the phrase
    Rule: Integer;
    CaseSensitive: Boolean;
  end;

  { THighlightRuleList }

  THighlightRuleList = class
  private
    FRules: TObjectList;
    FExactWords: TRuleIndexDictionary;   // case-sensitive single words
    FFoldWords: TRuleIndexDictionary;    // case-insensitive single words (lower-case keys)
    FPhrases: array of TPhraseEntry;
    FVersion: Integer;
    function GetCount: Integer;
    function GetRule(Index: Integer): THighlightRule;
  public
    constructor Create;
    destructor Destroy; override;
    procedure Clear;
    function Add: THighlightRule;
    procedure Delete(Index: Integer);
    procedure Move(FromIndex, ToIndex: Integer);
    procedure Assign(Source: THighlightRuleList);
    procedure LoadDefaults;
    procedure LoadFromFile(const AFileName: string);
    procedure SaveToFile(const AFileName: string);
    procedure Rebuild;                       // call after any edit
    function Lookup(const Word: string): Integer;   // rule index or -1
    function PhraseCount: Integer;
    function PhraseAt(Index: Integer): TPhraseEntry;
    property Count: Integer read GetCount;
    property Rules[Index: Integer]: THighlightRule read GetRule; default;
    property Version: Integer read FVersion;  // increases on every Rebuild
  end;

function ColorToHex(C: TColor): string;
function HexToColor(const S: string; Default: TColor): TColor;

implementation

function ColorToHex(C: TColor): string;
var
  RGB: LongInt;
begin
  RGB := ColorToRGB(C);
  Result := '#' + IntToHex(RGB and $FF, 2) + IntToHex((RGB shr 8) and $FF, 2) +
    IntToHex((RGB shr 16) and $FF, 2);
end;

function HexToColor(const S: string; Default: TColor): TColor;
var
  T: string;
  R, G, B: LongInt;
begin
  Result := Default;
  T := Trim(S);
  if (Length(T) = 7) and (T[1] = '#') then
  begin
    R := StrToIntDef('$' + Copy(T, 2, 2), -1);
    G := StrToIntDef('$' + Copy(T, 4, 2), -1);
    B := StrToIntDef('$' + Copy(T, 6, 2), -1);
    if (R >= 0) and (G >= 0) and (B >= 0) then
      Result := TColor(R or (G shl 8) or (B shl 16));
  end;
end;

{ THighlightRule }

constructor THighlightRule.Create;
begin
  inherited Create;
  Words := TStringList.Create;
  Enabled := True;
  Color := clRed;
  Name := 'New group';
end;

destructor THighlightRule.Destroy;
begin
  Words.Free;
  inherited Destroy;
end;

procedure THighlightRule.Assign(Source: THighlightRule);
begin
  Name := Source.Name;
  Enabled := Source.Enabled;
  Color := Source.Color;
  Bold := Source.Bold;
  Italic := Source.Italic;
  CaseSensitive := Source.CaseSensitive;
  Words.Assign(Source.Words);
end;

function THighlightRule.WordsAsText: string;
var
  I: Integer;
begin
  Result := '';
  for I := 0 to Words.Count - 1 do
  begin
    if I > 0 then Result := Result + '; ';
    Result := Result + Words[I];
  end;
end;

procedure THighlightRule.SetWordsFromText(const S: string);
var
  T: string;
  I, Start: Integer;

  procedure AddPart(const P: string);
  var
    W: string;
  begin
    W := Trim(P);
    if W <> '' then Words.Add(W);
  end;

begin
  Words.Clear;
  T := StringReplace(S, #13#10, ';', [rfReplaceAll]);
  T := StringReplace(T, #10, ';', [rfReplaceAll]);
  T := StringReplace(T, ',', ';', [rfReplaceAll]);
  Start := 1;
  for I := 1 to Length(T) do
    if T[I] = ';' then
    begin
      AddPart(Copy(T, Start, I - Start));
      Start := I + 1;
    end;
  AddPart(Copy(T, Start, MaxInt));
end;

{ THighlightRuleList }

constructor THighlightRuleList.Create;
begin
  inherited Create;
  FRules := TObjectList.Create(True);
  FExactWords := TRuleIndexDictionary.Create;
  FFoldWords := TRuleIndexDictionary.Create;
end;

destructor THighlightRuleList.Destroy;
begin
  FRules.Free;
  FExactWords.Free;
  FFoldWords.Free;
  inherited Destroy;
end;

function THighlightRuleList.GetCount: Integer;
begin
  Result := FRules.Count;
end;

function THighlightRuleList.GetRule(Index: Integer): THighlightRule;
begin
  Result := THighlightRule(FRules[Index]);
end;

procedure THighlightRuleList.Clear;
begin
  FRules.Clear;
  Rebuild;
end;

function THighlightRuleList.Add: THighlightRule;
begin
  Result := THighlightRule.Create;
  FRules.Add(Result);
end;

procedure THighlightRuleList.Delete(Index: Integer);
begin
  FRules.Delete(Index);
end;

procedure THighlightRuleList.Move(FromIndex, ToIndex: Integer);
begin
  FRules.Move(FromIndex, ToIndex);
end;

procedure THighlightRuleList.Assign(Source: THighlightRuleList);
var
  I: Integer;
begin
  FRules.Clear;
  for I := 0 to Source.Count - 1 do
    Add.Assign(Source[I]);
  Rebuild;
end;

procedure THighlightRuleList.Rebuild;
var
  R, W, J, N: Integer;
  Item, Key: string;
  Parts: TStringList;
  E: TPhraseEntry;
begin
  FExactWords.Clear;
  FFoldWords.Clear;
  SetLength(FPhrases, 0);
  for R := 0 to Count - 1 do
  begin
    if not Rules[R].Enabled then Continue;
    for W := 0 to Rules[R].Words.Count - 1 do
    begin
      Item := Trim(Rules[R].Words[W]);
      if Item = '' then Continue;
      if Pos(' ', Item) > 0 then
      begin
        Parts := TStringList.Create;
        try
          Parts.Delimiter := ' ';
          Parts.StrictDelimiter := True;
          Parts.DelimitedText := Item;
          E.Rule := R;
          E.CaseSensitive := Rules[R].CaseSensitive;
          SetLength(E.Parts, 0);
          for J := 0 to Parts.Count - 1 do
            if Parts[J] <> '' then
            begin
              N := Length(E.Parts);
              SetLength(E.Parts, N + 1);
              if E.CaseSensitive then E.Parts[N] := Parts[J]
              else E.Parts[N] := LowerCase(Parts[J]);
            end;
          if Length(E.Parts) > 1 then
          begin
            SetLength(FPhrases, Length(FPhrases) + 1);
            FPhrases[High(FPhrases)] := E;
          end
          else if Length(E.Parts) = 1 then
            Item := Parts[0];
        finally
          Parts.Free;
        end;
        if Pos(' ', Item) > 0 then Continue;
      end;
      if Rules[R].CaseSensitive then
      begin
        if not FExactWords.ContainsKey(Item) then FExactWords.Add(Item, R);
      end
      else
      begin
        Key := LowerCase(Item);
        if not FFoldWords.ContainsKey(Key) then FFoldWords.Add(Key, R);
      end;
    end;
  end;
  Inc(FVersion);
end;

function THighlightRuleList.Lookup(const Word: string): Integer;
var
  R: Integer;
begin
  // a case-sensitive rule wins when its exact spelling matches
  if FExactWords.TryGetValue(Word, R) then Exit(R);
  if FFoldWords.TryGetValue(LowerCase(Word), R) then Exit(R);
  Result := -1;
end;

function THighlightRuleList.PhraseCount: Integer;
begin
  Result := Length(FPhrases);
end;

function THighlightRuleList.PhraseAt(Index: Integer): TPhraseEntry;
begin
  Result := FPhrases[Index];
end;

procedure THighlightRuleList.LoadDefaults;

  procedure AddRule(const AName: string; AColor: TColor; ABold, ACase: Boolean;
    const AWords: string);
  var
    R: THighlightRule;
  begin
    R := Add;
    R.Name := AName;
    R.Color := AColor;
    R.Bold := ABold;
    R.CaseSensitive := ACase;
    R.SetWordsFromText(AWords);
  end;

begin
  FRules.Clear;
  AddRule('God / LORD', HexToColor('#B00020', clMaroon), True, False,
    'God; LORD; Lord; Jehovah; Almighty; Most High; Holy One; Elohim; Adonai; Father; Creator; Lord God; Ancient of days');
  AddRule('Jesus Christ', HexToColor('#0B5DAA', clNavy), True, False,
    'Jesus; Christ; Messiah; Messias; Saviour; Redeemer; Immanuel; Emmanuel; Son of God; Son of man; Lamb of God; Word of God; Jesus Christ; Christ Jesus; Lord Jesus; King of kings; Lord of lords; Alpha; Omega');
  AddRule('Holy Spirit', HexToColor('#6A1B9A', clPurple), True, False,
    'Holy Ghost; Holy Spirit; Spirit of God; Spirit of the LORD; Comforter; Spirit of truth');
  AddRule('Patriarchs and prophets', HexToColor('#8A5A00', clOlive), False, False,
    'Adam; Eve; Noah; Abraham; Abram; Sarah; Isaac; Jacob; Israel; Joseph; Moses; Aaron; Joshua; Samuel; David; Solomon; Elijah; Elisha; Isaiah; Jeremiah; Ezekiel; Daniel; Jonah');
  AddRule('Apostles and disciples', HexToColor('#00695C', clTeal), False, False,
    'Peter; Simon; Andrew; James; John; Philip; Bartholomew; Thomas; Matthew; Thaddaeus; Judas; Matthias; Paul; Saul; Barnabas; Timothy; Titus; Mary; Martha; Lazarus; Stephen');
  AddRule('Adversary', HexToColor('#37474F', clGray), True, False,
    'Satan; Devil; Lucifer; Beelzebub; Belial; Serpent; Antichrist');
  Rebuild;
end;

procedure THighlightRuleList.LoadFromFile(const AFileName: string);
var
  Ini: TIniFile;
  I, N: Integer;
  S: string;
  R: THighlightRule;
begin
  if not FileExists(AFileName) then
  begin
    LoadDefaults;
    Exit;
  end;
  Ini := TIniFile.Create(AFileName);
  try
    FRules.Clear;
    N := Ini.ReadInteger('Highlights', 'Count', 0);
    for I := 1 to N do
    begin
      S := 'Rule' + IntToStr(I);
      R := Add;
      R.Name := Ini.ReadString(S, 'Name', S);
      R.Enabled := Ini.ReadBool(S, 'Enabled', True);
      R.Color := HexToColor(Ini.ReadString(S, 'Color', '#FF0000'), clRed);
      R.Bold := Ini.ReadBool(S, 'Bold', False);
      R.Italic := Ini.ReadBool(S, 'Italic', False);
      R.CaseSensitive := Ini.ReadBool(S, 'CaseSensitive', False);
      R.SetWordsFromText(Ini.ReadString(S, 'Words', ''));
    end;
  finally
    Ini.Free;
  end;
  Rebuild;
end;

procedure THighlightRuleList.SaveToFile(const AFileName: string);
var
  Ini: TIniFile;
  I: Integer;
  S: string;
  Lines: TStringList;
begin
  // start from an empty file so deleted rules do not linger
  Lines := TStringList.Create;
  try
    Lines.Add('; KJV Truth highlight rules. Edit here or on Tools > Settings.');
    Lines.Add('; Words are separated by semicolons; phrases may contain spaces.');
    Lines.SaveToFile(AFileName);
  finally
    Lines.Free;
  end;
  Ini := TIniFile.Create(AFileName);
  try
    Ini.WriteInteger('Highlights', 'Count', Count);
    for I := 0 to Count - 1 do
    begin
      S := 'Rule' + IntToStr(I + 1);
      Ini.WriteString(S, 'Name', Rules[I].Name);
      Ini.WriteBool(S, 'Enabled', Rules[I].Enabled);
      Ini.WriteString(S, 'Color', ColorToHex(Rules[I].Color));
      Ini.WriteBool(S, 'Bold', Rules[I].Bold);
      Ini.WriteBool(S, 'Italic', Rules[I].Italic);
      Ini.WriteBool(S, 'CaseSensitive', Rules[I].CaseSensitive);
      Ini.WriteString(S, 'Words', Rules[I].WordsAsText);
    end;
    Ini.UpdateFile;
  finally
    Ini.Free;
  end;
end;

end.
