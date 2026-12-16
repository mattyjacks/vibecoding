$ErrorActionPreference='Continue'
Set-Location 'C:\GitHub5\vibecoding'
git add -A
$staged = git diff --cached --name-only
if ($staged) {
  $ts = Get-Date -Format 'yyyy-MM-dd HH:mm ET'
  git commit -m "Valley auto-update vibecoding $ts"
  git push origin main
  Write-Output "PUSHED $ts"
} else { Write-Output "NO_CHANGES" }
