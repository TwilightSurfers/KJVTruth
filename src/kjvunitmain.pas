unit KJVunitMain;

{ ---------------------------------------------------------------------------
  KJVunitMain - the main window of KJV Truth.

  Layout
    top      search box (search as you type), previous / next verse
    left     Bible tree (book > chapter > verse)
    center   reader (the chapter, the verse being read is highlighted) and
             result tabs: similar verses, shared phrases, cross references,
             search results
    right    every word of the verse being read with its Bible-wide counts
    bottom   exact counts for the search: summary, by book, by chapter

  Rules from Lazarus-Pascal-Skill: every command is an action in ActionList1,
  the menus, buttons and popup menus only point at actions.
  --------------------------------------------------------------------------- }

{$mode objfpc}{$H+}

interface

uses
  Classes, SysUtils, Forms, Controls, Graphics, Dialogs, ExtCtrls, ComCtrls,
  ActnList, StdCtrls, Menus, Buttons, Clipbrd, LCLType, LCLIntf, Math, StrUtils,
  SynEdit, SynEditWrappedView,
  BibleData, SearchEngine, CompareEngine, CrossRefs, HighlightRules,
  KJVHighlighter, AppSettings, ResultView, SettingsForm, NumberStats, PdfReport,
  AppTheme, VerseOfDay;

type

  { TForm1 }

  TForm1 = class(TForm)
    acAbout: TAction;
    acAutoExpandTree: TAction;
    acCaseSensitive: TAction;
    acClearSearch: TAction;
    acCmpOtherTestament: TAction;
    acCmpStopWords: TAction;
    acCmpSupplied: TAction;
    acCopyVerse: TAction;
    acDarkMode: TAction;
    acDismissVotd: TAction;
    acExit: TAction;
    acExport: TAction;
    acExportPdf: TAction;
    acFocusSearch: TAction;
    acGoTo: TAction;
    acGoToVotd: TAction;
    acHighlightFirstInTree: TAction;
    acHighlightNames: TAction;
    acIncludePossessives: TAction;
    acIncludeStopWords: TAction;
    acIncludeSupplied: TAction;
    acMinimizeToTray: TAction;
    acModeAll: TAction;
    acModeAny: TAction;
    acModePhrase: TAction;
    acNextChapter: TAction;
    acNextVerse: TAction;
    acOpenFolder: TAction;
    acOpenReference: TAction;
    acPrevChapter: TAction;
    acPrevVerse: TAction;
    acReaderPick: TAction;
    acRefreshCompare: TAction;
    acReload: TAction;
    acRestore: TAction;
    acScopeBible: TAction;
    acScopeBook: TAction;
    acScopeChapter: TAction;
    acScopeNT: TAction;
    acScopeOT: TAction;
    acSearch: TAction;
    acSearchAsYouType: TAction;
    acSettings: TAction;
    acShowVotd: TAction;
    acWholeWords: TAction;
    acExactMatch: TAction;
    acToggleSaveVerse: TAction;
    acSavedVerses: TAction;
    acBookPicker: TAction;
    ActionList1: TActionList;
    btnBookPicker: TSpeedButton;
    btnClear: TButton;
    btnExportPdf: TSpeedButton;
    btnGoTo: TSpeedButton;
    btnNext: TSpeedButton;
    btnNextChap: TSpeedButton;
    btnPrev: TSpeedButton;
    btnPrevChap: TSpeedButton;
    btnSearch: TButton;
    btnVotdDismiss: TSpeedButton;
    btnVotdRead: TSpeedButton;
    chkAutoExpandTree: TCheckBox;
    chkExactMatch: TCheckBox;
    chkHighlightFirst: TCheckBox;
    edtSearch: TEdit;
    EditorPopup: TPopupMenu;
    ilTabs: TImageList;
    lblSearch: TLabel;
    lblSearchInfo: TLabel;
    lblVerseWords: TLabel;
    lblVotd: TLabel;
    lvBooks: TListView;
    lvChapters: TListView;
    lvNumbers: TListView;
    lvVerseWords: TListView;
    MainMenu1: TMainMenu;
    memSummary: TMemo;
    tm1: TMenuItem;
    pm1: TMenuItem;
    mi1: TMenuItem;
    pm2: TMenuItem;
    tm2: TMenuItem;
    mi2: TMenuItem;
    mi3: TMenuItem;
    tm3: TMenuItem;
    tm4: TMenuItem;
    mi4: TMenuItem;
    mi5: TMenuItem;
    mi6: TMenuItem;
    mi7: TMenuItem;
    mi8: TMenuItem;
    mi9: TMenuItem;
    mi10: TMenuItem;
    mi11: TMenuItem;
    mi12: TMenuItem;
    mi13: TMenuItem;
    mi14: TMenuItem;
    mi15: TMenuItem;
    mi16: TMenuItem;
    mi17: TMenuItem;
    mi18: TMenuItem;
    mi19: TMenuItem;
    mi20: TMenuItem;
    mi21: TMenuItem;
    mi22: TMenuItem;
    mi23: TMenuItem;
    mi24: TMenuItem;
    mi25: TMenuItem;
    mi26: TMenuItem;
    mi27: TMenuItem;
    mi28: TMenuItem;
    mi29: TMenuItem;
    mi30: TMenuItem;
    mi31: TMenuItem;
    mi32: TMenuItem;
    mi33: TMenuItem;
    mi34: TMenuItem;
    mi35: TMenuItem;
    mi36: TMenuItem;
    mi37: TMenuItem;
    mi38: TMenuItem;
    mi39: TMenuItem;
    mi40: TMenuItem;
    mi41: TMenuItem;
    mi42: TMenuItem;
    mi43: TMenuItem;
    mi44: TMenuItem;
    mi45: TMenuItem;
    mi46: TMenuItem;
    mi47: TMenuItem;
    mi48: TMenuItem;
    mi49: TMenuItem;
    mi50: TMenuItem;
    mi51: TMenuItem;
    mi52: TMenuItem;
    mi53: TMenuItem;
    miAutoExpandTree: TMenuItem;
    miDarkMode: TMenuItem;
    miExportPdf: TMenuItem;
    miHighlightFirstInTree: TMenuItem;
    miShowVotd: TMenuItem;
    miToggleSaveVerse: TMenuItem;
    miSavedVerses: TMenuItem;
    miBookPicker: TMenuItem;
    miTreeSep: TMenuItem;
    tmDarkMode: TMenuItem;
    Panel1: TPanel;
    Panel2: TPanel;
    Panel3: TPanel;
    Panel4: TPanel;
    Panel5: TPanel;
    pnlReaderNav: TPanel;
    pnlVotd: TPanel;
    pgResults: TPageControl;
    pgStats: TPageControl;
    SaveDialog1: TSaveDialog;
    SavePdfDialog: TSaveDialog;
    seReader: TSynEdit;
    seSearch: TSynEdit;
    seSimilar: TSynEdit;
    sePhrases: TSynEdit;
    seXRefs: TSynEdit;
    SearchTimer: TTimer;
    Splitter1: TSplitter;
    Splitter2: TSplitter;
    Splitter3: TSplitter;
    Splitter4: TSplitter;
    StatusBar1: TStatusBar;
    StatusTimer: TTimer;
    TrayIcon1: TTrayIcon;
    TrayMenu: TPopupMenu;
    TreeView1: TTreeView;
    tsBooks: TTabSheet;
    tsChapters: TTabSheet;
    tsNumbers: TTabSheet;
    tsPhrases: TTabSheet;
    tsSearch: TTabSheet;
    tsSimilar: TTabSheet;
    tsSummary: TTabSheet;
    tsXRefs: TTabSheet;
    procedure acAboutExecute(Sender: TObject);
    procedure acClearSearchExecute(Sender: TObject);
    procedure acCopyVerseExecute(Sender: TObject);
    procedure acToggleSaveVerseExecute(Sender: TObject);
    procedure acSavedVersesExecute(Sender: TObject);
    procedure acDismissVotdExecute(Sender: TObject);
    procedure acExitExecute(Sender: TObject);
    procedure acExportExecute(Sender: TObject);
    procedure acExportPdfExecute(Sender: TObject);
    procedure acFocusSearchExecute(Sender: TObject);
    procedure acGoToExecute(Sender: TObject);
    procedure acBookPickerExecute(Sender: TObject);
    procedure acGoToVotdExecute(Sender: TObject);
    procedure acMinimizeToTrayExecute(Sender: TObject);
    procedure acNextChapterExecute(Sender: TObject);
    procedure acNextVerseExecute(Sender: TObject);
    procedure acOpenFolderExecute(Sender: TObject);
    procedure acOpenReferenceExecute(Sender: TObject);
    procedure acPrevChapterExecute(Sender: TObject);
    procedure acPrevVerseExecute(Sender: TObject);
    procedure acReaderPickExecute(Sender: TObject);
    procedure acRefreshCompareExecute(Sender: TObject);
    procedure acReloadExecute(Sender: TObject);
    procedure acRestoreExecute(Sender: TObject);
    procedure acSearchExecute(Sender: TObject);
    procedure acSettingsExecute(Sender: TObject);
    procedure ActionList1Update(AAction: TBasicAction; var Handled: Boolean);
    procedure edtSearchChange(Sender: TObject);
    procedure edtSearchKeyDown(Sender: TObject; var Key: Word; Shift: TShiftState);
    procedure FormChangeBounds(Sender: TObject);
    procedure FormCloseQuery(Sender: TObject; var CanClose: Boolean);
    procedure FormCreate(Sender: TObject);
    procedure FormDestroy(Sender: TObject);
    procedure FormShow(Sender: TObject);
    procedure FormWindowStateChange(Sender: TObject);
    procedure lblVotdClick(Sender: TObject);
    procedure lvChaptersDblClick(Sender: TObject);
    procedure lvColumnClick(Sender: TObject; Column: TListColumn);
    procedure lvCustomDrawItem(Sender: TCustomListView; Item: TListItem;
      State: TCustomDrawState; var DefaultDraw: Boolean);
    procedure lvCustomDrawSubItem(Sender: TCustomListView; Item: TListItem;
      SubItem: Integer; State: TCustomDrawState; var DefaultDraw: Boolean);
    procedure lvVerseWordsDblClick(Sender: TObject);
    procedure OptionActionExecute(Sender: TObject);
    procedure SearchTimerTimer(Sender: TObject);
    procedure seReaderClick(Sender: TObject);
    procedure seReaderKeyUp(Sender: TObject; var Key: Word; Shift: TShiftState);
    procedure seResultDblClick(Sender: TObject);
    procedure SplitterPaint(Sender: TObject);
    procedure StatusTimerTimer(Sender: TObject);
    procedure TrayIcon1DblClick(Sender: TObject);
    procedure TreeView1CustomDrawItem(Sender: TCustomTreeView; Node: TTreeNode;
      State: TCustomDrawState; var DefaultDraw: Boolean);
    procedure TreeView1MouseMove(Sender: TObject; Shift: TShiftState; X, Y: Integer);
    procedure TreeView1SelectionChanged(Sender: TObject);
  private
    Settings: TAppSettings;
    Rules: THighlightRuleList;
    Bible: TBible;
    Engine: TSearchEngine;
    Compare: TCompareEngine;
    XRefs: TCrossReferences;
    FResult: TSearchResult;
    FVerseStats: TSearchResult;
    FLastSimilar: TSimilarArray;
    FLastPhrases: TPhraseArray;
    FLastXRefs: TXRefArray;
    FLastNumberRows: TNumberRowArray;
    hlReader, hlSimilar, hlPhrases, hlXRefs, hlSearch: TKJVHighlighter;
    VerseNodes: array of TTreeNode;
    FFirstMatchNode: TTreeNode;
    FLastHintNode: TTreeNode;
    FVotdVerse: Integer;
    CurVerse: Integer;
    FShownChapter: Integer;
    FLoaded: Boolean;
    FBusy: Boolean;
    FSelecting: Boolean;
    FLoadingUi: Boolean;
    FSortColumn: Integer;
    FSortDesc: Boolean;
    FNormalBounds: TRect;
    FWindowReady: Boolean;
    FFirstShowDone: Boolean;
    FLastIns, FLastCaps, FLastNum: string;
    procedure AlignSplitters;
    procedure LoadTabIcons;
    procedure UpdateVerseOfDay;
    procedure HighlightFirstOccurrenceInTree;
    function NodeHintText(Node: TTreeNode): string;
    procedure LoadBible;
    procedure BuildTree;
    procedure SelectVerse(V: Integer; FromTree: Boolean);
    procedure GoToReference(const Ref: string);
    procedure DoSearch;
    procedure RefreshCompare;
    procedure RefreshVerseWords;
    procedure RefreshVerseCounts;
    procedure RefreshNumbers;
    procedure UpdateSearchHighlight;
    procedure ApplyHighlighters;
    procedure ApplyTheme;
    procedure ApplyFont;
    procedure ApplyWindowSettings;
    procedure StoreWindowSettings;
    procedure SetMessage(const S: string);
    function VerseWordList(V: Integer; AllWords: Boolean): TStringList;
    procedure WriteResultsToFile(const AFileName: string);
  end;

var
  Form1: TForm1;

implementation

{$R *.lfm}

function CompareListItems(Item1, Item2: TListItem; AParam: PtrInt): Integer; stdcall;
var
  Col: Integer;

  function CellText(Item: TListItem): string;
  begin
    if Col = 0 then
      Exit(IntToStr(PtrUInt(Item.Data)));
    if Col - 1 < Item.SubItems.Count then
      Result := Item.SubItems[Col - 1]
    else
      Result := '';
    Result := StringReplace(StringReplace(Result, ',', '', [rfReplaceAll]), '%', '', [rfReplaceAll]);
  end;

const
  NOT_A_NUMBER = -1.0E99;
var
  A, B: Double;
  S1, S2: string;
begin
  Col := AParam div 2;
  // a TOTAL row (Data = 100000) always stays at the bottom
  if PtrUInt(Item1.Data) = 100000 then Exit(1);
  if PtrUInt(Item2.Data) = 100000 then Exit(-1);
  S1 := CellText(Item1);
  S2 := CellText(Item2);
  A := StrToFloatDef(S1, NOT_A_NUMBER);
  B := StrToFloatDef(S2, NOT_A_NUMBER);
  if (A > NOT_A_NUMBER) and (B > NOT_A_NUMBER) then
  begin
    if A < B then Result := -1
    else if A > B then Result := 1
    else Result := 0;
  end
  else
    Result := CompareText(S1, S2);
  if (AParam mod 2) = 1 then Result := -Result;
end;

{ ---- life cycle ---------------------------------------------------------- }

procedure TForm1.FormCreate(Sender: TObject);
var
  Ed: TSynEdit;
  I: Integer;
begin
  Caption := Application.Title;
  TrayIcon1.Icon.Assign(Application.Icon);
  TrayIcon1.Hint := Application.Title;
  CurVerse := -1;
  FShownChapter := -1;
  FSortColumn := -1;

  Settings := TAppSettings.Create;
  Settings.Load;
  LoadTabIcons;
  Rules := THighlightRuleList.Create;
  Rules.LoadFromFile(Settings.HighlightsFileName);
  if not FileExists(Settings.HighlightsFileName) then
    Rules.SaveToFile(Settings.HighlightsFileName);
  if not FileExists(Settings.StopWordsFileName) then
    Settings.SaveStopWords;

  hlReader := TKJVHighlighter.Create(Self);
  hlSimilar := TKJVHighlighter.Create(Self);
  hlPhrases := TKJVHighlighter.Create(Self);
  hlXRefs := TKJVHighlighter.Create(Self);
  hlSearch := TKJVHighlighter.Create(Self);
  seReader.Highlighter := hlReader;
  seSimilar.Highlighter := hlSimilar;
  sePhrases.Highlighter := hlPhrases;
  seXRefs.Highlighter := hlXRefs;
  seSearch.Highlighter := hlSearch;
  seReader.LineHighlightColor.Background := $00D8F0D8;
  for I := 0 to ComponentCount - 1 do
    if Components[I] is TSynEdit then
    begin
      Ed := TSynEdit(Components[I]);
      TLazSynEditLineWrapPlugin.Create(Ed);
    end;
  ApplyHighlighters;
  ApplyFont;
  ApplyWindowSettings;
  ApplyTheme;
  FWindowReady := True;
  if not FileExists(Settings.IniFileName) then
  begin
    StoreWindowSettings;
    Settings.Save;
  end;
  LoadBible;
end;

procedure TForm1.FormDestroy(Sender: TObject);
begin
  FResult.Free;
  FVerseStats.Free;
  XRefs.Free;
  Compare.Free;
  Engine.Free;
  Bible.Free;
  Rules.Free;
  Settings.Free;
end;

procedure TForm1.FormCloseQuery(Sender: TObject; var CanClose: Boolean);
begin
  CanClose := MessageDlg('Exit KJV Truth', 'Are you sure you want to exit KJV Truth?',
    mtConfirmation, [mbYes, mbNo], 0) = mrYes;
  if CanClose then
  begin
    StoreWindowSettings;
    Settings.Save;
  end;
end;

procedure TForm1.FormWindowStateChange(Sender: TObject);
begin
  if (WindowState = wsMinimized) and Settings.MinimizeToTray then
    acMinimizeToTray.Execute;
end;

procedure TForm1.TrayIcon1DblClick(Sender: TObject);
begin
  acRestore.Execute;
end;

const
  IMG_TREE_BIBLE    = 8;
  IMG_TREE_BOOK     = 9;
  IMG_TREE_CHAPTER  = 10;
  IMG_TREE_VERSE    = 11;
  IMG_TREE_HIT      = 12;
  IMG_TREE_SELECTED = 13;

procedure TForm1.LoadTabIcons;
const
  ICON_NAMES: array[0..13] of string = (
    'tab_similar', 'tab_phrases', 'tab_xrefs', 'tab_search',
    'tab_summary', 'tab_books', 'tab_chapters', 'tab_numbers',
    'tree_bible', 'tree_book', 'tree_chapter', 'tree_verse', 'tree_hit',
    'tree_selected');
var
  Dir, Base: string;
  I: Integer;
  P16, P24, P32: TPortableNetworkGraphic;
begin
  Dir := Settings.Dir + 'assets' + PathDelim + 'icons' + PathDelim;
  ilTabs.Clear;
  ilTabs.Scaled := True;
  ilTabs.RegisterResolutions([16, 24, 32]);
  for I := 0 to High(ICON_NAMES) do
  begin
    Base := Dir + ICON_NAMES[I];
    if not FileExists(Base + '_16.png') then Continue;
    P16 := TPortableNetworkGraphic.Create;
    P24 := TPortableNetworkGraphic.Create;
    P32 := TPortableNetworkGraphic.Create;
    try
      P16.LoadFromFile(Base + '_16.png');
      if FileExists(Base + '_24.png') then P24.LoadFromFile(Base + '_24.png')
      else P24.Assign(P16);
      if FileExists(Base + '_32.png') then P32.LoadFromFile(Base + '_32.png')
      else P32.Assign(P24);
      ilTabs.AddMultipleResolutions([TCustomBitmap(P16), TCustomBitmap(P24), TCustomBitmap(P32)]);
    finally
      P16.Free;
      P24.Free;
      P32.Free;
    end;
  end;
end;

procedure TForm1.UpdateVerseOfDay;
var
  Ref, Txt: string;
begin
  pnlVotd.Visible := Settings.ShowVerseOfDay and FLoaded;
  if not pnlVotd.Visible then Exit;
  FVotdVerse := VerseOfDayVerseIndex(Bible, Date);
  Ref := Bible.VerseRef(FVotdVerse);
  Txt := Bible.Verses[FVotdVerse].Text;
  lblVotd.Caption := Format('Verse of the Day (%s): "%s"', [Ref, Txt]);
  lblVotd.Hint := Ref + LineEnding + Txt + LineEnding + '(Click to read and compare)';
  lblVotd.ShowHint := True;
end;

procedure TForm1.acGoToVotdExecute(Sender: TObject);
begin
  if FLoaded and (FVotdVerse >= 0) then
    SelectVerse(FVotdVerse, False);
end;

procedure TForm1.acDismissVotdExecute(Sender: TObject);
begin
  Settings.ShowVerseOfDay := False;
  pnlVotd.Visible := False;
  Settings.Save;
end;

procedure TForm1.lblVotdClick(Sender: TObject);
begin
  acGoToVotd.Execute;
end;

procedure TForm1.FormChangeBounds(Sender: TObject);
begin
  if FWindowReady and Visible and (WindowState = wsNormal) then
    FNormalBounds := BoundsRect;
end;

procedure TForm1.AlignSplitters;
begin
  DisableAlign;
  try
    // Bottom stack (from bottom up): StatusBar1 -> Panel3 -> Splitter2
    StatusBar1.Top := ClientHeight;
    Panel3.Top := StatusBar1.Top - Panel3.Height;
    Splitter2.Top := Panel3.Top - Splitter2.Height;

    // Left stack (left to right): Panel2 -> Splitter1
    Panel2.Left := 0;
    Splitter1.Left := Panel2.Width;

    // Right stack (right to left): Panel4 -> Splitter3
    Panel4.Left := ClientWidth - Panel4.Width;
    Splitter3.Left := Panel4.Left - Splitter3.Width;
  finally
    EnableAlign;
  end;

  Panel5.DisableAlign;
  try
    // Center vertical stack (top down): pnlReaderNav -> seReader -> Splitter4 -> pgResults
    pnlReaderNav.Top := 0;
    seReader.Top := pnlReaderNav.Height;
    Splitter4.Top := seReader.Top + seReader.Height;
  finally
    Panel5.EnableAlign;
  end;
end;

procedure TForm1.FormShow(Sender: TObject);
begin
  if FFirstShowDone then Exit;
  FFirstShowDone := True;
  // Re-clamp panels against actual client size after DPI/maximize and ensure splitters stay on the right side
  Panel2.Width := Max(160, Min(Panel2.Width, Max(280, (ClientWidth * 35) div 100)));
  Panel4.Width := Max(180, Min(Panel4.Width, Max(320, (ClientWidth * 35) div 100)));
  Panel3.Height := Max(150, Min(Panel3.Height, Max(230, (ClientHeight * 45) div 100)));
  seReader.Height := Max(110, Min(seReader.Height, Max(200, (Panel5.ClientHeight * 65) div 100)));
  AlignSplitters;
  // Re-apply native Win32 dark themes now that all child window handles are live
  ApplyTheme;
end;

procedure TForm1.SplitterPaint(Sender: TObject);
var
  Sp: TSplitter;
  P: TThemePalette;
  CX, CY, I: Integer;
begin
  Sp := Sender as TSplitter;
  P := AppTheme.GetPalette(Settings.DarkMode);
  Sp.Canvas.Brush.Color := P.SplitterBg;
  Sp.Canvas.FillRect(Sp.ClientRect);
  // Draw a subtle 3-dot grip in the center so splitters are easy to spot and grab
  Sp.Canvas.Brush.Color := P.TextMuted;
  CX := Sp.Width div 2;
  CY := Sp.Height div 2;
  if Sp.Align in [alTop, alBottom] then
  begin
    for I := -1 to 1 do
      Sp.Canvas.FillRect(CX + I * 10 - 2, CY - 1, CX + I * 10 + 3, CY + 2);
  end
  else
  begin
    for I := -1 to 1 do
      Sp.Canvas.FillRect(CX - 1, CY + I * 10 - 2, CX + 2, CY + I * 10 + 3);
  end;
end;

procedure TForm1.ApplyWindowSettings;
var
  Mon: TMonitor;
  WA: TRect;
  W, H, L, T: Integer;
begin
  W := Max(640, Settings.WinWidth);
  H := Max(480, Settings.WinHeight);
  if (Settings.WinLeft >= 0) and (Settings.WinTop >= 0) then
  begin
    L := Settings.WinLeft;
    T := Settings.WinTop;
    Mon := Screen.MonitorFromPoint(Point(L + 40, T + 20));
    if Mon <> nil then
    begin
      WA := Mon.WorkareaRect;
      if W > WA.Width then W := WA.Width;
      if H > WA.Height then H := WA.Height;
      if (L < WA.Left) or (L + 80 > WA.Right) then L := WA.Left + (WA.Width - W) div 2;
      if (T < WA.Top) or (T + 40 > WA.Bottom) then T := WA.Top + (WA.Height - H) div 2;
    end;
    SetBounds(L, T, W, H);
  end
  else
  begin
    Width := W;
    Height := H;
    Position := poScreenCenter;
  end;
  FNormalBounds := BoundsRect;

  // Restore all draggable splitter/panel positions cleanly and guarantee stacking order
  Panel2.Width := Max(160, Min(Settings.TreeWidth, Max(280, (ClientWidth * 35) div 100)));
  Panel4.Width := Max(180, Min(Settings.WordsPanelWidth, Max(320, (ClientWidth * 35) div 100)));
  Panel3.Height := Max(150, Min(Settings.BottomHeight, Max(230, (ClientHeight * 45) div 100)));
  seReader.Height := Max(110, Min(Settings.ReaderHeight, Max(200, (Panel5.ClientHeight * 65) div 100)));
  AlignSplitters;

  if (Settings.ActiveResultTab >= 0) and (Settings.ActiveResultTab < pgResults.PageCount) then
    pgResults.ActivePageIndex := Settings.ActiveResultTab;
  if (Settings.ActiveStatsTab >= 0) and (Settings.ActiveStatsTab < pgStats.PageCount) then
    pgStats.ActivePageIndex := Settings.ActiveStatsTab;

  if Settings.WinMaximized then WindowState := wsMaximized;
end;

procedure TForm1.StoreWindowSettings;
begin
  Settings.WinMaximized := WindowState = wsMaximized;
  if WindowState = wsNormal then
    FNormalBounds := BoundsRect;
  if (FNormalBounds.Right > FNormalBounds.Left) and (FNormalBounds.Bottom > FNormalBounds.Top) then
  begin
    Settings.WinLeft := FNormalBounds.Left;
    Settings.WinTop := FNormalBounds.Top;
    Settings.WinWidth := FNormalBounds.Right - FNormalBounds.Left;
    Settings.WinHeight := FNormalBounds.Bottom - FNormalBounds.Top;
  end;
  Settings.TreeWidth := Panel2.Width;
  Settings.WordsPanelWidth := Panel4.Width;
  Settings.BottomHeight := Panel3.Height;
  Settings.ReaderHeight := seReader.Height;
  Settings.ActiveResultTab := pgResults.ActivePageIndex;
  Settings.ActiveStatsTab := pgStats.ActivePageIndex;
  if edtSearch <> nil then Settings.LastQuery := edtSearch.Text;
end;

procedure TForm1.ApplyTheme;
var
  I: Integer;
begin
  ApplyThemeToForm(Self, Settings.DarkMode);
  for I := 0 to ComponentCount - 1 do
    if Components[I] is TKJVHighlighter then
      TKJVHighlighter(Components[I]).SetDarkMode(Settings.DarkMode);
  for I := 0 to ComponentCount - 1 do
    if Components[I] is TSynEdit then
      TSynEdit(Components[I]).Invalidate;
end;

procedure TForm1.ApplyFont;
var
  I: Integer;
begin
  for I := 0 to ComponentCount - 1 do
    if Components[I] is TSynEdit then
      TSynEdit(Components[I]).Font.Size := Settings.FontSize;
  memSummary.Font.Size := Max(8, Settings.FontSize - 2);
end;

procedure TForm1.ApplyHighlighters;
var
  I: Integer;
begin
  for I := 0 to ComponentCount - 1 do
    if Components[I] is TKJVHighlighter then
    begin
      TKJVHighlighter(Components[I]).Enabled := Settings.HighlightNames;
      TKJVHighlighter(Components[I]).SetRules(Rules);
    end;
  for I := 0 to ComponentCount - 1 do
    if Components[I] is TSynEdit then
      TSynEdit(Components[I]).Invalidate;
end;

procedure TForm1.SetMessage(const S: string);
begin
  StatusBar1.Panels[0].Text := S;
end;

{ ---- loading ------------------------------------------------------------- }

procedure TForm1.LoadBible;
var
  Start: QWord;
begin
  FLoaded := False;
  FreeAndNil(FResult);
  FreeAndNil(FVerseStats);
  FLastSimilar := nil;
  FLastPhrases := nil;
  FLastXRefs := nil;
  FLastNumberRows := nil;
  FreeAndNil(XRefs);
  FreeAndNil(Compare);
  FreeAndNil(Engine);
  FreeAndNil(Bible);
  Screen.Cursor := crHourGlass;
  try
    Start := GetTickCount64;
    SetMessage('Loading the King James Bible...');
    Application.ProcessMessages;
    Bible := TBible.Create;
    try
      Bible.LoadFromFile(Settings.BibleFileName);
    except
      on E: Exception do
      begin
        MessageDlg('KJV Truth', 'Could not load ' + Settings.BibleFileName + LineEnding +
          LineEnding + E.Message, mtError, [mbOK], 0);
        SetMessage('KJV.txt could not be loaded');
        Exit;
      end;
    end;
    Engine := TSearchEngine.Create(Bible);
    Engine.SetStopWords(Settings.StopWords);
    Compare := TCompareEngine.Create(Bible, Engine);
    XRefs := TCrossReferences.Create(Bible);
    XRefs.LoadFromFile(Settings.CrossRefFileName);
    BuildTree;
    FLoaded := True;
    SetMessage(Format('Loaded %s verses, %s words (%d ms)%s',
      [GroupDigits(Bible.VerseCount), GroupDigits(Bible.TotalTokens), GetTickCount64 - Start,
       IfThen(XRefs.Loaded, Format(', %s cross references', [GroupDigits(XRefs.Count)]),
         ', cross_references.txt missing')]));
  finally
    Screen.Cursor := crDefault;
  end;
  if not FLoaded then Exit;
  UpdateVerseOfDay;
  FLoadingUi := True;
  try
    if edtSearch.Text = '' then edtSearch.Text := Settings.LastQuery;
  finally
    FLoadingUi := False;
  end;
  SelectVerse(Max(0, Bible.FindVerse(Settings.LastBook, Settings.LastChapter, Settings.LastVerse)), False);
  if Trim(edtSearch.Text) <> '' then DoSearch;
end;

procedure TForm1.BuildTree;
var
  Root, BookNode, ChapNode, Node: TTreeNode;
  B, C, V, CI: Integer;
  T: string;
begin
  FSelecting := True;
  FFirstMatchNode := nil;
  FLastHintNode := nil;
  TreeView1.Items.BeginUpdate;
  try
    TreeView1.Items.Clear;
    SetLength(VerseNodes, Bible.VerseCount);
    Root := TreeView1.Items.Add(nil, 'King James Bible (' + GroupDigits(Bible.VerseCount) + ' verses)');
    Root.ImageIndex := IMG_TREE_BIBLE;
    Root.SelectedIndex := IMG_TREE_BIBLE;
    for B := 0 to High(Bible.Books) do
    begin
      BookNode := TreeView1.Items.AddChild(Root, Bible.Books[B].Name);
      BookNode.Data := Pointer(PtrUInt(Bible.Books[B].FirstVerse + 1));
      BookNode.ImageIndex := IMG_TREE_BOOK;
      BookNode.SelectedIndex := IMG_TREE_SELECTED;
      for C := 1 to Bible.Books[B].ChapterCount do
      begin
        CI := Bible.Books[B].FirstChapterIndex + C - 1;
        ChapNode := TreeView1.Items.AddChild(BookNode, 'Chapter ' + IntToStr(C));
        ChapNode.Data := Pointer(PtrUInt(Bible.Chapters[CI].FirstVerse + 1));
        ChapNode.ImageIndex := IMG_TREE_CHAPTER;
        ChapNode.SelectedIndex := IMG_TREE_SELECTED;
        for V := Bible.Chapters[CI].FirstVerse to Bible.Chapters[CI].LastVerse do
        begin
          T := Bible.Verses[V].Text;
          if Length(T) > 90 then T := Copy(T, 1, 90) + '...';
          Node := TreeView1.Items.AddChild(ChapNode, IntToStr(Bible.Verses[V].Verse) + '  ' + T);
          Node.Data := Pointer(PtrUInt(V + 1));
          Node.ImageIndex := IMG_TREE_VERSE;
          Node.SelectedIndex := IMG_TREE_SELECTED;
          VerseNodes[V] := Node;
        end;
      end;
    end;
    Root.Expand(False);
  finally
    TreeView1.Items.EndUpdate;
    FSelecting := False;
  end;
end;

{ ---- reading ------------------------------------------------------------- }

procedure TForm1.SelectVerse(V: Integer; FromTree: Boolean);
var
  CI, Line: Integer;
begin
  if (Bible = nil) or (V < 0) or (V >= Bible.VerseCount) then Exit;
  CI := Bible.Verses[V].ChapterIndex;
  FSelecting := True;
  try
    if CI <> FShownChapter then
    begin
      FillReader(Bible, CI, seReader.Lines);
      FShownChapter := CI;
    end;
    CurVerse := V;
    Line := V - Bible.Chapters[CI].FirstVerse + 2;
    seReader.CaretXY := Point(1, Line);
    seReader.TopLine := Max(1, Line - 3);
    if (not FromTree) and (V < Length(VerseNodes)) and (VerseNodes[V] <> nil) then
    begin
      VerseNodes[V].Selected := True;
      VerseNodes[V].MakeVisible;
    end;
  finally
    FSelecting := False;
  end;
  Settings.LastBook := Bible.Verses[V].Book;
  Settings.LastChapter := Bible.Verses[V].Chapter;
  Settings.LastVerse := Bible.Verses[V].Verse;
  Settings.MarkChapterRead(Bible.ChapterRef(CI));
  Caption := Application.Title + ' - ' + Bible.VerseRef(V);
  btnBookPicker.Caption := Bible.ChapterRef(CI) + '  (Pick Book / Chapter)';
  lblVerseWords.Caption := '  Words in ' + Bible.VerseRef(V);
  RefreshVerseWords;
  RefreshCompare;
  RefreshNumbers;
  if Trim(edtSearch.Text) = '' then
    RefreshVerseCounts;
end;

procedure TForm1.GoToReference(const Ref: string);
var
  B, C, V, Idx: Integer;
begin
  if Bible = nil then Exit;
  if Bible.ParseReference(Ref, B, C, V) then
  begin
    Idx := Bible.FindVerse(B, C, V);
    if Idx >= 0 then
    begin
      SelectVerse(Idx, False);
      Exit;
    end;
  end;
  SetMessage('"' + Ref + '" is not a verse in the King James Bible');
end;

procedure TForm1.TreeView1CustomDrawItem(Sender: TCustomTreeView; Node: TTreeNode;
  State: TCustomDrawState; var DefaultDraw: Boolean);
var
  P: TThemePalette;
  IsFirstHit: Boolean;
begin
  DefaultDraw := True;
  IsFirstHit := (Node <> nil) and (Node = FFirstMatchNode) and Settings.HighlightFirstInTree;
  if Settings.DarkMode then
  begin
    P := AppTheme.GetPalette(True);
    if cdsSelected in State then
    begin
      Sender.Canvas.Brush.Color := P.SelectionBg;
      Sender.Canvas.Font.Color := P.SelectionText;
    end
    else if IsFirstHit then
    begin
      Sender.Canvas.Brush.Color := TColor($1E3A4A);
      Sender.Canvas.Font.Color := TColor($4FD5FF);
      Sender.Canvas.Font.Style := [fsBold];
    end
    else
    begin
      Sender.Canvas.Brush.Color := P.EditorBg;
      Sender.Canvas.Font.Color := P.TextPrimary;
    end;
  end
  else if IsFirstHit and not (cdsSelected in State) then
  begin
    Sender.Canvas.Brush.Color := TColor($C2F4FF); // soft gold highlight (BGR)
    Sender.Canvas.Font.Color := TColor($803000);
    Sender.Canvas.Font.Style := [fsBold];
  end;
end;

function TForm1.NodeHintText(Node: TTreeNode): string;
var
  V, B, CI, Hits: Integer;
begin
  Result := '';
  if (Bible = nil) or (Node = nil) then Exit;
  if Node.Level = 0 then
  begin
    Result := Format('King James Bible - %d books, %s chapters, %s verses, %s words',
      [Length(Bible.Books), GroupDigits(Length(Bible.Chapters)),
       GroupDigits(Bible.VerseCount), GroupDigits(Bible.TotalTokens)]);
    if (FResult <> nil) and (FResult.Message = '') then
      Result := Result + LineEnding + Format('Active search "%s": %s matching verses (%s hits)',
        [FResult.Query, GroupDigits(FResult.MatchCount), GroupDigits(FResult.TotalOccurrences)]);
    Exit;
  end;
  if Node.Data = nil then Exit;
  V := Integer(PtrUInt(Node.Data)) - 1;
  if (V < 0) or (V >= Bible.VerseCount) then Exit;
  B := Bible.Verses[V].Book;
  CI := Bible.Verses[V].ChapterIndex;
  case Node.Level of
    1:
      begin
        Result := Format('%s (%s) - %d chapters, %s verses, %s words',
          [Bible.Books[B].Name,
           IfThen(Bible.IsNewTestament(B), 'New Testament', 'Old Testament'),
           Bible.Books[B].ChapterCount,
           GroupDigits(Bible.Books[B].LastVerse - Bible.Books[B].FirstVerse + 1),
           GroupDigits(Bible.Books[B].TokenCount)]);
        if (FResult <> nil) and (FResult.Message = '') and (B <= High(FResult.BookOcc)) then
          Result := Result + LineEnding + Format('Search "%s": %s hits in %s verses',
            [FResult.Query, GroupDigits(FResult.BookOcc[B]), GroupDigits(FResult.BookVerses[B])]);
      end;
    2:
      begin
        Result := Format('%s - %d verses, %s words',
          [Bible.ChapterRef(CI),
           Bible.Chapters[CI].LastVerse - Bible.Chapters[CI].FirstVerse + 1,
           GroupDigits(Bible.Chapters[CI].TokenCount)]);
        if (FResult <> nil) and (FResult.Message = '') and (CI <= High(FResult.ChapterOcc)) then
          Result := Result + LineEnding + Format('Search "%s": %s hits in %s verses',
            [FResult.Query, GroupDigits(FResult.ChapterOcc[CI]), GroupDigits(FResult.ChapterVerses[CI])]);
      end;
    3:
      begin
        Result := Format('%s (%d words)%s%s',
          [Bible.VerseRef(V), Length(Bible.Verses[V].Tokens), LineEnding, Bible.Verses[V].Text]);
        if Node = FFirstMatchNode then
        begin
          Hits := 0;
          if (FResult <> nil) and (FResult.MatchCount > 0) then Hits := FResult.VerseOcc[0];
          Result := Result + LineEnding + Format('[First occurrence of "%s" - %d hit(s)]',
            [FResult.Query, Hits]);
        end;
      end;
  end;
end;

procedure TForm1.TreeView1MouseMove(Sender: TObject; Shift: TShiftState; X, Y: Integer);
var
  N: TTreeNode;
begin
  if Bible = nil then Exit;
  N := TreeView1.GetNodeAt(X, Y);
  if N = FLastHintNode then Exit;
  FLastHintNode := N;
  if N <> nil then
    TreeView1.Hint := NodeHintText(N)
  else
    TreeView1.Hint := '';
  Application.CancelHint;
  if Shift <> [] then Exit;
end;

procedure TForm1.HighlightFirstOccurrenceInTree;
var
  V: Integer;
  Node: TTreeNode;
  PrevFocus: TWinControl;
begin
  // Restore previous first-match icon
  if FFirstMatchNode <> nil then
  begin
    FFirstMatchNode.ImageIndex := IMG_TREE_VERSE;
    FFirstMatchNode.SelectedIndex := IMG_TREE_SELECTED;
    FFirstMatchNode := nil;
  end;
  FLastHintNode := nil;

  if (not FLoaded) or (not Settings.HighlightFirstInTree) or
     (FResult = nil) or (FResult.Message <> '') or (FResult.MatchCount = 0) then
  begin
    TreeView1.Invalidate;
    Exit;
  end;

  // O(1) direct node lookup using the pre-indexed VerseNodes array
  V := FResult.Verses[0];
  if (V < 0) or (V >= Length(VerseNodes)) then Exit;
  Node := VerseNodes[V];
  if Node = nil then Exit;

  FFirstMatchNode := Node;
  Node.ImageIndex := IMG_TREE_HIT;
  Node.SelectedIndex := IMG_TREE_HIT;
  TreeView1.Hint := NodeHintText(Node);

  if Settings.AutoExpandTree then
  begin
    PrevFocus := ActiveControl;
    FSelecting := True;
    try
      Node.MakeVisible;
    finally
      FSelecting := False;
    end;
    if (PrevFocus <> nil) and PrevFocus.CanFocus and (ActiveControl <> PrevFocus) then
      PrevFocus.SetFocus;
  end;
  TreeView1.Invalidate;
end;

procedure TForm1.lvCustomDrawItem(Sender: TCustomListView; Item: TListItem;
  State: TCustomDrawState; var DefaultDraw: Boolean);
var
  P: TThemePalette;
begin
  DefaultDraw := True;
  if not Settings.DarkMode then Exit;
  P := AppTheme.GetPalette(True);
  if cdsSelected in State then
  begin
    Sender.Canvas.Brush.Color := P.SelectionBg;
    Sender.Canvas.Font.Color := P.SelectionText;
  end
  else
  begin
    if (Item <> nil) and Odd(Item.Index) then
      Sender.Canvas.Brush.Color := TColor($252528)
    else
      Sender.Canvas.Brush.Color := P.EditorBg;
    if (Sender = lvNumbers) and (Item <> nil) and (Item.SubItems.Count >= 8) and
       (Pos('21 x', Item.SubItems[7]) > 0) then
      Sender.Canvas.Font.Color := TColor($4FD5FF) // warm gold highlight for ÷21 exact
    else
      Sender.Canvas.Font.Color := P.TextPrimary;
  end;
end;

procedure TForm1.lvCustomDrawSubItem(Sender: TCustomListView; Item: TListItem;
  SubItem: Integer; State: TCustomDrawState; var DefaultDraw: Boolean);
begin
  lvCustomDrawItem(Sender, Item, State, DefaultDraw);
  if SubItem < 0 then Exit;
end;

procedure TForm1.TreeView1SelectionChanged(Sender: TObject);
var
  N: TTreeNode;
begin
  if FSelecting or (Bible = nil) then Exit;
  N := TreeView1.Selected;
  if N <> nil then TreeView1.Hint := NodeHintText(N);
  if (N = nil) or (N.Data = nil) then Exit;
  SelectVerse(Integer(PtrUInt(N.Data)) - 1, True);
end;

procedure TForm1.RefreshVerseWords;
begin
  FillVerseWords(Bible, Engine, CurVerse, lvVerseWords);
end;

procedure TForm1.RefreshNumbers;
begin
  FLastNumberRows := BuildNumberStats(Bible, Engine, CurVerse, FResult);
  FillNumberStatsList(FLastNumberRows, lvNumbers);
  if CurVerse >= 0 then
    tsNumbers.Caption := Format('Numbers (3 & 7) - %s', [Bible.VerseRef(CurVerse)])
  else
    tsNumbers.Caption := 'Numbers (3 & 7)';
end;

procedure TForm1.RefreshVerseCounts;
var
  Words: TStringList;
  Opt: TSearchOptions;
  Q: string;
  I: Integer;
begin
  FreeAndNil(FVerseStats);
  if (not FLoaded) or (CurVerse < 0) or (Engine = nil) then
  begin
    memSummary.Lines.Clear;
    lvBooks.Items.Clear;
    lvChapters.Items.Clear;
    Exit;
  end;
  Words := VerseWordList(CurVerse, Settings.CmpIncludeStopWords);
  try
    if (Words.Count = 0) and (not Settings.CmpIncludeStopWords) then
    begin
      Words.Free;
      Words := VerseWordList(CurVerse, True);
    end;
    Q := '';
    for I := 0 to Words.Count - 1 do
    begin
      if I > 0 then Q := Q + ' ';
      Q := Q + Words[I];
    end;
  finally
    Words.Free;
  end;
  Opt.Mode := smAnyWord;
  Opt.Scope := ssWholeBible;
  Opt.ScopeBook := Bible.Verses[CurVerse].Book;
  Opt.ScopeChapterIndex := Bible.Verses[CurVerse].ChapterIndex;
  Opt.IncludeStopWords := True;
  Opt.CaseSensitive := False;
  Opt.WholeWords := True;
  Opt.IncludePossessives := Settings.IncludePossessives;
  Opt.IncludeSupplied := Settings.CmpIncludeSupplied;
  FVerseStats := Engine.Execute(Q, Opt);
  Engine.WriteSummary(FVerseStats, memSummary.Lines);
  memSummary.Lines.Insert(0, 'SELECTED VERSE WORD COUNTS (' + Bible.VerseRef(CurVerse) +
    ' - type in Search above to count custom search terms)');
  memSummary.Lines.Insert(1, '');
  FillBookList(Bible, FVerseStats, lvBooks);
  FillChapterList(Bible, FVerseStats, lvChapters);
end;

function TForm1.VerseWordList(V: Integer; AllWords: Boolean): TStringList;
var
  I, W: Integer;
begin
  Result := TStringList.Create;
  Result.Sorted := True;
  Result.Duplicates := dupIgnore;
  if (V < 0) or (Bible = nil) then Exit;
  for I := 0 to High(Bible.Verses[V].Tokens) do
  begin
    W := Bible.Verses[V].Tokens[I].WordId;
    if AllWords or not Engine.IsStopWord(W) then Result.Add(Bible.Words[W]);
  end;
end;

procedure TForm1.RefreshCompare;
var
  Opt: TCompareOptions;
  Sim: TSimilarArray;
  Ph: TPhraseArray;
  X: TXRefArray;
  Words: TStringList;
  Start: QWord;
begin
  if (not Assigned(Compare)) or (CurVerse < 0) then Exit;
  Start := GetTickCount64;
  Opt := Settings.CompareOptions;
  Sim := Compare.FindSimilar(CurVerse, Opt);
  Ph := Compare.FindSharedPhrases(CurVerse, Opt);
  X := XRefs.Lookup(CurVerse, Settings.CmpMinVotes, Settings.CmpOtherTestament);
  if Length(X) > Settings.CmpMaxResults then SetLength(X, Settings.CmpMaxResults);
  FLastSimilar := Sim;
  FLastPhrases := Ph;
  FLastXRefs := X;
  FillSimilar(Bible, Sim, seSimilar.Lines);
  FillPhrases(Bible, Ph, sePhrases.Lines);
  FillCrossRefs(Bible, XRefs, X, seXRefs.Lines);
  seSimilar.TopLine := 1;
  sePhrases.TopLine := 1;
  seXRefs.TopLine := 1;
  tsSimilar.Caption := Format('Similar verses (%d)', [Length(Sim)]);
  tsPhrases.Caption := Format('Shared phrases (%d)', [Length(Ph)]);
  tsXRefs.Caption := Format('Cross references (%d)', [Length(X)]);
  Words := VerseWordList(CurVerse, Settings.CmpIncludeStopWords);
  try
    hlSimilar.SetSearch(Words, True, False);
    hlPhrases.SetSearch(Words, True, False);
    hlXRefs.SetSearch(Words, True, False);
  finally
    Words.Free;
  end;
  SetMessage(Format('%s: %d similar, %d shared phrases, %d cross references (%d ms)',
    [Bible.VerseRef(CurVerse), Length(Sim), Length(Ph), Length(X), GetTickCount64 - Start]));
end;

{ ---- searching ----------------------------------------------------------- }

procedure TForm1.UpdateSearchHighlight;
var
  L: TStringList;
  T, P: Integer;
  TermStr: string;
begin
  L := TStringList.Create;
  try
    if FResult <> nil then
      for T := 0 to High(FResult.Terms) do
      begin
        TermStr := '';
        for P := 0 to High(FResult.Terms[T].Patterns) do
        begin
          if FResult.Terms[T].Patterns[P].Text = '' then Continue;
          if TermStr <> '' then TermStr := TermStr + ' ';
          TermStr := TermStr + FResult.Terms[T].Patterns[P].Text;
        end;
        if TermStr <> '' then L.Add(TermStr);
      end;
    hlSearch.SetSearch(L, Settings.WholeWords, Settings.CaseSensitive);
    hlReader.SetSearch(L, Settings.WholeWords, Settings.CaseSensitive);
  finally
    L.Free;
  end;
end;

procedure TForm1.DoSearch;
var
  Q: string;
  Bk, Ch: Integer;
begin
  if (not FLoaded) or FBusy then Exit;
  FBusy := True;
  try
    Q := Trim(edtSearch.Text);
    FreeAndNil(FResult);
    if Q = '' then
    begin
      seSearch.Lines.Clear;
      lblSearchInfo.Caption := '';
      tsSearch.Caption := 'Search results';
      StatusBar1.Panels[4].Text := '';
      UpdateSearchHighlight;
      HighlightFirstOccurrenceInTree;
      RefreshVerseCounts;
      RefreshNumbers;
      Exit;
    end;
    if CurVerse >= 0 then
    begin
      Bk := Bible.Verses[CurVerse].Book;
      Ch := Bible.Verses[CurVerse].ChapterIndex;
    end
    else
    begin
      Bk := 0;
      Ch := 0;
    end;
    Screen.Cursor := crHourGlass;
    try
      FResult := Engine.Execute(Q, Settings.SearchOptions(Bk, Ch));
      Engine.WriteSummary(FResult, memSummary.Lines);
      FillSearchResults(Engine, FResult, Settings.MaxDisplay, seSearch.Lines);
      FillBookList(Bible, FResult, lvBooks);
      FillChapterList(Bible, FResult, lvChapters);
      seSearch.TopLine := 1;
    finally
      Screen.Cursor := crDefault;
    end;
    UpdateSearchHighlight;
    HighlightFirstOccurrenceInTree;
    RefreshNumbers;
    if FResult.Message <> '' then
    begin
      lblSearchInfo.Caption := FResult.Message;
      tsSearch.Caption := 'Search results';
      StatusBar1.Panels[4].Text := '';
    end
    else
    begin
      lblSearchInfo.Caption := Format('%s verses, %s occurrences | %s | %s%s',
        [GroupDigits(FResult.MatchCount), GroupDigits(FResult.TotalOccurrences),
         SearchModeName(FResult.Options.Mode), SearchScopeName(FResult.Options.Scope),
         IfThen(FResult.IgnoredStopWords <> '', ' | ignored stop words: ' + FResult.IgnoredStopWords, '')]);
      tsSearch.Caption := Format('Search results (%s)', [GroupDigits(FResult.MatchCount)]);
      StatusBar1.Panels[4].Text := Format('%s verses / %s hits (%d ms)',
        [GroupDigits(FResult.MatchCount), GroupDigits(FResult.TotalOccurrences), FResult.ElapsedMs]);
    end;
    pgResults.ActivePage := tsSearch;
  finally
    FBusy := False;
  end;
end;

procedure TForm1.edtSearchChange(Sender: TObject);
var
  Q: string;
begin
  if FLoadingUi or (not FLoaded) then Exit;
  SearchTimer.Enabled := False;
  Q := Trim(edtSearch.Text);
  if Q = '' then
    DoSearch
  else if Settings.SearchAsYouType and (Length(Q) >= Settings.MinSearchChars) then
  begin
    SearchTimer.Interval := Max(1, Settings.DebounceMs);
    SearchTimer.Enabled := True;
  end;
end;

procedure TForm1.edtSearchKeyDown(Sender: TObject; var Key: Word; Shift: TShiftState);
begin
  if Key = VK_RETURN then
  begin
    Key := 0;
    acSearch.Execute;
  end;
end;

procedure TForm1.SearchTimerTimer(Sender: TObject);
begin
  SearchTimer.Enabled := False;
  DoSearch;
end;

{ ---- actions ------------------------------------------------------------- }

procedure TForm1.acSearchExecute(Sender: TObject);
begin
  SearchTimer.Enabled := False;
  DoSearch;
end;

procedure TForm1.acClearSearchExecute(Sender: TObject);
begin
  SearchTimer.Enabled := False;
  edtSearch.Clear;
  DoSearch;
  edtSearch.SetFocus;
end;

procedure TForm1.acFocusSearchExecute(Sender: TObject);
begin
  edtSearch.SetFocus;
  edtSearch.SelectAll;
end;

procedure TForm1.OptionActionExecute(Sender: TObject);
var
  A: TAction;
begin
  A := Sender as TAction;
  if A = acSearchAsYouType then Settings.SearchAsYouType := not Settings.SearchAsYouType
  else if A = acModeAll then Settings.Mode := smAllWords
  else if A = acModeAny then Settings.Mode := smAnyWord
  else if A = acModePhrase then Settings.Mode := smPhrase
  else if A = acExactMatch then
  begin
    if Settings.Mode = smPhrase then Settings.Mode := smAllWords
    else Settings.Mode := smPhrase;
    Settings.Save;
  end
  else if A = acScopeBible then Settings.Scope := ssWholeBible
  else if A = acScopeOT then Settings.Scope := ssOldTestament
  else if A = acScopeNT then Settings.Scope := ssNewTestament
  else if A = acScopeBook then Settings.Scope := ssCurrentBook
  else if A = acScopeChapter then Settings.Scope := ssCurrentChapter
  else if A = acCaseSensitive then Settings.CaseSensitive := not Settings.CaseSensitive
  else if A = acWholeWords then Settings.WholeWords := not Settings.WholeWords
  else if A = acIncludeStopWords then Settings.IncludeStopWords := not Settings.IncludeStopWords
  else if A = acIncludePossessives then Settings.IncludePossessives := not Settings.IncludePossessives
  else if A = acIncludeSupplied then Settings.IncludeSupplied := not Settings.IncludeSupplied
  else if A = acCmpStopWords then Settings.CmpIncludeStopWords := not Settings.CmpIncludeStopWords
  else if A = acCmpSupplied then Settings.CmpIncludeSupplied := not Settings.CmpIncludeSupplied
  else if A = acCmpOtherTestament then Settings.CmpOtherTestament := not Settings.CmpOtherTestament
  else if A = acHighlightNames then Settings.HighlightNames := not Settings.HighlightNames
  else if A = acDarkMode then Settings.DarkMode := not Settings.DarkMode
  else if A = acHighlightFirstInTree then Settings.HighlightFirstInTree := not Settings.HighlightFirstInTree
  else if A = acAutoExpandTree then Settings.AutoExpandTree := not Settings.AutoExpandTree
  else if A = acShowVotd then Settings.ShowVerseOfDay := not Settings.ShowVerseOfDay;
  case A.Tag of
    1: if Trim(edtSearch.Text) <> '' then DoSearch;
    2:
      begin
        RefreshCompare;
        if Trim(edtSearch.Text) = '' then RefreshVerseCounts;
      end;
    3: ApplyHighlighters;
    4:
      begin
        ApplyTheme;
        StoreWindowSettings;
        Settings.Save;
      end;
    5:
      begin
        HighlightFirstOccurrenceInTree;
        Settings.Save;
      end;
    6:
      begin
        UpdateVerseOfDay;
        Settings.Save;
      end;
  end;
end;

procedure TForm1.ActionList1Update(AAction: TBasicAction; var Handled: Boolean);
var
  A: TAction;
  Ready: Boolean;
begin
  if not (AAction is TAction) then Exit;
  A := TAction(AAction);
  Ready := FLoaded;
  if A = acSearchAsYouType then A.Checked := Settings.SearchAsYouType
  else if A = acModeAll then A.Checked := Settings.Mode = smAllWords
  else if A = acModeAny then A.Checked := Settings.Mode = smAnyWord
  else if A = acModePhrase then A.Checked := Settings.Mode = smPhrase
  else if A = acExactMatch then A.Checked := Settings.Mode = smPhrase
  else if A = acScopeBible then A.Checked := Settings.Scope = ssWholeBible
  else if A = acScopeOT then A.Checked := Settings.Scope = ssOldTestament
  else if A = acScopeNT then A.Checked := Settings.Scope = ssNewTestament
  else if A = acScopeBook then A.Checked := Settings.Scope = ssCurrentBook
  else if A = acScopeChapter then A.Checked := Settings.Scope = ssCurrentChapter
  else if A = acCaseSensitive then A.Checked := Settings.CaseSensitive
  else if A = acWholeWords then A.Checked := Settings.WholeWords
  else if A = acIncludeStopWords then A.Checked := Settings.IncludeStopWords
  else if A = acIncludePossessives then A.Checked := Settings.IncludePossessives
  else if A = acIncludeSupplied then A.Checked := Settings.IncludeSupplied
  else if A = acCmpStopWords then A.Checked := Settings.CmpIncludeStopWords
  else if A = acCmpSupplied then A.Checked := Settings.CmpIncludeSupplied
  else if A = acCmpOtherTestament then A.Checked := Settings.CmpOtherTestament
  else if A = acHighlightNames then A.Checked := Settings.HighlightNames
  else if A = acDarkMode then A.Checked := Settings.DarkMode
  else if A = acHighlightFirstInTree then A.Checked := Settings.HighlightFirstInTree
  else if A = acAutoExpandTree then A.Checked := Settings.AutoExpandTree
  else if A = acShowVotd then A.Checked := Settings.ShowVerseOfDay
  else if (A = acGoToVotd) or (A = acDismissVotd) then A.Enabled := Ready
  else if A = acPrevVerse then A.Enabled := Ready and (CurVerse > 0)
  else if A = acNextVerse then A.Enabled := Ready and (CurVerse >= 0) and (CurVerse < Bible.VerseCount - 1)
  else if A = acPrevChapter then A.Enabled := Ready and (CurVerse >= 0) and (Bible.Verses[CurVerse].ChapterIndex > 0)
  else if A = acNextChapter then A.Enabled := Ready and (CurVerse >= 0) and
    (Bible.Verses[CurVerse].ChapterIndex < High(Bible.Chapters))
  else if (A = acSearch) or (A = acGoTo) or (A = acBookPicker) or (A = acCopyVerse) or (A = acRefreshCompare) or
          (A = acOpenReference) or (A = acSavedVerses) then A.Enabled := Ready
  else if A = acToggleSaveVerse then
  begin
    A.Enabled := Ready and (CurVerse >= 0);
    if Ready and (CurVerse >= 0) then
      A.Checked := Settings.IsVerseSaved(Bible.VerseRef(CurVerse))
    else
      A.Checked := False;
  end
  else if A = acExportPdf then A.Enabled := Ready and (CurVerse >= 0)
  else if A = acExport then A.Enabled := Ready and (FResult <> nil) and (FResult.Message = '')
  else if A = acClearSearch then A.Enabled := Ready and (edtSearch.Text <> '');
end;

procedure TForm1.acRefreshCompareExecute(Sender: TObject);
begin
  RefreshCompare;
end;

procedure TForm1.acPrevVerseExecute(Sender: TObject);
begin
  SelectVerse(CurVerse - 1, False);
end;

procedure TForm1.acNextVerseExecute(Sender: TObject);
begin
  SelectVerse(CurVerse + 1, False);
end;

procedure TForm1.acPrevChapterExecute(Sender: TObject);
var
  CI: Integer;
begin
  CI := Bible.Verses[CurVerse].ChapterIndex - 1;
  if CI >= 0 then SelectVerse(Bible.Chapters[CI].FirstVerse, False);
end;

procedure TForm1.acNextChapterExecute(Sender: TObject);
var
  CI: Integer;
begin
  CI := Bible.Verses[CurVerse].ChapterIndex + 1;
  if CI <= High(Bible.Chapters) then SelectVerse(Bible.Chapters[CI].FirstVerse, False);
end;

procedure TForm1.acGoToExecute(Sender: TObject);
var
  S: string;
begin
  S := Bible.VerseRef(CurVerse);
  if InputQuery('Go to verse', 'Reference (for example John 3:16, 1 Cor 13, Ps 23:1):', S) then
    GoToReference(S);
end;

procedure TForm1.acBookPickerExecute(Sender: TObject);
var
  BookNames, ChapNames: array of string;
  I, B, C, CI, CurB: Integer;
begin
  if (Bible = nil) or (Length(Bible.Books) = 0) then Exit;
  SetLength(BookNames, Length(Bible.Books));
  for I := 0 to High(Bible.Books) do
    BookNames[I] := Format('%s (%d ch)', [Bible.Books[I].Name, Bible.Books[I].ChapterCount]);
  CurB := 0;
  if CurVerse >= 0 then CurB := Bible.Verses[CurVerse].Book;
  B := InputCombo('Quick Book & Chapter Picker (Step 1 of 2)',
    'Select a book of the King James Bible:', BookNames);
  if (B < 0) or (B > High(Bible.Books)) then Exit;
  SetLength(ChapNames, Bible.Books[B].ChapterCount);
  for I := 0 to High(ChapNames) do
    ChapNames[I] := Format('%s %d', [Bible.Books[B].Name, I + 1]);
  C := InputCombo('Quick Book & Chapter Picker (Step 2 of 2)',
    'Select a chapter in ' + Bible.Books[B].Name + ':', ChapNames);
  if (C < 0) or (C >= Bible.Books[B].ChapterCount) then Exit;
  CI := Bible.Books[B].FirstChapterIndex + C;
  if (CI >= 0) and (CI <= High(Bible.Chapters)) then
    SelectVerse(Bible.Chapters[CI].FirstVerse, False);
end;

procedure TForm1.acReaderPickExecute(Sender: TObject);
var
  CI, V: Integer;
begin
  if (Bible = nil) or (CurVerse < 0) or FSelecting then Exit;
  CI := Bible.Verses[CurVerse].ChapterIndex;
  V := Bible.Chapters[CI].FirstVerse + seReader.CaretY - 2;
  if (V >= Bible.Chapters[CI].FirstVerse) and (V <= Bible.Chapters[CI].LastVerse) and
     (V <> CurVerse) then
    SelectVerse(V, False);
end;

procedure TForm1.seReaderClick(Sender: TObject);
begin
  acReaderPick.Execute;
end;

procedure TForm1.seReaderKeyUp(Sender: TObject; var Key: Word; Shift: TShiftState);
begin
  if Key in [VK_UP, VK_DOWN, VK_PRIOR, VK_NEXT, VK_HOME, VK_END] then
    acReaderPick.Execute;
end;

procedure TForm1.acOpenReferenceExecute(Sender: TObject);
var
  Ed: TSynEdit;
  Ref: string;
begin
  if Screen.ActiveControl is TSynEdit then
    Ed := TSynEdit(Screen.ActiveControl)
  else
    Ed := seSimilar;
  Ref := HeaderReference(Ed.Lines, Ed.CaretY - 1);
  if Ref <> '' then GoToReference(Ref);
end;

procedure TForm1.seResultDblClick(Sender: TObject);
begin
  acOpenReference.Execute;
end;

procedure TForm1.lvChaptersDblClick(Sender: TObject);
var
  CI: Integer;
begin
  if (lvChapters.Selected = nil) or (Bible = nil) then Exit;
  CI := Integer(PtrUInt(lvChapters.Selected.Data)) - 1;
  if (CI >= 0) and (CI <= High(Bible.Chapters)) then
    SelectVerse(Bible.Chapters[CI].FirstVerse, False);
end;

procedure TForm1.lvVerseWordsDblClick(Sender: TObject);
begin
  if lvVerseWords.Selected = nil then Exit;
  edtSearch.Text := lvVerseWords.Selected.Caption;
  acSearch.Execute;
end;

procedure TForm1.lvColumnClick(Sender: TObject; Column: TListColumn);
var
  LV: TListView;
begin
  LV := Sender as TListView;
  if FSortColumn = Column.Index then
    FSortDesc := not FSortDesc
  else
  begin
    FSortColumn := Column.Index;
    FSortDesc := Column.Index > 0;
  end;
  LV.CustomSort(@CompareListItems, Column.Index * 2 + Ord(FSortDesc));
end;

procedure TForm1.acCopyVerseExecute(Sender: TObject);
begin
  if CurVerse >= 0 then
    Clipboard.AsText := Bible.VerseRef(CurVerse) + ' ' + Bible.Verses[CurVerse].Text;
end;

procedure TForm1.acToggleSaveVerseExecute(Sender: TObject);
var
  Ref: string;
  Saved: Boolean;
begin
  if (Bible = nil) or (CurVerse < 0) then Exit;
  Ref := Bible.VerseRef(CurVerse);
  Saved := Settings.ToggleSavedVerse(Ref);
  if Saved then
    SetMessage('Saved verse: ' + Ref)
  else
    SetMessage('Removed from saved verses: ' + Ref);
end;

procedure TForm1.acSavedVersesExecute(Sender: TObject);
var
  Arr: array of string;
  I, Sel: Integer;
  Prompt: string;
begin
  if Bible = nil then Exit;
  Prompt := Format('Reading journey: %d / %d chapters visited.' + LineEnding,
    [Settings.ChaptersRead.Count, Length(Bible.Chapters)]);
  if Settings.SavedVerses.Count = 0 then
  begin
    MessageDlg('Saved Verses & Reading Journey',
      Prompt + LineEnding + 'No saved verses yet. Press Ctrl+B (or Read > Save Verse) to bookmark any verse.',
      mtInformation, [mbOK], 0);
    Exit;
  end;
  SetLength(Arr, Settings.SavedVerses.Count);
  for I := 0 to Settings.SavedVerses.Count - 1 do
    Arr[I] := Settings.SavedVerses[I];
  Sel := InputCombo('Saved Verses (' + IntToStr(Settings.SavedVerses.Count) + ')',
    Prompt + 'Choose a saved verse to open:', Arr);
  if (Sel >= 0) and (Sel < Length(Arr)) then
    GoToReference(Arr[Sel]);
end;

procedure TForm1.acReloadExecute(Sender: TObject);
begin
  Settings.Load;
  Rules.LoadFromFile(Settings.HighlightsFileName);
  ApplyHighlighters;
  ApplyFont;
  ApplyTheme;
  FShownChapter := -1;
  LoadBible;
end;

procedure TForm1.WriteResultsToFile(const AFileName: string);
var
  L: TStringList;
  I: Integer;
begin
  L := TStringList.Create;
  try
    L.AddStrings(memSummary.Lines);
    L.Add('');
    L.Add('MATCHING VERSES');
    L.Add('===============');
    for I := 0 to FResult.MatchCount - 1 do
      L.Add(Format('%s (%d)'#9'%s', [Bible.VerseRef(FResult.Verses[I]), FResult.VerseOcc[I],
        Bible.Verses[FResult.Verses[I]].Text]));
    L.SaveToFile(AFileName);
  finally
    L.Free;
  end;
end;

procedure TForm1.acExportExecute(Sender: TObject);
begin
  if (FResult = nil) or (FResult.Message <> '') then Exit;
  SaveDialog1.FileName := 'KJV-search-' + StringReplace(Trim(edtSearch.Text), ' ', '_', [rfReplaceAll]) + '.txt';
  if SaveDialog1.Execute then
  begin
    WriteResultsToFile(SaveDialog1.FileName);
    SetMessage('Saved ' + SaveDialog1.FileName);
  end;
end;

procedure TForm1.acExportPdfExecute(Sender: TObject);
var
  Data: TResearchReportData;
  SafeRef: string;
begin
  if (not FLoaded) or (CurVerse < 0) then Exit;
  SafeRef := StringReplace(Bible.VerseRef(CurVerse), ':', '-', [rfReplaceAll]);
  SafeRef := StringReplace(SafeRef, ' ', '_', [rfReplaceAll]);
  SavePdfDialog.FileName := 'KJVTruth-' + SafeRef + '.pdf';
  if not SavePdfDialog.Execute then Exit;

  Data.Bible := Bible;
  Data.Engine := Engine;
  Data.XRefs := XRefs;
  Data.VerseIndex := CurVerse;
  Data.Similar := FLastSimilar;
  Data.Phrases := FLastPhrases;
  Data.CrossRefs := FLastXRefs;
  if (FResult <> nil) and (FResult.Message = '') then
  begin
    Data.StatsResult := FResult;
    Data.IsUserSearch := True;
  end
  else
  begin
    if FVerseStats = nil then RefreshVerseCounts;
    Data.StatsResult := FVerseStats;
    Data.IsUserSearch := False;
  end;
  Data.MaxSearchVerses := Settings.MaxDisplay;
  Data.NumberRows := FLastNumberRows;

  Screen.Cursor := crHourGlass;
  try
    try
      ExportResearchPdf(SavePdfDialog.FileName, Data);
    except
      on E: Exception do
      begin
        MessageDlg('Export PDF Report', 'Could not create PDF:' + LineEnding + E.Message,
          mtError, [mbOK], 0);
        Exit;
      end;
    end;
  finally
    Screen.Cursor := crDefault;
  end;
  SetMessage('Saved PDF report: ' + SavePdfDialog.FileName);
  if MessageDlg('PDF Report Saved',
    'Saved research report to:' + LineEnding + SavePdfDialog.FileName + LineEnding + LineEnding +
    'Open the PDF now?', mtConfirmation, [mbYes, mbNo], 0) = mrYes then
    OpenDocument(SavePdfDialog.FileName);
end;

procedure TForm1.acMinimizeToTrayExecute(Sender: TObject);
begin
  Hide;
  TrayIcon1.Visible := True;
  TrayIcon1.ShowBalloonHint;
end;

procedure TForm1.acRestoreExecute(Sender: TObject);
begin
  Show;
  WindowState := wsNormal;
  Application.BringToFront;
end;

procedure TForm1.acExitExecute(Sender: TObject);
begin
  Show;
  Close;
end;

procedure TForm1.acSettingsExecute(Sender: TObject);
var
  Dlg: TfrmSettings;
begin
  Dlg := TfrmSettings.Create(Self);
  try
    if Dlg.Execute(Settings, Rules) then
    begin
      Rules.SaveToFile(Settings.HighlightsFileName);
      Settings.Save;
      Engine.SetStopWords(Settings.StopWords);
      ApplyHighlighters;
      ApplyFont;
      RefreshVerseWords;
      RefreshCompare;
      if Trim(edtSearch.Text) <> '' then DoSearch
      else
      begin
        RefreshVerseCounts;
        RefreshNumbers;
      end;
      SetMessage('Settings saved');
    end;
  finally
    Dlg.Free;
  end;
end;

procedure TForm1.acAboutExecute(Sender: TObject);
begin
  MessageDlg('About KJV Truth',
    Application.Title + LineEnding + LineEnding +
    'Compare the verse you are reading with verses that are similar, share its words or' + LineEnding +
    'phrases, or are referenced by it, and get exact word counts for any search.' + LineEnding + LineEnding +
    'Bible text: King James Bible, Pure Cambridge Edition (www.BibleProtector.com).' + LineEnding +
    'Cross references: OpenBible.info (CC-BY).' + LineEnding + LineEnding +
    'Elmer Twilley Jr. - Twilight Surfers Development' + LineEnding +
    'https://github.com/TwilightSurfers/KJVTruth',
    mtInformation, [mbOK], 0);
end;

procedure TForm1.acOpenFolderExecute(Sender: TObject);
begin
  OpenDocument(Settings.Dir);
end;

procedure TForm1.StatusTimerTimer(Sender: TObject);
var
  SIns, SCaps, SNum: string;
begin
  SIns := IfThen((GetKeyState(VK_INSERT) and 1) <> 0, 'OVR', 'INS');
  SCaps := IfThen((GetKeyState(VK_CAPITAL) and 1) <> 0, 'CAPS', 'caps');
  SNum := IfThen((GetKeyState(VK_NUMLOCK) and 1) <> 0, 'NUM', 'num');
  if SIns <> FLastIns then
  begin
    FLastIns := SIns;
    StatusBar1.Panels[1].Text := SIns;
  end;
  if SCaps <> FLastCaps then
  begin
    FLastCaps := SCaps;
    StatusBar1.Panels[2].Text := SCaps;
  end;
  if SNum <> FLastNum then
  begin
    FLastNum := SNum;
    StatusBar1.Panels[3].Text := SNum;
  end;
end;

end.
