#define AppName "FlowDocker E-Office USB Token Agent"
#define AppVersion "0.2.1"
#define SourceDir "..\artifacts\package"
[Setup]
AppId={{A5774E73-A2B0-4EB2-9D40-BCB765CB8B9A}
AppName={#AppName}
AppVersion={#AppVersion}
DefaultDirName={localappdata}\Programs\FlowDocker EOffice Agent
PrivilegesRequired=lowest
OutputDir=..\artifacts\installer
OutputBaseFilename=FlowDocker-EOffice-Agent-Setup
Compression=lzma2
SolidCompression=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
SetupIconFile=..\FlowDocker.EOffice.Agent\Assets\flowdocker-agent.ico
UninstallDisplayIcon={app}\FlowDocker.EOffice.Agent.exe

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Excludes: "*.pdb"; Flags: ignoreversion recursesubdirs createallsubdirs

[Registry]
Root: HKCU; Subkey: "Software\Classes\flowdocker-eoffice-sign"; ValueType: string; ValueName: ""; ValueData: "URL:FlowDocker E-Office Signing Protocol"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\flowdocker-eoffice-sign"; ValueType: string; ValueName: "URL Protocol"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\flowdocker-eoffice-sign\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\FlowDocker.EOffice.Agent.exe,0"
Root: HKCU; Subkey: "Software\Classes\flowdocker-eoffice-sign\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\FlowDocker.EOffice.Agent.exe"" ""%1"""

[Icons]
Name: "{autoprograms}\FlowDocker E-Office USB Token Agent"; Filename: "{app}\FlowDocker.EOffice.Agent.exe"

[Run]
Filename: "{app}\FlowDocker.EOffice.Agent.exe"; Description: "Khởi động Agent"; Flags: postinstall nowait skipifsilent

[UninstallRun]
Filename: "{cmd}"; Parameters: "/C reg delete ""HKCU\Software\Microsoft\Windows\CurrentVersion\Run"" /v FlowDockerEOfficeAgent /f"; Flags: runhidden

[Code]
var OriginPage: TInputQueryWizardPage;
var ConfigExistedBeforeInstall: Boolean;

function IsDigits(const Value: String): Boolean;
var
  I: Integer;
begin
  Result := Length(Value) > 0;
  for I := 1 to Length(Value) do
    if (Value[I] < '0') or (Value[I] > '9') then begin
      Result := False;
      Exit;
    end;
end;

function NormalizeOrigin(Value: String): String;
begin
  Result := Trim(Value);
  while (Length(Result) > 0) and (Result[Length(Result)] = '/') do
    Delete(Result, Length(Result), 1);
end;

function FindLastColon(const Value: String): Integer;
var
  I: Integer;
begin
  Result := 0;
  for I := 1 to Length(Value) do
    if Value[I] = ':' then Result := I;
end;

function SplitAuthority(const Authority: String; var Host, Port: String): Boolean;
var
  ClosingBracket, Colon: Integer;
begin
  Result := False;
  Host := '';
  Port := '';
  if Length(Authority) = 0 then Exit;

  if Authority[1] = '[' then begin
    ClosingBracket := Pos(']', Authority);
    if ClosingBracket = 0 then Exit;
    Host := Lowercase(Copy(Authority, 1, ClosingBracket));
    if ClosingBracket < Length(Authority) then begin
      if Authority[ClosingBracket + 1] <> ':' then Exit;
      Port := Copy(Authority, ClosingBracket + 2, MaxInt);
    end;
  end else begin
    Colon := FindLastColon(Authority);
    if Colon > 0 then begin
      Host := Lowercase(Copy(Authority, 1, Colon - 1));
      Port := Copy(Authority, Colon + 1, MaxInt);
      if Pos(':', Host) > 0 then Exit;
    end else
      Host := Lowercase(Authority);
  end;

  if Length(Host) = 0 then Exit;
  if (Length(Port) > 0) and not IsDigits(Port) then Exit;
  Result := True;
end;

function IsValidOrigin(Value: String): Boolean;
var
  Lower, Authority, Host, Port: String;
  IsHttp: Boolean;
begin
  Result := False;
  Value := NormalizeOrigin(Value);
  Lower := Lowercase(Value);
  if (Pos('"', Value) > 0) or (Pos('\', Value) > 0) or
     (Pos(#13, Value) > 0) or (Pos(#10, Value) > 0) or
     (Pos('?', Value) > 0) or (Pos('#', Value) > 0) or
     (Pos('@', Value) > 0) or (Pos(' ', Value) > 0) then Exit;

  IsHttp := Pos('http://', Lower) = 1;
  if IsHttp then
    Authority := Copy(Value, 8, MaxInt)
  else if Pos('https://', Lower) = 1 then
    Authority := Copy(Value, 9, MaxInt)
  else
    Exit;

  if Pos('/', Authority) > 0 then Exit;
  if not SplitAuthority(Authority, Host, Port) then Exit;
  if IsHttp and (Host <> 'localhost') and (Host <> '127.0.0.1') and
     (Host <> '[::1]') then Exit;
  Result := True;
end;

function InitializeSetup(): Boolean;
var
  ParameterOrigin: String;
begin
  Result := True;
  ParameterOrigin := Trim(ExpandConstant('{param:EOFFICEURL|}'));
  if (ParameterOrigin <> '') and not IsValidOrigin(ParameterOrigin) then begin
    SuppressibleMsgBox(
      'Base URL phải là HTTPS origin hợp lệ; HTTP chỉ được dùng với localhost hoặc loopback.',
      mbError, MB_OK, IDOK);
    Result := False;
  end;
end;
procedure InitializeWizard();
var ConfigPath: String;
begin
  ConfigPath := ExpandConstant('{localappdata}\FlowDocker\EOfficeAgent\config.json');
  ConfigExistedBeforeInstall := FileExists(ConfigPath);
  OriginPage := CreateInputQueryPage(wpSelectDir, 'Cấu hình E-Office', 'Nhập HTTPS origin của E-Office', 'Ví dụ: https://eoffice.example.vn. HTTP chỉ được chấp nhận cho localhost development.');
  OriginPage.Add('E-Office base URL:', False);
  OriginPage.Values[0] := ExpandConstant('{param:EOFFICEURL|}');
end;
function NextButtonClick(CurPageID: Integer): Boolean;
var V: String;
begin
  Result := True;
  if CurPageID = OriginPage.ID then begin
    V := Trim(OriginPage.Values[0]);
    if (V = '') and ConfigExistedBeforeInstall then Exit;
    if not IsValidOrigin(V) then begin
      MsgBox('Base URL phải là HTTPS origin hợp lệ; HTTP chỉ được dùng với localhost hoặc loopback.', mbError, MB_OK);
      Result := False;
    end;
  end;
end;
procedure CurStepChanged(CurStep: TSetupStep);
var
  ConfigDir, ConfigPath, Json, Compact, StartupValue, Origin: String;
  Existing: AnsiString;
begin
  if CurStep = ssPostInstall then begin
    Origin := NormalizeOrigin(OriginPage.Values[0]);
    if Origin <> '' then begin
      ConfigDir := ExpandConstant('{localappdata}\FlowDocker\EOfficeAgent');
      ConfigPath := ConfigDir + '\config.json';
      ForceDirectories(ConfigDir);
      StartupValue := 'false';
      if LoadStringFromFile(ConfigPath, Existing) then begin
        Compact := Existing;
        StringChangeEx(Compact, ' ', '', True);
        StringChangeEx(Compact, #13, '', True);
        StringChangeEx(Compact, #10, '', True);
        if Pos('"startWithWindows":true', Compact) > 0 then StartupValue := 'true';
      end;
      Json := '{"trustedOrigins":["' + Origin + '"],"defaultOrigin":"' + Origin + '","startWithWindows":' + StartupValue + '}';
      SaveStringToFile(ConfigPath, Json, False);
    end;
  end;
end;
