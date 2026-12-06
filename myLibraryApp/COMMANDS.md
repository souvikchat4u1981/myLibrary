# MyLibrary App — Run & Build Commands (PowerShell)

All commands assume you are inside the `myLibraryApp` folder:
```powershell
cd e:\Projects\myLibrary\myLibraryApp
```

---

## 1. Initial DB Seed Configuration (`.env`)
Control whether the app starts with your existing DB data or an empty DB in `myLibraryApp\.env`:
- **Existing DB data (default):**
  ```env
  EXPO_PUBLIC_SEED_DB=existing
  ```
- **Empty / Blank initial DB** (you can later import `.sql` from Google Drive in Settings):
  ```env
  EXPO_PUBLIC_SEED_DB=empty
  ```

---

## 2. Run in Development (Expo Go)

### Using `.env` setting (with cache clear)
```powershell
npx expo start -c
```

### Quick Reload in Running Terminal
- Press **`r`** in the Expo terminal to reload the app.

### Override via Scripts
```powershell
npm run start:seeded
npm run start:empty
```

### Open Directly on Android Emulator / USB Device
```powershell
npx expo start --android
```

---

## 3. Build Android APK

### Option A: EAS Build (Cloud — No Android Studio Needed)
Install & login once:
```powershell
npm install -g eas-cli
eas login
```

Build APK with **Existing DB Data** (`preview` profile in `eas.json`):
```powershell
eas build -p android --profile preview
```

Build APK with **Empty Initial DB** (`preview-empty` profile in `eas.json`):
```powershell
eas build -p android --profile preview-empty
```

### Option B: Local Gradle Build (Requires Android SDK)
1. Set `EXPO_PUBLIC_SEED_DB` in `myLibraryApp\.env` (`existing` or `empty`).
2. Run:
```powershell
cd e:\Projects\myLibrary\myLibraryApp\android
.\gradlew assembleRelease
```

*(If you run `npx expo prebuild --platform android --clean`, keep `buildStagingDirectory file("E:/rn_cxx")` and `arguments "-DCMAKE_OBJECT_PATH_MAX=120"` in `android\app\build.gradle` to avoid Windows 260-char CMake/Ninja path limits.)*

APK output path:
`myLibraryApp\android\app\build\outputs\apk\release\app-release.apk`

---

## 4. Refresh Bundled Seed Data From a New PostgreSQL Dump
If you export a newer `.sql` dump into `Db Backup/`, update `DUMP_PATH` in `scripts/convert_pg_to_sqlite.py` and run:
```powershell
python scripts\convert_pg_to_sqlite.py
```

---

## 5. TypeScript Check
```powershell
npx tsc --noEmit
```
