@echo off
setlocal
for /d %%P in ("%LOCALAPPDATA%\Programs\Python\Python3*" "%ProgramFiles%\Python3*") do (
  if exist "%%~fP\pythonw.exe" (
    start "" "%%~fP\pythonw.exe" "%~dp0workbench.py"
    exit /b 0
  )
)
if exist "%LOCALAPPDATA%\Programs\Python\Launcher\pyw.exe" (
  start "" "%LOCALAPPDATA%\Programs\Python\Launcher\pyw.exe" -3 "%~dp0workbench.py"
  exit /b 0
)
where pythonw.exe >nul 2>nul
if not errorlevel 1 (
  start "" pythonw.exe "%~dp0workbench.py"
  exit /b 0
)
where pyw.exe >nul 2>nul
if not errorlevel 1 (
  start "" pyw.exe -3 "%~dp0workbench.py"
  exit /b 0
)
echo Python 3 for Windows could not be found on this computer.
pause
exit /b 1
