unit AppTheme;

{ ---------------------------------------------------------------------------
  AppTheme - Light and Dark theme engine for KJV Truth.

  Provides a full modern Windows 10/11 dark mode:
    * Native dark title bar via dwmapi.dll (DwmSetWindowAttribute)
    * Native dark scrollbars and modern list/tree themes via uxtheme.dll
      (SetWindowTheme 'DarkMode_Explorer')
    * Consistent slate/charcoal palette across Forms, Panels, Splitters,
      TreeView, ListViews, SynEdit editors, Memos, Edits, and Buttons
    * Automatic contrast lifting for highlighter colors on dark backgrounds

  All Win32 theme APIs are loaded dynamically so the binary runs cleanly on
  every Windows version without hard DLL import requirements.
  --------------------------------------------------------------------------- }

{$mode objfpc}{$H+}

interface

uses
  Classes, SysUtils, Math, Graphics, Controls, Forms, StdCtrls, ExtCtrls,
  ComCtrls, Buttons, CheckLst, Spin, LCLIntf, LCLType, SynEdit
  {$IFDEF WINDOWS}, Windows{$ENDIF};

type
  TThemePalette = record
    FormBg: TColor;
    PanelBg: TColor;
    EditorBg: TColor;
    ControlBg: TColor;
    TextPrimary: TColor;
    TextMuted: TColor;
    SelectionBg: TColor;
    SelectionText: TColor;
    ActiveLineBg: TColor;
    SplitterBg: TColor;
    TreeLineColor: TColor;
  end;

function GetPalette(Dark: Boolean): TThemePalette;
function LiftColorForDark(C: TColor): TColor;
procedure ApplyThemeToForm(AForm: TCustomForm; Dark: Boolean);

implementation

{$IFDEF WINDOWS}
type
  TDwmSetWindowAttribute = function(hwnd: HWND; dwAttribute: DWORD;
    pvAttribute: Pointer; cbAttribute: DWORD): HRESULT; stdcall;
  TSetWindowTheme = function(hwnd: HWND; pszSubAppName: PWideChar;
    pszSubIdList: PWideChar): HRESULT; stdcall;
  TSubclassProc = function(hWnd: HWND; uMsg: UINT; wParam: WPARAM;
    lParam: LPARAM; uIdSubclass: PtrUInt; dwRefData: PtrUInt): LRESULT; stdcall;
  TSetWindowSubclass = function(hWnd: HWND; pfnSubclass: TSubclassProc;
    uIdSubclass: PtrUInt; dwRefData: PtrUInt): BOOL; stdcall;
  TRemoveWindowSubclass = function(hWnd: HWND; pfnSubclass: TSubclassProc;
    uIdSubclass: PtrUInt): BOOL; stdcall;
  TDefSubclassProc = function(hWnd: HWND; uMsg: UINT; wParam: WPARAM;
    lParam: LPARAM): LRESULT; stdcall;

  TNMCustomDrawRec = record
    hdr: TNMHdr;
    dwDrawStage: DWORD;
    hdc: HDC;
    rc: TRect;
    dwItemSpec: PtrUInt;
    uItemState: UINT;
    lItemlParam: LPARAM;
  end;
  PNMCustomDrawRec = ^TNMCustomDrawRec;

const
  LVM_GETHEADER      = $101F;
  NM_CUSTOMDRAW_CODE = UINT(DWORD(-12));
  CDDS_PREPAINT      = $00000001;
  CDDS_ITEMPREPAINT  = $00010001;
  CDRF_NEWFONT       = $00000002;
  CDRF_NOTIFYITEMDRAW = $00000020;
  LV_HEADER_SUBCLASS_ID = 4242;

var
  DwmLoaded: Boolean = False;
  DwmSetAttr: TDwmSetWindowAttribute = nil;
  UxLoaded: Boolean = False;
  UxSetTheme: TSetWindowTheme = nil;
  ComCtlLoaded: Boolean = False;
  FnSetSubclass: TSetWindowSubclass = nil;
  FnRemoveSubclass: TRemoveWindowSubclass = nil;
  FnDefSubclass: TDefSubclassProc = nil;

procedure EnsureComCtl;
var
  H: HMODULE;
begin
  if ComCtlLoaded then Exit;
  ComCtlLoaded := True;
  H := LoadLibrary('comctl32.dll');
  if H <> 0 then
  begin
    Pointer(FnSetSubclass) := GetProcAddress(H, 'SetWindowSubclass');
    Pointer(FnRemoveSubclass) := GetProcAddress(H, 'RemoveWindowSubclass');
    Pointer(FnDefSubclass) := GetProcAddress(H, 'DefSubclassProc');
  end;
end;

function ListViewDarkHeaderProc(AWnd: HWND; uMsg: UINT; wParam: WPARAM;
  lParam: LPARAM; uIdSubclass: PtrUInt; dwRefData: PtrUInt): LRESULT; stdcall;
var
  Hdr: HWND;
  NM: PNMHdr;
  CD: PNMCustomDrawRec;
begin
  if (uMsg = WM_NOTIFY) and (dwRefData = 1) and (lParam <> 0) then
  begin
    NM := PNMHdr(lParam);
    if NM^.code = NM_CUSTOMDRAW_CODE then
    begin
      Hdr := HWND(SendMessage(AWnd, LVM_GETHEADER, 0, 0));
      if (Hdr <> 0) and (NM^.hwndFrom = Hdr) then
      begin
        CD := PNMCustomDrawRec(lParam);
        if CD^.dwDrawStage = CDDS_PREPAINT then
          Exit(CDRF_NOTIFYITEMDRAW);
        if CD^.dwDrawStage = CDDS_ITEMPREPAINT then
        begin
          SetTextColor(CD^.hdc, $00E6E6E6);
          Exit(CDRF_NEWFONT);
        end;
      end;
    end;
  end
  else if uMsg = WM_NCDESTROY then
  begin
    if Assigned(FnRemoveSubclass) then
      FnRemoveSubclass(AWnd, TSubclassProc(@ListViewDarkHeaderProc), uIdSubclass);
  end;
  if Assigned(FnDefSubclass) then
    Result := FnDefSubclass(AWnd, uMsg, wParam, lParam)
  else
    Result := 0;
end;

procedure EnsureDwm;
var
  H: HMODULE;
begin
  if DwmLoaded then Exit;
  DwmLoaded := True;
  H := LoadLibrary('dwmapi.dll');
  if H <> 0 then
    Pointer(DwmSetAttr) := GetProcAddress(H, 'DwmSetWindowAttribute');
end;

procedure EnsureUxTheme;
var
  H: HMODULE;
begin
  if UxLoaded then Exit;
  UxLoaded := True;
  H := LoadLibrary('uxtheme.dll');
  if H <> 0 then
    Pointer(UxSetTheme) := GetProcAddress(H, 'SetWindowTheme');
end;

procedure SetDarkTitleBar(AHandle: HWND; Dark: Boolean);
var
  Val: DWORD;
begin
  if AHandle = 0 then Exit;
  EnsureDwm;
  if not Assigned(DwmSetAttr) then Exit;
  if Dark then Val := 1 else Val := 0;
  // 20 = DWMWA_USE_IMMERSIVE_DARK_MODE (Win10 20H1+ / Win11), 19 = earlier Win10
  if DwmSetAttr(AHandle, 20, @Val, SizeOf(Val)) <> S_OK then
    DwmSetAttr(AHandle, 19, @Val, SizeOf(Val));
end;

procedure SetControlExplorerTheme(AHandle: HWND; Dark: Boolean);
begin
  if AHandle = 0 then Exit;
  EnsureUxTheme;
  if not Assigned(UxSetTheme) then Exit;
  if Dark then
    UxSetTheme(AHandle, 'DarkMode_Explorer', nil)
  else
    UxSetTheme(AHandle, 'Explorer', nil);
end;

procedure SetCheckBoxTheme(AHandle: HWND; Dark: Boolean);
begin
  if AHandle = 0 then Exit;
  EnsureUxTheme;
  if not Assigned(UxSetTheme) then Exit;
  // Untheming a Win32 checkbox in dark mode lets Windows honor Font.Color (#E6E6E6)
  if Dark then
    UxSetTheme(AHandle, '', '')
  else
    UxSetTheme(AHandle, nil, nil);
  InvalidateRect(AHandle, nil, True);
end;

procedure SetButtonTheme(AHandle: HWND; Dark: Boolean);
begin
  if AHandle = 0 then Exit;
  EnsureUxTheme;
  if not Assigned(UxSetTheme) then Exit;
  if Dark then
    UxSetTheme(AHandle, 'DarkMode_Explorer', nil)
  else
    UxSetTheme(AHandle, nil, nil);
  InvalidateRect(AHandle, nil, True);
end;

procedure SetListViewHeaderTheme(AListViewHandle: HWND; Dark: Boolean);
var
  Hdr: HWND;
begin
  if AListViewHandle = 0 then Exit;
  EnsureUxTheme;
  EnsureComCtl;
  if Assigned(FnSetSubclass) then
    FnSetSubclass(AListViewHandle, TSubclassProc(@ListViewDarkHeaderProc),
      LV_HEADER_SUBCLASS_ID, PtrUInt(Ord(Dark)));
  Hdr := HWND(SendMessage(AListViewHandle, LVM_GETHEADER, 0, 0));
  if (Hdr <> 0) and Assigned(UxSetTheme) then
  begin
    if Dark then
      UxSetTheme(Hdr, 'DarkMode_ItemsView', nil)
    else
      UxSetTheme(Hdr, 'ItemsView', nil);
    InvalidateRect(Hdr, nil, True);
  end;
end;
{$ENDIF}

function GetPalette(Dark: Boolean): TThemePalette;
begin
  if Dark then
  begin
    Result.FormBg        := TColor($202020);  // #202020
    Result.PanelBg       := TColor($262525);  // #252526
    Result.EditorBg      := TColor($1E1E1E);  // #1E1E1E
    Result.ControlBg     := TColor($302D2D);  // #2D2D30
    Result.TextPrimary   := TColor($E6E6E6);  // #E6E6E6
    Result.TextMuted     := TColor($A6A6A6);  // #A6A6A6
    Result.SelectionBg   := TColor($784F26);  // #264F78
    Result.SelectionText := TColor($FFFFFF);
    Result.ActiveLineBg  := TColor($3D3526);  // subtle slate-blue highlight
    Result.SplitterBg    := TColor($3C3C3C);
    Result.TreeLineColor := TColor($555555);
  end
  else
  begin
    Result.FormBg        := clBtnFace;
    Result.PanelBg       := clBtnFace;
    Result.EditorBg      := clWindow;
    Result.ControlBg     := clWindow;
    Result.TextPrimary   := clWindowText;
    Result.TextMuted     := clGrayText;
    Result.SelectionBg   := clHighlight;
    Result.SelectionText := clHighlightText;
    Result.ActiveLineBg  := TColor($D8F0D8);
    Result.SplitterBg    := clBtnFace;
    Result.TreeLineColor := clBtnShadow;
  end;
end;

function LiftColorForDark(C: TColor): TColor;
var
  RGB: LongInt;
  R, G, B: Integer;
  Lum, Factor: Double;
begin
  RGB := ColorToRGB(C);
  R := RGB and $FF;
  G := (RGB shr 8) and $FF;
  B := (RGB shr 16) and $FF;
  // Perceived luminance (0..255); lift dark colors so they pop on #1E1E1E
  Lum := 0.299 * R + 0.587 * G + 0.114 * B;
  if Lum < 145 then
  begin
    Factor := (145.0 - Lum) / 170.0;
    if Factor > 0.72 then Factor := 0.72;
    R := Min(255, Round(R + (255 - R) * Factor));
    G := Min(255, Round(G + (255 - G) * Factor));
    B := Min(255, Round(B + (255 - B) * Factor));
  end;
  Result := TColor(R or (G shl 8) or (B shl 16));
end;

type
  TThemeButtonPainter = class
  public
    procedure PaintDarkSpeedButton(Sender: TObject);
  end;

var
  ButtonPainter: TThemeButtonPainter = nil;

procedure TThemeButtonPainter.PaintDarkSpeedButton(Sender: TObject);
var
  SB: TSpeedButton;
  R: TRect;
  FillCol, BorderCol, TextCol: TColor;
  Pressed: Boolean;
  Cap: string;
  Flags: Cardinal;
begin
  if not (Sender is TSpeedButton) then Exit;
  SB := TSpeedButton(Sender);
  R := SB.ClientRect;
  Pressed := SB.Enabled and SB.MouseInClient and ((GetKeyState(VK_LBUTTON) and $8000) <> 0);
  if not SB.Enabled then
  begin
    FillCol := TColor($2D2A2A);
    BorderCol := TColor($3C3838);
    TextCol := TColor($757070);
  end
  else if Pressed or SB.Down then
  begin
    FillCol := TColor($784F26);   // #264F78 accent press
    BorderCol := TColor($D89F6A); // #6A9FD8
    TextCol := TColor($FFFFFF);
  end
  else if SB.MouseInClient then
  begin
    FillCol := TColor($443E3E);   // #3E3E44 hover
    BorderCol := TColor($A87A52);
    TextCol := TColor($FFFFFF);
  end
  else
  begin
    FillCol := TColor($373333);   // #333337 normal dark button
    BorderCol := TColor($544D4D); // #4D4D54 subtle border
    TextCol := TColor($E6E6E6);
  end;

  SB.Canvas.Brush.Style := bsSolid;
  SB.Canvas.Brush.Color := TColor($262525);
  SB.Canvas.FillRect(R);

  SB.Canvas.Brush.Color := FillCol;
  SB.Canvas.Pen.Style := psSolid;
  SB.Canvas.Pen.Color := BorderCol;
  SB.Canvas.RoundRect(R.Left, R.Top, R.Right, R.Bottom, 5, 5);

  Cap := SB.Caption;
  if Cap <> '' then
  begin
    SB.Canvas.Font.Assign(SB.Font);
    SB.Canvas.Font.Color := TextCol;
    SB.Canvas.Brush.Style := bsClear;
    Flags := DT_CENTER or DT_VCENTER or DT_SINGLELINE;
    InflateRect(R, -4, -1);
    DrawText(SB.Canvas.Handle, PChar(Cap), Length(Cap), R, Flags);
  end;
end;

procedure StyleControl(ACtrl: TControl; const P: TThemePalette; Dark: Boolean);
var
  I: Integer;
  WC: TWinControl;
  Ed: TSynEdit;
  TV: TTreeView;
  LV: TListView;
begin
  if ACtrl is TPanel then
  begin
    TPanel(ACtrl).Color := P.PanelBg;
    TPanel(ACtrl).Font.Color := P.TextPrimary;
  end
  else if ACtrl is TSplitter then
    TSplitter(ACtrl).Color := P.SplitterBg
  else if ACtrl is TLabel then
  begin
    TLabel(ACtrl).Font.Color := P.TextPrimary;
  end
  else if ACtrl is TGroupBox then
  begin
    TGroupBox(ACtrl).Color := P.PanelBg;
    TGroupBox(ACtrl).Font.Color := P.TextPrimary;
  end
  else if ACtrl is TCheckBox then
  begin
    TCheckBox(ACtrl).ParentColor := False;
    TCheckBox(ACtrl).ParentFont := False;
    TCheckBox(ACtrl).Color := P.PanelBg;
    TCheckBox(ACtrl).Font.Color := P.TextPrimary;
    {$IFDEF WINDOWS}
    TCheckBox(ACtrl).HandleNeeded;
    if TCheckBox(ACtrl).HandleAllocated then
      SetCheckBoxTheme(TCheckBox(ACtrl).Handle, Dark);
    {$ENDIF}
    TCheckBox(ACtrl).Invalidate;
  end
  else if ACtrl is TEdit then
  begin
    TEdit(ACtrl).Color := P.ControlBg;
    TEdit(ACtrl).Font.Color := P.TextPrimary;
    {$IFDEF WINDOWS}
    if TEdit(ACtrl).HandleAllocated then
      SetControlExplorerTheme(TEdit(ACtrl).Handle, Dark);
    {$ENDIF}
  end
  else if ACtrl is TSpinEdit then
  begin
    TSpinEdit(ACtrl).Color := P.ControlBg;
    TSpinEdit(ACtrl).Font.Color := P.TextPrimary;
  end
  else if ACtrl is TMemo then
  begin
    TMemo(ACtrl).Color := P.EditorBg;
    TMemo(ACtrl).Font.Color := P.TextPrimary;
    {$IFDEF WINDOWS}
    if TMemo(ACtrl).HandleAllocated then
      SetControlExplorerTheme(TMemo(ACtrl).Handle, Dark);
    {$ENDIF}
  end
  else if ACtrl is TCheckListBox then
  begin
    TCheckListBox(ACtrl).Color := P.EditorBg;
    TCheckListBox(ACtrl).Font.Color := P.TextPrimary;
    {$IFDEF WINDOWS}
    if TCheckListBox(ACtrl).HandleAllocated then
      SetControlExplorerTheme(TCheckListBox(ACtrl).Handle, Dark);
    {$ENDIF}
  end
  else if ACtrl is TSpeedButton then
  begin
    if Dark then
    begin
      if ButtonPainter = nil then ButtonPainter := TThemeButtonPainter.Create;
      TSpeedButton(ACtrl).Flat := False;
      TSpeedButton(ACtrl).Font.Color := P.TextPrimary;
      TSpeedButton(ACtrl).OnPaint := @ButtonPainter.PaintDarkSpeedButton;
    end
    else
    begin
      TSpeedButton(ACtrl).OnPaint := nil;
      TSpeedButton(ACtrl).Flat := False;
      TSpeedButton(ACtrl).Font.Color := P.TextPrimary;
    end;
    TSpeedButton(ACtrl).Invalidate;
  end
  else if ACtrl is TButton then
  begin
    {$IFDEF WINDOWS}
    TButton(ACtrl).HandleNeeded;
    if TButton(ACtrl).HandleAllocated then
      SetButtonTheme(TButton(ACtrl).Handle, Dark);
    {$ENDIF}
  end
  else if ACtrl is TTreeView then
  begin
    TV := TTreeView(ACtrl);
    if Dark then
    begin
      TV.Options := TV.Options - [tvoThemedDraw];
      TV.ExpandSignColor := P.TextMuted;
    end
    else
    begin
      TV.Options := TV.Options + [tvoThemedDraw];
      TV.ExpandSignColor := clWindowFrame;
    end;
    TV.BackgroundColor := P.EditorBg;
    TV.Color := P.EditorBg;
    TV.Font.Color := P.TextPrimary;
    TV.SelectionColor := P.SelectionBg;
    TV.SelectionFontColor := P.SelectionText;
    TV.TreeLineColor := P.TreeLineColor;
    {$IFDEF WINDOWS}
    if TV.HandleAllocated then
      SetControlExplorerTheme(TV.Handle, Dark);
    {$ENDIF}
    TV.Invalidate;
  end
  else if ACtrl is TListView then
  begin
    LV := TListView(ACtrl);
    LV.Color := P.EditorBg;
    LV.Font.Color := P.TextPrimary;
    {$IFDEF WINDOWS}
    if LV.HandleAllocated then
    begin
      SetControlExplorerTheme(LV.Handle, Dark);
      SetListViewHeaderTheme(LV.Handle, Dark);
    end;
    {$ENDIF}
    LV.Invalidate;
  end
  else if ACtrl is TSynEdit then
  begin
    Ed := TSynEdit(ACtrl);
    Ed.Color := P.EditorBg;
    Ed.Font.Color := P.TextPrimary;
    Ed.SelectedColor.Background := P.SelectionBg;
    Ed.SelectedColor.Foreground := P.SelectionText;
    if Ed.LineHighlightColor.Background <> clNone then
      Ed.LineHighlightColor.Background := P.ActiveLineBg;
    {$IFDEF WINDOWS}
    if Ed.HandleAllocated then
      SetControlExplorerTheme(Ed.Handle, Dark);
    {$ENDIF}
  end
  else if ACtrl is TTabSheet then
  begin
    TTabSheet(ACtrl).Color := P.PanelBg;
    TTabSheet(ACtrl).Font.Color := P.TextPrimary;
  end
  else if ACtrl is TPageControl then
  begin
    TPageControl(ACtrl).Color := P.PanelBg;
    TPageControl(ACtrl).Font.Color := P.TextPrimary;
  end
  else if ACtrl is TStatusBar then
  begin
    TStatusBar(ACtrl).Color := P.PanelBg;
    TStatusBar(ACtrl).Font.Color := P.TextPrimary;
  end;

  if ACtrl is TWinControl then
  begin
    WC := TWinControl(ACtrl);
    for I := 0 to WC.ControlCount - 1 do
      StyleControl(WC.Controls[I], P, Dark);
  end;
end;

procedure ApplyThemeToForm(AForm: TCustomForm; Dark: Boolean);
var
  P: TThemePalette;
  I: Integer;
begin
  if AForm = nil then Exit;
  P := GetPalette(Dark);
  AForm.DisableAlign;
  try
    AForm.Color := P.FormBg;
    AForm.Font.Color := P.TextPrimary;
    {$IFDEF WINDOWS}
    AForm.HandleNeeded;
    if AForm.HandleAllocated then
      SetDarkTitleBar(AForm.Handle, Dark);
    {$ENDIF}
    for I := 0 to AForm.ControlCount - 1 do
      StyleControl(AForm.Controls[I], P, Dark);
  finally
    AForm.EnableAlign;
  end;
  AForm.Invalidate;
end;

finalization
  ButtonPainter.Free;

end.
