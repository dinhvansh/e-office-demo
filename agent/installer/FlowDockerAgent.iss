#define AppName "FlowDocker E-Office USB Token Agent"
#define AppVersion "0.2.0"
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
UninstallDisplayIcon={app}\FlowDocker.EOffice.Agent.exe

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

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
function InitializeSetup(): Boolean;
begin Result := True; end;
procedure InitializeWizard();
begin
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
    if (Pos('"', V) > 0) or (Pos(#13, V) > 0) or (Pos(#10, V) > 0) or not ((Pos('https://', Lowercase(V)) = 1) or (Pos('http://localhost', Lowercase(V)) = 1) or (Pos('http://127.0.0.1', Lowercase(V)) = 1)) then begin MsgBox('Base URL phải là HTTPS hoặc localhost development hợp lệ.', mbError, MB_OK); Result := False; end;
  end;
end;
procedure CurStepChanged(CurStep: TSetupStep);
var ConfigDir, Json: String;
begin
  if CurStep = ssPostInstall then begin
    ConfigDir := ExpandConstant('{localappdata}\FlowDocker\EOfficeAgent'); ForceDirectories(ConfigDir);
    Json := '{"trustedOrigins":["' + Trim(OriginPage.Values[0]) + '"],"defaultOrigin":"' + Trim(OriginPage.Values[0]) + '","startWithWindows":false}'; SaveStringToFile(ConfigDir + '\config.json', Json, False);
  end;
end;
