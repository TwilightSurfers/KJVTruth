unit VerseOfDay;

{ ---------------------------------------------------------------------------
  VerseOfDay - Deterministic Verse of the Day shared between the Lazarus
  desktop app and the Web Edition (kjvtruth.org).

  Uses the exact same curated 60-verse list and UTC/local calendar day index
  (DaysSinceUnixEpoch mod 60) so both editions always show the exact same
  verse on any calendar date.
  --------------------------------------------------------------------------- }

{$mode objfpc}{$H+}

interface

uses
  SysUtils, DateUtils, BibleData;

const
  VOTD_COUNT = 60;
  VOTD_REFS: array[0..VOTD_COUNT - 1] of string = (
    'Genesis 1:1',
    'John 3:16',
    'Psalm 23:1',
    'Proverbs 3:5',
    'Romans 8:28',
    'Isaiah 40:31',
    'Philippians 4:13',
    'Jeremiah 29:11',
    '2 Timothy 3:16',
    'Hebrews 11:1',
    'Psalm 119:105',
    'Matthew 6:33',
    'Ephesians 2:8',
    '1 Corinthians 13:4',
    'Romans 12:2',
    'Joshua 1:9',
    'Psalm 46:1',
    'John 14:6',
    'Matthew 11:28',
    'Galatians 5:22',
    'Psalm 27:1',
    'Isaiah 41:10',
    'Romans 5:8',
    '2 Corinthians 5:17',
    'Philippians 4:6',
    'Colossians 3:23',
    '1 Peter 5:7',
    '1 John 1:9',
    'Revelation 21:4',
    'Psalm 91:1',
    'Proverbs 16:3',
    'Micah 6:8',
    'Matthew 28:19',
    'John 1:1',
    'John 8:32',
    'Acts 1:8',
    'Romans 10:9',
    '1 Corinthians 10:13',
    '2 Corinthians 12:9',
    'Galatians 2:20',
    'Ephesians 6:11',
    'Philippians 4:7',
    '1 Thessalonians 5:16',
    '2 Timothy 1:7',
    'Hebrews 4:12',
    'Hebrews 13:8',
    'James 1:5',
    'James 4:7',
    '1 Peter 2:9',
    '1 John 4:8',
    'Psalm 19:1',
    'Psalm 34:8',
    'Psalm 37:4',
    'Psalm 51:10',
    'Psalm 100:4',
    'Psalm 121:1',
    'Proverbs 18:10',
    'Isaiah 53:5',
    'Lamentations 3:22',
    'Romans 8:38'
  );

function VerseOfDayIndex(ADate: TDateTime): Integer;
function VerseOfDayRef(ADate: TDateTime): string;
function VerseOfDayVerseIndex(Bible: TBible; ADate: TDateTime): Integer;

implementation

function VerseOfDayIndex(ADate: TDateTime): Integer;
var
  Days: Int64;
begin
  Days := Trunc(DateOf(ADate)) - Trunc(EncodeDate(1970, 1, 1));
  Result := Integer(((Days mod VOTD_COUNT) + VOTD_COUNT) mod VOTD_COUNT);
end;

function VerseOfDayRef(ADate: TDateTime): string;
begin
  Result := VOTD_REFS[VerseOfDayIndex(ADate)];
end;

function VerseOfDayVerseIndex(Bible: TBible; ADate: TDateTime): Integer;
var
  B, C, V: Integer;
begin
  Result := 0;
  if Bible = nil then Exit;
  if Bible.ParseReference(VerseOfDayRef(ADate), B, C, V) then
  begin
    Result := Bible.FindVerse(B, C, V);
    if Result < 0 then Result := 0;
  end;
end;

end.
