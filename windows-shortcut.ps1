# Xbox Library × Metacritic: creates a desktop and Start menu shortcut that opens the app in its own window.
# Run it through "Create-Desktop-Shortcut.bat" next to this file (double-click), not directly.
$ErrorActionPreference = 'Stop'
$tr = ((Get-UICulture).TwoLetterISOLanguageName -eq 'tr')
function Tx($tr_text, $en_text) { if ($tr) { $tr_text } else { $en_text } }
$folder = $PSScriptRoot.TrimEnd('\')

# 1) Find Chrome
$candidates = @(
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
)
$chrome = $candidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $chrome) { Write-Host (Tx 'Chrome bulunamadı. Kısayol oluşturulamadı.' 'Chrome was not found. No shortcut was created.') -ForegroundColor Red; exit 1 }

# 2) Find the extension ID and the Chrome profile it is installed in (the extension loaded from this folder)
$id = $null; $profileDir = $null
$userData = Join-Path $env:LOCALAPPDATA 'Google\Chrome\User Data'
if (Test-Path $userData) {
  $profiles = Get-ChildItem $userData -Directory | Where-Object { $_.Name -eq 'Default' -or $_.Name -like 'Profile *' }
  foreach ($p in $profiles) {
    foreach ($file in @('Secure Preferences', 'Preferences')) {
      $path = Join-Path $p.FullName $file
      if (-not (Test-Path $path)) { continue }
      try {
        $json = Get-Content $path -Raw -Encoding UTF8 | ConvertFrom-Json
        $settings = $json.extensions.settings
        if (-not $settings) { continue }
        foreach ($e in $settings.PSObject.Properties) {
          $ep = $e.Value.path
          if ($ep -and ([IO.Path]::GetFullPath($ep).TrimEnd('\') -ieq $folder)) { $id = $e.Name; $profileDir = $p.Name; break }
        }
      } catch { }
      if ($id) { break }
    }
    if ($id) { break }
  }
}
if (-not $id) {
  Write-Host (Tx 'Bu klasörden yüklenmiş eklenti otomatik bulunamadı.' "Couldn't find the extension loaded from this folder automatically.") -ForegroundColor Yellow
  Write-Host (Tx 'chrome://extensions sayfasında eklentinin altında yazan kimliği (ID) kopyalayıp buraya yapıştırın:' 'Copy the ID shown under the extension on chrome://extensions and paste it here:')
  $id = (Read-Host 'ID').Trim()
  if ($id -notmatch '^[a-p]{32}$') { Write-Host (Tx 'Geçersiz kimlik.' 'Invalid ID.') -ForegroundColor Red; exit 1 }
}

# 3) Create the shortcuts
$arguments = "--app=chrome-extension://$id/app.html"
if ($profileDir) { $arguments = "--profile-directory=`"$profileDir`" " + $arguments }
$icon = Join-Path $folder 'icons\app.ico'
$name = (Tx "Xbox K$([char]0x00FC)t$([char]0x00FC)phanem" 'Xbox Library') + '.lnk'
$targets = @(
  (Join-Path ([Environment]::GetFolderPath('Desktop')) $name),
  (Join-Path ([Environment]::GetFolderPath('Programs')) $name)
)
$sh = New-Object -ComObject WScript.Shell
foreach ($t in $targets) {
  $k = $sh.CreateShortcut($t)
  $k.TargetPath = $chrome
  $k.Arguments = $arguments
  $k.WorkingDirectory = Split-Path $chrome
  $k.Description = 'Xbox Library x Metacritic'
  if (Test-Path $icon) { $k.IconLocation = "$icon,0" }
  $k.Save()
}
Write-Host ''
Write-Host (Tx "Kısayol oluşturuldu: masaüstünde ve Başlat menüsünde." 'Shortcut created on your desktop and in the Start menu.') -ForegroundColor Green
if ($profileDir) { Write-Host ((Tx 'Chrome profili: ' 'Chrome profile: ') + $profileDir) }
Write-Host (Tx 'Görev çubuğuna sabitlemek için: uygulamayı kısayoldan açın, görev çubuğundaki simgeye sağ tıklayıp "Görev çubuğuna sabitle"yi seçin.' 'To pin it to the taskbar: open the app from the shortcut, right-click its taskbar icon and choose "Pin to taskbar".')
