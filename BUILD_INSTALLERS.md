# Como gerar e baixar o `.exe` (Windows) e `.apk` (Android)

Os arquivos de empacotamento já estão prontos no projeto:
- **Windows (`.exe`)**: `electron/main.cjs`, `electron/preload.cjs` e `electron-builder.json`
- **Android (`.apk`)**: `capacitor.config.json`
- **Build automático na nuvem**: `.github/workflows/build-installers.yml`

## Opção 1 — Mais rápida (GitHub Actions, sem instalar nada no PC)

1. Sincronize/envie este projeto para um repositório no **GitHub**.
2. Abra a aba **Actions** no repositório do GitHub.
3. Clique no workflow **Build Installers (.exe & .apk)** (ele inicia automaticamente no push para `main`, ou clique em **Run workflow**).
4. Ao finalizar, role até **Artifacts** e baixe:
   - `PixelFlow-Workbench-Windows-EXE` (instalador NSIS + versão portátil `.exe`)
   - `PixelFlow-Workbench-Android-APK` (`app-debug.apk`)

## Opção 2 — Compilar localmente

### Windows (`.exe`)
```bash
npm install --legacy-peer-deps
npm run build
npm install --save-dev --legacy-peer-deps electron electron-builder
npx electron-builder --config electron-builder.json --win --publish never
```
Os executáveis serão gerados na pasta `release/`.

### Android (`.apk`)
Requer **JDK 21** e **Android SDK / Android Studio** instalados:
```bash
npm install --legacy-peer-deps
npm run build
npm install --save --legacy-peer-deps @capacitor/core @capacitor/cli @capacitor/android
npx cap add android
npx cap sync android
chmod +x android/gradlew
cd android && ./gradlew assembleDebug --no-daemon
```
O APK será gerado em `android/app/build/outputs/apk/debug/app-debug.apk`.
