program KJVTruth;

{$mode objfpc}{$H+}

uses
  {$IFDEF UNIX}
  cthreads,
  {$ENDIF}
  {$IFDEF HASAMIGA}
  athreads,
  {$ENDIF}
  Interfaces, // this includes the LCL widgetset
  Forms, lazcontrols, KJVunitMain, SettingsForm, BibleData, SearchEngine,
  CompareEngine, CrossRefs, HighlightRules, KJVHighlighter, AppSettings,
  ResultView, NumberStats, PdfReport, AppTheme, VerseOfDay
  { you can add units after this };

{$R *.res}

begin
  RequireDerivedFormResource:=True;
  Application.Title:='KJV Only Electronic Bible - KJV Truth Revealed';
  Application.Scaled:=True;
  Application.Initialize;
  Application.CreateForm(TForm1, Form1);
  Application.Run;
end.

