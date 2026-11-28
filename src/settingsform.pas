unit SettingsForm;

{ ---------------------------------------------------------------------------
  SettingsForm - Tools > Settings.
  Edits copies of the highlight rules, stop words and numeric options and only
  writes them back to the program when OK is pressed.
  --------------------------------------------------------------------------- }

{$mode objfpc}{$H+}

interface

uses
  Classes, SysUtils, Forms, Controls, Graphics, Dialogs, StdCtrls, ExtCtrls,
  ComCtrls, ActnList, Buttons, CheckLst, Spin, SynEdit, HighlightRules,
  KJVHighlighter, AppSettings, AppTheme;

type

  { TfrmSettings }

  TfrmSettings = class(TForm)
    acAddRule: TAction;
    acDeleteRule: TAction;
    acResetRules: TAction;
    acRestoreStops: TAction;
    acRuleDown: TAction;
    acRuleUp: TAction;
    acSortStops: TAction;
    ActionList1: TActionList;
    btnCancel: TButton;
    btnOK: TButton;
    btnReset: TButton;
    btnRestoreStops: TButton;
    btnSortStops: TButton;
    cbRuleColor: TColorButton;
    chkBold: TCheckBox;
    chkCase: TCheckBox;
    chkItalic: TCheckBox;
    chkTray: TCheckBox;
    clbRules: TCheckListBox;
    edtRuleName: TEdit;
    grpCompare: TGroupBox;
    grpSearch: TGroupBox;
    lblDebounce: TLabel;
    lblFiles: TLabel;
    lblFont: TLabel;
    lblGroups: TLabel;
    lblMaxDisplay: TLabel;
    lblMaxResults: TLabel;
    lblMinChars: TLabel;
    lblMinPhrase: TLabel;
    lblMinShared: TLabel;
    lblMinVotes: TLabel;
    lblName: TLabel;
    lblPreview: TLabel;
    lblStop: TLabel;
    lblStopCount: TLabel;
    lblWords: TLabel;
    memStops: TMemo;
    memWords: TMemo;
    pcSettings: TPageControl;
    pnlButtons: TPanel;
    pnlRuleEdit: TPanel;
    pnlRuleList: TPanel;
    pnlStopTop: TPanel;
    sbAdd: TSpeedButton;
    sbDelete: TSpeedButton;
    sbDown: TSpeedButton;
    sbUp: TSpeedButton;
    seDebounce: TSpinEdit;
    seFontSize: TSpinEdit;
    seMaxDisplay: TSpinEdit;
    seMaxResults: TSpinEdit;
    seMinChars: TSpinEdit;
    seMinPhrase: TSpinEdit;
    seMinShared: TSpinEdit;
    seMinVotes: TSpinEdit;
    sePreview: TSynEdit;
    tsHighlights: TTabSheet;
    tsOptions: TTabSheet;
    tsStopWords: TTabSheet;
    procedure acAddRuleExecute(Sender: TObject);
    procedure acDeleteRuleExecute(Sender: TObject);
    procedure acResetRulesExecute(Sender: TObject);
    procedure acRestoreStopsExecute(Sender: TObject);
    procedure acRuleDownExecute(Sender: TObject);
    procedure acRuleUpExecute(Sender: TObject);
    procedure acSortStopsExecute(Sender: TObject);
    procedure clbRulesClickCheck(Sender: TObject);
    procedure clbRulesSelectionChange(Sender: TObject; User: Boolean);
    procedure FormCreate(Sender: TObject);
    procedure memStopsChange(Sender: TObject);
    procedure RuleEditChange(Sender: TObject);
  private
    FRules: THighlightRuleList;
    FHighlighter: TKJVHighlighter;
    FLoading: Boolean;
    procedure FillRuleList(SelectIndex: Integer);
    procedure ShowRule;
    procedure RefreshPreview;
    procedure UpdateStopCount;
    function CurrentRule: THighlightRule;
  public
    destructor Destroy; override;
    { Shows the dialog. Returns True (and updates ASettings / ARules) on OK. }
    function Execute(ASettings: TAppSettings; ARules: THighlightRuleList): Boolean;
  end;

implementation

{$R *.lfm}

const
  SAMPLE_TEXT =
    'In the beginning God created the heaven and the earth.' + LineEnding +
    'And the Spirit of God moved upon the face of the waters.' + LineEnding +
    'And the LORD God formed man of the dust of the ground.' + LineEnding +
    'For God so loved the world, that he gave his only begotten Son.' + LineEnding +
    'The grace of our Lord Jesus Christ be with you all. Amen.' + LineEnding +
    'And the Holy Ghost descended upon him; Peter, Paul and John beheld.';

procedure TfrmSettings.FormCreate(Sender: TObject);
begin
  FRules := THighlightRuleList.Create;
  FHighlighter := TKJVHighlighter.Create(Self);
  FHighlighter.SetRules(FRules);
  sePreview.Highlighter := FHighlighter;
  sePreview.Lines.Text := SAMPLE_TEXT;
end;

destructor TfrmSettings.Destroy;
begin
  sePreview.Highlighter := nil;
  FRules.Free;
  inherited Destroy;
end;

function TfrmSettings.CurrentRule: THighlightRule;
begin
  if (clbRules.ItemIndex >= 0) and (clbRules.ItemIndex < FRules.Count) then
    Result := FRules[clbRules.ItemIndex]
  else
    Result := nil;
end;

procedure TfrmSettings.FillRuleList(SelectIndex: Integer);
var
  I: Integer;
begin
  FLoading := True;
  try
    clbRules.Items.BeginUpdate;
    try
      clbRules.Items.Clear;
      for I := 0 to FRules.Count - 1 do
      begin
        clbRules.Items.Add(FRules[I].Name);
        clbRules.Checked[I] := FRules[I].Enabled;
      end;
    finally
      clbRules.Items.EndUpdate;
    end;
    if SelectIndex >= FRules.Count then SelectIndex := FRules.Count - 1;
    if SelectIndex < 0 then SelectIndex := 0;
    if FRules.Count > 0 then clbRules.ItemIndex := SelectIndex;
  finally
    FLoading := False;
  end;
  ShowRule;
end;

procedure TfrmSettings.ShowRule;
var
  R: THighlightRule;
begin
  R := CurrentRule;
  FLoading := True;
  try
    edtRuleName.Enabled := R <> nil;
    memWords.Enabled := R <> nil;
    cbRuleColor.Enabled := R <> nil;
    chkBold.Enabled := R <> nil;
    chkItalic.Enabled := R <> nil;
    chkCase.Enabled := R <> nil;
    if R = nil then
    begin
      edtRuleName.Text := '';
      memWords.Text := '';
      Exit;
    end;
    edtRuleName.Text := R.Name;
    memWords.Text := R.WordsAsText;
    cbRuleColor.ButtonColor := R.Color;
    chkBold.Checked := R.Bold;
    chkItalic.Checked := R.Italic;
    chkCase.Checked := R.CaseSensitive;
  finally
    FLoading := False;
  end;
end;

procedure TfrmSettings.RefreshPreview;
begin
  FRules.Rebuild;
  FHighlighter.RulesChanged;
  sePreview.Invalidate;
end;

procedure TfrmSettings.RuleEditChange(Sender: TObject);
var
  R: THighlightRule;
begin
  if FLoading then Exit;
  R := CurrentRule;
  if R = nil then Exit;
  R.Name := edtRuleName.Text;
  R.SetWordsFromText(memWords.Text);
  R.Color := cbRuleColor.ButtonColor;
  R.Bold := chkBold.Checked;
  R.Italic := chkItalic.Checked;
  R.CaseSensitive := chkCase.Checked;
  FLoading := True;
  try
    clbRules.Items[clbRules.ItemIndex] := R.Name;
  finally
    FLoading := False;
  end;
  RefreshPreview;
end;

procedure TfrmSettings.clbRulesClickCheck(Sender: TObject);
var
  I: Integer;
begin
  if FLoading then Exit;
  for I := 0 to FRules.Count - 1 do
    FRules[I].Enabled := clbRules.Checked[I];
  RefreshPreview;
end;

procedure TfrmSettings.clbRulesSelectionChange(Sender: TObject; User: Boolean);
begin
  if FLoading then Exit;
  ShowRule;
end;

procedure TfrmSettings.acAddRuleExecute(Sender: TObject);
var
  R: THighlightRule;
begin
  R := FRules.Add;
  R.Name := 'New group ' + IntToStr(FRules.Count);
  R.Color := clBlue;
  R.Bold := True;
  FillRuleList(FRules.Count - 1);
  RefreshPreview;
  edtRuleName.SetFocus;
  edtRuleName.SelectAll;
end;

procedure TfrmSettings.acDeleteRuleExecute(Sender: TObject);
var
  I: Integer;
begin
  I := clbRules.ItemIndex;
  if CurrentRule = nil then Exit;
  if MessageDlg('Delete group', 'Delete the group "' + CurrentRule.Name + '"?',
    mtConfirmation, [mbYes, mbNo], 0) <> mrYes then Exit;
  FRules.Delete(I);
  FillRuleList(I);
  RefreshPreview;
end;

procedure TfrmSettings.acRuleUpExecute(Sender: TObject);
var
  I: Integer;
begin
  I := clbRules.ItemIndex;
  if I < 1 then Exit;
  FRules.Move(I, I - 1);
  FillRuleList(I - 1);
  RefreshPreview;
end;

procedure TfrmSettings.acRuleDownExecute(Sender: TObject);
var
  I: Integer;
begin
  I := clbRules.ItemIndex;
  if (I < 0) or (I >= FRules.Count - 1) then Exit;
  FRules.Move(I, I + 1);
  FillRuleList(I + 1);
  RefreshPreview;
end;

procedure TfrmSettings.acResetRulesExecute(Sender: TObject);
begin
  if MessageDlg('Restore defaults', 'Replace all groups with the built-in defaults?',
    mtConfirmation, [mbYes, mbNo], 0) <> mrYes then Exit;
  FRules.LoadDefaults;
  FillRuleList(0);
  RefreshPreview;
end;

procedure TfrmSettings.UpdateStopCount;
var
  I, N: Integer;
begin
  N := 0;
  for I := 0 to memStops.Lines.Count - 1 do
    if Trim(memStops.Lines[I]) <> '' then Inc(N);
  lblStopCount.Caption := IntToStr(N) + ' stop words';
end;

procedure TfrmSettings.memStopsChange(Sender: TObject);
begin
  UpdateStopCount;
end;

procedure TfrmSettings.acRestoreStopsExecute(Sender: TObject);
var
  Tmp: TAppSettings;
begin
  Tmp := TAppSettings.Create;
  try
    Tmp.DefaultStopWords;
    memStops.Lines.Assign(Tmp.StopWords);
  finally
    Tmp.Free;
  end;
  UpdateStopCount;
end;

procedure TfrmSettings.acSortStopsExecute(Sender: TObject);
var
  L: TStringList;
  I: Integer;
begin
  L := TStringList.Create;
  try
    for I := 0 to memStops.Lines.Count - 1 do
      if Trim(memStops.Lines[I]) <> '' then L.Add(LowerCase(Trim(memStops.Lines[I])));
    L.Sorted := True;
    L.Duplicates := dupIgnore;
    L.Sort;
    memStops.Lines.Assign(L);
  finally
    L.Free;
  end;
  UpdateStopCount;
end;

function TfrmSettings.Execute(ASettings: TAppSettings; ARules: THighlightRuleList): Boolean;
var
  I: Integer;
  S: string;
begin
  FRules.Assign(ARules);
  FHighlighter.SetDarkMode(ASettings.DarkMode);
  FHighlighter.RulesChanged;
  ApplyThemeToForm(Self, ASettings.DarkMode);
  FillRuleList(0);
  memStops.Lines.Assign(ASettings.StopWords);
  UpdateStopCount;
  seMinChars.Value := ASettings.MinSearchChars;
  seDebounce.Value := ASettings.DebounceMs;
  seMaxDisplay.Value := ASettings.MaxDisplay;
  seFontSize.Value := ASettings.FontSize;
  seMinShared.Value := ASettings.CmpMinShared;
  seMinPhrase.Value := ASettings.CmpMinPhrase;
  seMaxResults.Value := ASettings.CmpMaxResults;
  seMinVotes.Value := ASettings.CmpMinVotes;
  chkTray.Checked := ASettings.MinimizeToTray;
  lblFiles.Caption := 'Saved in ' + ASettings.HighlightsFileName + ' and ' +
    ASettings.StopWordsFileName;
  Result := ShowModal = mrOK;
  if not Result then Exit;
  ARules.Assign(FRules);
  ASettings.StopWords.Clear;
  for I := 0 to memStops.Lines.Count - 1 do
  begin
    S := LowerCase(Trim(memStops.Lines[I]));
    if (S <> '') and (ASettings.StopWords.IndexOf(S) < 0) then ASettings.StopWords.Add(S);
  end;
  ASettings.MinSearchChars := seMinChars.Value;
  ASettings.DebounceMs := seDebounce.Value;
  ASettings.MaxDisplay := seMaxDisplay.Value;
  ASettings.FontSize := seFontSize.Value;
  ASettings.CmpMinShared := seMinShared.Value;
  ASettings.CmpMinPhrase := seMinPhrase.Value;
  ASettings.CmpMaxResults := seMaxResults.Value;
  ASettings.CmpMinVotes := seMinVotes.Value;
  ASettings.MinimizeToTray := chkTray.Checked;
end;

end.
