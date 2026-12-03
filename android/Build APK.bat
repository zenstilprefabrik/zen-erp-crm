@echo off
setlocal
cd /d "%~dp0"
set "ROOT=%~dp0.."
if exist "%ROOT%\.android-build\jdk\bin\java.exe" set "JAVA_HOME=%ROOT%\.android-build\jdk"
if exist "%ROOT%\.android-build\android-sdk\platforms\android-36\android.jar" set "ANDROID_HOME=%ROOT%\.android-build\android-sdk"
if not defined ANDROID_HOME if defined ANDROID_SDK_ROOT set "ANDROID_HOME=%ANDROID_SDK_ROOT%"
if not defined ANDROID_HOME if defined LOCALAPPDATA if exist "%LOCALAPPDATA%\Android\Sdk\platforms\android-36\android.jar" set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
if not defined JAVA_HOME (
  echo JDK 17 veya uzeri bulunamadi. Android Studio kurun ya da JAVA_HOME ayarlayin.
  pause
  exit /b 1
)
if not exist "%ANDROID_HOME%\platforms\android-36\android.jar" (
  echo Android SDK 36 bulunamadi. android\README.md dosyasindaki kurulum adimlarini izleyin.
  pause
  exit /b 1
)
call "%~dp0gradlew.bat" --no-daemon :app:assembleDebug
if errorlevel 1 (
  echo APK derlenemedi. Bu penceredeki aciklamayi kontrol edin.
  pause
  exit /b 1
)
copy /Y "%~dp0app\build\outputs\apk\debug\app-debug.apk" "%~dp0e-erp-Arama-Takibi.apk" >nul
echo APK hazir: %~dp0e-erp-Arama-Takibi.apk
pause
