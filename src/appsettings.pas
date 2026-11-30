unit AppSettings;

{ ---------------------------------------------------------------------------
  AppSettings - every user setting, kept in plain-text files next to the
  program so a person can open and edit them:

      kjvtruth.ini   options, window position, last verse read
      stopwords.txt  one stop word per line ("#" starts a comment)
      highlights.ini the highlight rules (see HighlightRules.pas)
  --------------------------------------------------------------------------- }

{$mode objfpc}{$H+}

interface

uses
  Classes, SysUtils, IniFiles, SearchEngine, CompareEngine;

type

  { TAppSettings }

  TAppSettings = class
  private
    FDir: string;
  public
    // search options (Search menu)
    SearchAsYouType: Boolean;
    MinSearchChars: Integer;
    DebounceMs: Integer;
    Mode: TSearchMode;
    Scope: TSearchScope;
    CaseSensitive: Boolean;
    WholeWords: Boolean;
    IncludeStopWords: Boolean;
    IncludePossessives: Boolean;
    IncludeSupplied: Boolean;
    HighlightFirstInTree: Boolean;
    AutoExpandTree: Boolean;
    MaxDisplay: Integer;          // verses listed in the results tab
    // compare options (Compare menu)
    CmpIncludeStopWords: Boolean;
    CmpIncludeSupplied: Boolean;
    CmpOtherTestament: Boolean;
    CmpMinShared: Integer;
    CmpMinPhrase: Integer;
    CmpMaxResults: Integer;
    CmpMinVotes: Integer;         // cross reference votes needed
    // view
    HighlightNames: Boolean;
    DarkMode: Boolean;
    ShowVerseOfDay: Boolean;
    FontSize: Integer;
    // application
    MinimizeToTray: Boolean;
    // window and draggable control positions
    WinLeft, WinTop, WinWidth, WinHeight: Integer;
    WinMaximized: Boolean;
    TreeWidth: Integer;
    WordsPanelWidth: Integer;
    BottomHeight: Integer;
    ReaderHeight: Integer;
    ActiveResultTab: Integer;
    ActiveStatsTab: Integer;
    // last verse read
    LastBook, LastChapter, LastVerse: Integer;
    LastQuery: string;
    StopWords: TStringList;
    SavedVerses: TStringList;
    ChaptersRead: TStringList;

    constructor Create;
    destructor Destroy; override;
    function IniFileName: string;
    function StopWordsFileName: string;
    function SavedVersesFileName: string;
    function ReadingProgressFileName: string;
    function HighlightsFileName: string;
    function BibleFileName: string;
    function CrossRefFileName: string;
    procedure Load;
    procedure Save;
    procedure LoadStopWords;
    procedure SaveStopWords;
    procedure DefaultStopWords;
    procedure LoadSavedVerses;
    procedure SaveSavedVerses;
    function IsVerseSaved(const Ref: string): Boolean;
    function ToggleSavedVerse(const Ref: string): Boolean;
    procedure LoadReadingProgress;
    procedure SaveReadingProgress;
    function MarkChapterRead(const ChapRef: string): Boolean;
    function SearchOptions(ScopeBook, ScopeChapter: Integer): TSearchOptions;
    function CompareOptions: TCompareOptions;
    property Dir: string read FDir;
  end;

implementation

const
  DEFAULT_STOP_WORDS =
    'a,an,and,are,as,at,be,been,but,by,for,from,had,hast,hath,have,he,her,him,his,i,if,in,into,' +
    'is,it,its,me,my,not,o,of,on,or,our,shall,she,so,than,that,the,thee,their,them,then,there,' +
    'these,they,thine,this,those,thou,thy,to,unto,up,us,was,we,were,which,who,will,with,ye,you,your';

constructor TAppSettings.Create;
begin
  inherited Create;
  FDir := ExtractFilePath(ParamStr(0));
  StopWords := TStringList.Create;
  StopWords.CaseSensitive := False;
  SavedVerses := TStringList.Create;
  SavedVerses.CaseSensitive := False;
  ChaptersRead := TStringList.Create;
  ChaptersRead.CaseSensitive := False;
end;

destructor TAppSettings.Destroy;
begin
  ChaptersRead.Free;
  SavedVerses.Free;
  StopWords.Free;
  inherited Destroy;
end;

function TAppSettings.IniFileName: string;
begin
  Result := FDir + 'kjvtruth.ini';
end;

function TAppSettings.StopWordsFileName: string;
begin
  Result := FDir + 'stopwords.txt';
end;

function TAppSettings.SavedVersesFileName: string;
begin
  Result := FDir + 'saved_verses.txt';
end;

function TAppSettings.ReadingProgressFileName: string;
begin
  Result := FDir + 'reading_progress.txt';
end;

function TAppSettings.HighlightsFileName: string;
begin
  Result := FDir + 'highlights.ini';
end;

function TAppSettings.BibleFileName: string;
begin
  Result := FDir + 'KJV.txt';
end;

function TAppSettings.CrossRefFileName: string;
begin
  Result := FDir + 'cross_references.txt';
end;

procedure TAppSettings.DefaultStopWords;
begin
  StopWords.CommaText := DEFAULT_STOP_WORDS;
end;

procedure TAppSettings.LoadStopWords;
var
  L: TStringList;
  I: Integer;
  S: string;
begin
  StopWords.Clear;
  if not FileExists(StopWordsFileName) then
  begin
    DefaultStopWords;
    Exit;
  end;
  L := TStringList.Create;
  try
    L.LoadFromFile(StopWordsFileName);
    for I := 0 to L.Count - 1 do
    begin
      S := Trim(L[I]);
      if (S = '') or (S[1] = '#') then Continue;
      StopWords.Add(LowerCase(S));
    end;
  finally
    L.Free;
  end;
end;

procedure TAppSettings.SaveStopWords;
var
  L: TStringList;
  I: Integer;
begin
  L := TStringList.Create;
  try
    L.Add('# KJV Truth stop words - one per line, lower case.');
    L.Add('# These words are left out of searches and comparisons unless');
    L.Add('# Search > Include Stop Words (or Compare > Include Stop Words) is checked.');
    for I := 0 to StopWords.Count - 1 do
      L.Add(LowerCase(Trim(StopWords[I])));
    L.SaveToFile(StopWordsFileName);
  finally
    L.Free;
  end;
end;

procedure TAppSettings.LoadSavedVerses;
var
  L: TStringList;
  I: Integer;
  S: string;
begin
  SavedVerses.Clear;
  if not FileExists(SavedVersesFileName) then Exit;
  L := TStringList.Create;
  try
    L.LoadFromFile(SavedVersesFileName);
    for I := 0 to L.Count - 1 do
    begin
      S := Trim(L[I]);
      if (S = '') or (S[1] = '#') then Continue;
      if SavedVerses.IndexOf(S) < 0 then SavedVerses.Add(S);
    end;
  finally
    L.Free;
  end;
end;

procedure TAppSettings.SaveSavedVerses;
var
  L: TStringList;
  I: Integer;
begin
  L := TStringList.Create;
  try
    L.Add('# KJV Truth saved verses - one reference per line (for example: John 3:16).');
    for I := 0 to SavedVerses.Count - 1 do
      if Trim(SavedVerses[I]) <> '' then L.Add(Trim(SavedVerses[I]));
    L.SaveToFile(SavedVersesFileName);
  finally
    L.Free;
  end;
end;

function TAppSettings.IsVerseSaved(const Ref: string): Boolean;
begin
  Result := (Trim(Ref) <> '') and (SavedVerses.IndexOf(Trim(Ref)) >= 0);
end;

function TAppSettings.ToggleSavedVerse(const Ref: string): Boolean;
var
  Idx: Integer;
  R: string;
begin
  R := Trim(Ref);
  if R = '' then Exit(False);
  Idx := SavedVerses.IndexOf(R);
  if Idx >= 0 then
  begin
    SavedVerses.Delete(Idx);
    Result := False;
  end
  else
  begin
    SavedVerses.Insert(0, R);
    Result := True;
  end;
  SaveSavedVerses;
end;

procedure TAppSettings.LoadReadingProgress;
var
  L: TStringList;
  I: Integer;
  S: string;
begin
  ChaptersRead.Clear;
  if not FileExists(ReadingProgressFileName) then Exit;
  L := TStringList.Create;
  try
    L.LoadFromFile(ReadingProgressFileName);
    for I := 0 to L.Count - 1 do
    begin
      S := Trim(L[I]);
      if (S = '') or (S[1] = '#') then Continue;
      if ChaptersRead.IndexOf(S) < 0 then ChaptersRead.Add(S);
    end;
  finally
    L.Free;
  end;
end;

procedure TAppSettings.SaveReadingProgress;
var
  L: TStringList;
  I: Integer;
begin
  L := TStringList.Create;
  try
    L.Add('# KJV Truth reading journey - chapters visited, one per line.');
    for I := 0 to ChaptersRead.Count - 1 do
      if Trim(ChaptersRead[I]) <> '' then L.Add(Trim(ChaptersRead[I]));
    L.SaveToFile(ReadingProgressFileName);
  finally
    L.Free;
  end;
end;

function TAppSettings.MarkChapterRead(const ChapRef: string): Boolean;
var
  R: string;
begin
  R := Trim(ChapRef);
  if (R = '') or (ChaptersRead.IndexOf(R) >= 0) then Exit(False);
  ChaptersRead.Add(R);
  SaveReadingProgress;
  Result := True;
end;

procedure TAppSettings.Load;
var
  Ini: TIniFile;
begin
  Ini := TIniFile.Create(IniFileName);
  try
    SearchAsYouType := Ini.ReadBool('Search', 'SearchAsYouType', True);
    MinSearchChars := Ini.ReadInteger('Search', 'MinChars', 2);
    DebounceMs := Ini.ReadInteger('Search', 'DebounceMs', 350);
    Mode := TSearchMode(Ini.ReadInteger('Search', 'Mode', Ord(smAllWords)));
    Scope := TSearchScope(Ini.ReadInteger('Search', 'Scope', Ord(ssWholeBible)));
    CaseSensitive := Ini.ReadBool('Search', 'CaseSensitive', False);
    WholeWords := Ini.ReadBool('Search', 'WholeWords', True);
    IncludeStopWords := Ini.ReadBool('Search', 'IncludeStopWords', False);
    IncludePossessives := Ini.ReadBool('Search', 'IncludePossessives', True);
    IncludeSupplied := Ini.ReadBool('Search', 'IncludeSuppliedWords', True);
    HighlightFirstInTree := Ini.ReadBool('Search', 'HighlightFirstInTree', True);
    AutoExpandTree := Ini.ReadBool('Search', 'AutoExpandTree', True);
    MaxDisplay := Ini.ReadInteger('Search', 'MaxDisplay', 300);

    CmpIncludeStopWords := Ini.ReadBool('Compare', 'IncludeStopWords', False);
    CmpIncludeSupplied := Ini.ReadBool('Compare', 'IncludeSuppliedWords', True);
    CmpOtherTestament := Ini.ReadBool('Compare', 'OtherTestamentOnly', False);
    CmpMinShared := Ini.ReadInteger('Compare', 'MinSharedWords', 4);
    CmpMinPhrase := Ini.ReadInteger('Compare', 'MinPhraseWords', 4);
    CmpMaxResults := Ini.ReadInteger('Compare', 'MaxResults', 50);
    CmpMinVotes := Ini.ReadInteger('Compare', 'MinCrossRefVotes', 0);

    HighlightNames := Ini.ReadBool('View', 'HighlightNames', True);
    DarkMode := Ini.ReadBool('View', 'DarkMode', False);
    ShowVerseOfDay := Ini.ReadBool('View', 'ShowVerseOfDay', True);
    FontSize := Ini.ReadInteger('View', 'FontSize', 11);

    MinimizeToTray := Ini.ReadBool('Application', 'MinimizeToTray', True);

    WinLeft := Ini.ReadInteger('Window', 'Left', -1);
    WinTop := Ini.ReadInteger('Window', 'Top', -1);
    WinWidth := Ini.ReadInteger('Window', 'Width', 1387);
    WinHeight := Ini.ReadInteger('Window', 'Height', 800);
    WinMaximized := Ini.ReadBool('Window', 'Maximized', False);
    TreeWidth := Ini.ReadInteger('Window', 'TreeWidth', 280);
    WordsPanelWidth := Ini.ReadInteger('Window', 'WordsPanelWidth', 337);
    BottomHeight := Ini.ReadInteger('Window', 'BottomHeight', 230);
    ReaderHeight := Ini.ReadInteger('Window', 'ReaderHeight', 220);
    ActiveResultTab := Ini.ReadInteger('Window', 'ActiveResultTab', 0);
    ActiveStatsTab := Ini.ReadInteger('Window', 'ActiveStatsTab', 0);

    LastBook := Ini.ReadInteger('Reading', 'Book', 0);
    LastChapter := Ini.ReadInteger('Reading', 'Chapter', 1);
    LastVerse := Ini.ReadInteger('Reading', 'Verse', 1);
    LastQuery := Ini.ReadString('Reading', 'Query', '');
  finally
    Ini.Free;
  end;
  if MinSearchChars < 1 then MinSearchChars := 1;
  if DebounceMs < 0 then DebounceMs := 0;
  if CmpMinShared < 1 then CmpMinShared := 1;
  if CmpMinPhrase < 2 then CmpMinPhrase := 2;
  if CmpMaxResults < 1 then CmpMaxResults := 1;
  if MaxDisplay < 1 then MaxDisplay := 1;
  if FontSize < 6 then FontSize := 6;
  LoadStopWords;
  LoadSavedVerses;
  LoadReadingProgress;
end;

procedure TAppSettings.Save;
var
  Ini: TIniFile;
begin
  Ini := TIniFile.Create(IniFileName);
  try
    Ini.WriteBool('Search', 'SearchAsYouType', SearchAsYouType);
    Ini.WriteInteger('Search', 'MinChars', MinSearchChars);
    Ini.WriteInteger('Search', 'DebounceMs', DebounceMs);
    Ini.WriteInteger('Search', 'Mode', Ord(Mode));
    Ini.WriteInteger('Search', 'Scope', Ord(Scope));
    Ini.WriteBool('Search', 'CaseSensitive', CaseSensitive);
    Ini.WriteBool('Search', 'WholeWords', WholeWords);
    Ini.WriteBool('Search', 'IncludeStopWords', IncludeStopWords);
    Ini.WriteBool('Search', 'IncludePossessives', IncludePossessives);
    Ini.WriteBool('Search', 'IncludeSuppliedWords', IncludeSupplied);
    Ini.WriteBool('Search', 'HighlightFirstInTree', HighlightFirstInTree);
    Ini.WriteBool('Search', 'AutoExpandTree', AutoExpandTree);
    Ini.WriteInteger('Search', 'MaxDisplay', MaxDisplay);

    Ini.WriteBool('Compare', 'IncludeStopWords', CmpIncludeStopWords);
    Ini.WriteBool('Compare', 'IncludeSuppliedWords', CmpIncludeSupplied);
    Ini.WriteBool('Compare', 'OtherTestamentOnly', CmpOtherTestament);
    Ini.WriteInteger('Compare', 'MinSharedWords', CmpMinShared);
    Ini.WriteInteger('Compare', 'MinPhraseWords', CmpMinPhrase);
    Ini.WriteInteger('Compare', 'MaxResults', CmpMaxResults);
    Ini.WriteInteger('Compare', 'MinCrossRefVotes', CmpMinVotes);

    Ini.WriteBool('View', 'HighlightNames', HighlightNames);
    Ini.WriteBool('View', 'DarkMode', DarkMode);
    Ini.WriteBool('View', 'ShowVerseOfDay', ShowVerseOfDay);
    Ini.WriteInteger('View', 'FontSize', FontSize);

    Ini.WriteBool('Application', 'MinimizeToTray', MinimizeToTray);

    Ini.WriteInteger('Window', 'Left', WinLeft);
    Ini.WriteInteger('Window', 'Top', WinTop);
    Ini.WriteInteger('Window', 'Width', WinWidth);
    Ini.WriteInteger('Window', 'Height', WinHeight);
    Ini.WriteBool('Window', 'Maximized', WinMaximized);
    Ini.WriteInteger('Window', 'TreeWidth', TreeWidth);
    Ini.WriteInteger('Window', 'WordsPanelWidth', WordsPanelWidth);
    Ini.WriteInteger('Window', 'BottomHeight', BottomHeight);
    Ini.WriteInteger('Window', 'ReaderHeight', ReaderHeight);
    Ini.WriteInteger('Window', 'ActiveResultTab', ActiveResultTab);
    Ini.WriteInteger('Window', 'ActiveStatsTab', ActiveStatsTab);

    Ini.WriteInteger('Reading', 'Book', LastBook);
    Ini.WriteInteger('Reading', 'Chapter', LastChapter);
    Ini.WriteInteger('Reading', 'Verse', LastVerse);
    Ini.WriteString('Reading', 'Query', LastQuery);
    Ini.UpdateFile;
  finally
    Ini.Free;
  end;
  SaveStopWords;
end;

function TAppSettings.SearchOptions(ScopeBook, ScopeChapter: Integer): TSearchOptions;
begin
  Result.Mode := Mode;
  Result.Scope := Scope;
  Result.ScopeBook := ScopeBook;
  Result.ScopeChapterIndex := ScopeChapter;
  Result.IncludeStopWords := IncludeStopWords;
  Result.CaseSensitive := CaseSensitive;
  Result.WholeWords := WholeWords;
  Result.IncludePossessives := IncludePossessives;
  Result.IncludeSupplied := IncludeSupplied;
end;

function TAppSettings.CompareOptions: TCompareOptions;
begin
  Result.IncludeStopWords := CmpIncludeStopWords;
  Result.IncludeSupplied := CmpIncludeSupplied;
  Result.MinSharedWords := CmpMinShared;
  Result.MinPhraseWords := CmpMinPhrase;
  Result.MaxResults := CmpMaxResults;
  Result.OtherTestamentOnly := CmpOtherTestament;
end;

end.
