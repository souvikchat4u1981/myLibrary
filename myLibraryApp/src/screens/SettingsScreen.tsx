import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import appConfig from '../../app.json';
import { DB_CONFIG } from '../config/dbConfig';
import { useTheme } from '../context/ThemeContext';
import { GlossyHeroBanner } from '../components/GlassSurface';
import { THEME_COLORS } from '../theme/colors';
import { clearAllData } from '../db/database';
import {
  BackupCancelledError,
  BackupControl,
  createDatabaseJsonBackup,
  createFullBackupZip,
  restoreBackupArchive,
} from '../utils/backupArchive';
import {
  bulkImportMediaFolder,
  ImportControl,
  importImagesFromGitHub,
  ImportResult,
} from '../utils/mediaPaths';
import { importPostgresSqlDump } from '../utils/pgSqlImport';
import {
  clearCloudBookCache,
  extractGoogleDriveFolderId,
  getCloudFolderUrls,
  getSupabaseConfig,
  saveCloudFolderUrls,
  saveSupabaseConfig,
} from '../utils/cloudFileService';
import {
  CalendarCoverDisplay,
  getCalendarCoverDisplay,
  setCalendarCoverDisplay,
} from '../services/readingLogService';

export function SettingsScreen() {
  const { theme, isDark, toggleTheme, colorKey, setColorKey } = useTheme();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [backupProgressMode, setBackupProgressMode] = useState<'export' | 'restore' | null>(null);
  const [canCancelImport, setCanCancelImport] = useState(false);
  const importControlRef = useRef<ImportControl>({ cancelled: false });
  const backupControlRef = useRef<BackupControl>({ cancelled: false });
  const [includeSoftCopiesInBackup, setIncludeSoftCopiesInBackup] = useState(false);

  const [ghModalOpen, setGhModalOpen] = useState(false);
  const [ghKind, setGhKind] = useState<'bookImages' | 'authorImage' | 'epubs'>('bookImages');
  const [ghRepo, setGhRepo] = useState('');
  const [ghPath, setGhPath] = useState('libraryui/public/assets/bookImages');
  const [ghBranch, setGhBranch] = useState('main');
  const [sqlModalOpen, setSqlModalOpen] = useState(false);
  const [sqlDriveUrl, setSqlDriveUrl] = useState('');
  const [supaModalOpen, setSupaModalOpen] = useState(false);
  const [supaUrl, setSupaUrl] = useState('');
  const [supaKey, setSupaKey] = useState('');
  const [supaBucket, setSupaBucket] = useState('books');
  const [supaConfigured, setSupaConfigured] = useState(false);
  const [driveFolderModalOpen, setDriveFolderModalOpen] = useState(false);
  const [driveFolderUrls, setDriveFolderUrls] = useState<string[]>([]);
  const [newDriveFolderUrl, setNewDriveFolderUrl] = useState('');
  const [calendarCoverMode, setCalendarCoverMode] = useState<CalendarCoverDisplay>('both');

  useEffect(() => {
    getSupabaseConfig().then((cfg) => {
      if (cfg) {
        setSupaUrl(cfg.url);
        setSupaKey(cfg.key);
        setSupaBucket(cfg.bucket);
        setSupaConfigured(true);
      }
    });
    getCloudFolderUrls().then(setDriveFolderUrls);
    getCalendarCoverDisplay().then(setCalendarCoverMode);
  }, []);

  const handleExportBackup = async () => {
    try {
      setBusy(true);
      setBackupProgressMode('export');
      backupControlRef.current = { cancelled: false };
      const { uri, imageCount, softCopyCount } = await createFullBackupZip(
        includeSoftCopiesInBackup,
        setProgressText,
        backupControlRef.current
      );
      setBackupProgressMode(null);
      await Sharing.shareAsync(uri, {
        mimeType: 'application/zip',
        dialogTitle: 'Export Full Library Backup (.zip)',
      });
      Alert.alert(
        'Backup Ready',
        `Exported database + ${imageCount} images${softCopyCount > 0 ? ` + ${softCopyCount} soft copies` : ''}.`
      );
    } catch (e: any) {
      if (e instanceof BackupCancelledError) {
        Alert.alert('Cancelled', 'Backup export was cancelled.');
      } else {
        Alert.alert('Backup Error', e?.message ?? 'Failed to export backup.');
      }
    } finally {
      setBackupProgressMode(null);
      setBusy(false);
      setProgressText('');
    }
  };

  const handleExportJsonBackup = async () => {
    try {
      setBusy(true);
      setBackupProgressMode('export');
      const { uri } = await createDatabaseJsonBackup(setProgressText);
      setBackupProgressMode(null);
      await Sharing.shareAsync(uri, {
        mimeType: 'application/json',
        dialogTitle: 'Export Database Backup (.json)',
      });
      Alert.alert('Backup Ready', 'Exported database (.json) successfully.');
    } catch (e: any) {
      Alert.alert('Backup Error', e?.message ?? 'Failed to export database.');
    } finally {
      setBackupProgressMode(null);
      setBusy(false);
      setProgressText('');
    }
  };

  const handleRestoreBackup = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/zip', 'application/json', '*/*'],
        copyToCacheDirectory: false,
      });
      if (res.canceled || !res.assets?.length) return;
      setBusy(true);
      setBackupProgressMode('restore');
      backupControlRef.current = { cancelled: false };
      const asset = res.assets[0];
      const { restoredImages, restoredBooks } = await restoreBackupArchive(
        asset.uri,
        asset.name,
        setProgressText,
        backupControlRef.current
      );
      Alert.alert(
        'Restored',
        `Database restored${restoredImages > 0 ? `, ${restoredImages} images` : ''}${restoredBooks > 0 ? `, ${restoredBooks} soft copies` : ''}.`
      );
    } catch (e: any) {
      if (e instanceof BackupCancelledError) {
        Alert.alert('Cancelled', 'Backup restore was cancelled.');
      } else {
        Alert.alert('Restore Error', e?.message ?? 'Invalid backup file.');
      }
    } finally {
      setBackupProgressMode(null);
      setBusy(false);
      setProgressText('');
    }
  };

  const handleImportSqlFromPicker = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: false,
      });
      if (res.canceled || !res.assets?.length) return;
      const asset = res.assets[0];
      setSqlModalOpen(false);
      setBusy(true);
      setProgressText(`Importing ${asset.name}...`);
      const counts = await importPostgresSqlDump(asset.uri, false);
      Alert.alert(
        'SQL Import Complete',
        `Imported ${counts.books} books, ${counts.shelves} shelves, ${counts.borrows} borrows, ${counts.logs} reading logs.`
      );
    } catch (e: any) {
      Alert.alert('SQL Import Error', e?.message ?? 'Could not parse .sql file.');
    } finally {
      setBusy(false);
      setProgressText('');
    }
  };

  const handleImportSqlFromDriveLink = async () => {
    if (!sqlDriveUrl.trim()) {
      Alert.alert('Required', 'Paste a Google Drive share link or direct .sql URL.');
      return;
    }
    try {
      setSqlModalOpen(false);
      setBusy(true);
      setProgressText('Downloading .sql dump from Google Drive...');
      const counts = await importPostgresSqlDump(sqlDriveUrl.trim(), false);
      setSqlDriveUrl('');
      Alert.alert(
        'SQL Import Complete',
        `Imported ${counts.books} books, ${counts.shelves} shelves, ${counts.borrows} borrows, ${counts.logs} reading logs.`
      );
    } catch (e: any) {
      Alert.alert('SQL Import Error', e?.message ?? 'Make sure the Drive link is set to "Anyone with the link".');
    } finally {
      setBusy(false);
      setProgressText('');
    }
  };

  const handleClearDb = () => {
    Alert.alert('Clear Database', 'Delete all books, shelves, borrows, and logs?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear All',
        style: 'destructive',
        onPress: async () => {
          await clearAllData();
          Alert.alert('Cleared', 'Database is now empty.');
        },
      },
    ]);
  };

  const openGitHubModal = (kind: 'bookImages' | 'authorImage' | 'epubs') => {
    setGhKind(kind);
    setGhPath(
      kind === 'bookImages'
        ? 'libraryui/public/assets/bookImages'
        : kind === 'authorImage'
          ? 'libraryui/public/assets/authorImage'
          : 'libraryui/public/assets/epubs'
    );
    setGhModalOpen(true);
  };

  const formatImportAlert = (res: ImportResult, label: string) => {
    const prefix = res.cancelled ? 'Cancelled' : 'Done';
    const parts = [`${res.imported} imported`, `${res.skipped} skipped (already exists)`];
    if (res.matchedBooks > 0) parts.push(`${res.matchedBooks} matched to books`);
    Alert.alert(`${prefix} (${label})`, parts.join(', '));
  };

  const runGitHubImport = async () => {
    if (!ghRepo.trim()) {
      Alert.alert('Required', 'Enter GitHub repo (e.g. username/myLibrary) or full folder URL.');
      return;
    }
    try {
      setBusy(true);
      setCanCancelImport(true);
      importControlRef.current = { cancelled: false };
      setGhModalOpen(false);
      setProgressText('Fetching file list from GitHub...');
      const res = await importImagesFromGitHub(
        ghRepo,
        ghPath,
        ghKind,
        ghBranch,
        (done, total, skipped) =>
          setProgressText(
            ghKind === 'epubs'
              ? `Downloading soft copies: ${done}/${total} (${skipped} skipped)`
              : `Compressing to WebP: ${done}/${total} (${skipped} skipped)`
          ),
        importControlRef.current
      );
      formatImportAlert(res, ghKind);
    } catch (e: any) {
      Alert.alert('GitHub Import Error', e?.message ?? 'Failed to import from GitHub.');
    } finally {
      setBusy(false);
      setCanCancelImport(false);
      setProgressText('');
    }
  };

  const runFolderImport = async (kind: 'bookImages' | 'authorImage' | 'epubs') => {
    try {
      setBusy(true);
      setCanCancelImport(true);
      importControlRef.current = { cancelled: false };
      const res = await bulkImportMediaFolder(
        kind,
        (d, t, skipped) =>
          setProgressText(`Importing ${kind}: ${d}/${t} (${skipped} skipped)`),
        importControlRef.current
      );
      formatImportAlert(res, kind);
    } catch (e: any) {
      Alert.alert('Import Error', e?.message ?? 'Failed');
    } finally {
      setBusy(false);
      setCanCancelImport(false);
      setProgressText('');
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      <GlossyHeroBanner style={[styles.heroBanner, { paddingTop: 14 + insets.top, height: 130 + insets.top }]}>
        <Text style={styles.heroTitle}>Settings</Text>
        <Text style={styles.heroSub}>Media imports, WebP compression, backup & SQL dump</Text>
      </GlossyHeroBanner>
      <ScrollView
        style={[styles.container, { marginTop: -48, zIndex: 2 }]}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 120 + insets.bottom }}
      >
      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <View style={styles.row}>
          <View>
            <Text style={[styles.title, { color: theme.text }]}>Dark Mode</Text>
            <Text style={[styles.sub, { color: theme.textMuted }]}>Switch app appearance</Text>
          </View>
          <Switch value={isDark} onValueChange={toggleTheme} />
        </View>

        <View style={{ marginTop: 14, paddingTop: 12, borderTopWidth: 0.5, borderColor: theme.border }}>
          <Text style={[styles.title, { color: theme.text, marginBottom: 8 }]}>Theme Color</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {THEME_COLORS.map((c) => {
              const active = colorKey === c.key;
              return (
                <TouchableOpacity
                  key={c.key}
                  onPress={() => setColorKey(c.key)}
                  style={{ alignItems: 'center', gap: 4 }}
                >
                  <View
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 17,
                      backgroundColor: isDark ? c.primaryDark : c.primary,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderWidth: active ? 2.5 : 0,
                      borderColor: theme.text,
                    }}
                  >
                    {active ? <Ionicons name="checkmark" size={18} color="#FFF" /> : null}
                  </View>
                  <Text style={{ fontSize: 10, color: active ? theme.primary : theme.textMuted, fontWeight: active ? '700' : '500' }}>
                    {c.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={{ marginTop: 14, paddingTop: 12, borderTopWidth: 0.5, borderColor: theme.border }}>
          <Text style={[styles.title, { color: theme.text }]}>Calendar Cover Thumbnails</Text>
          <Text style={[styles.sub, { color: theme.textMuted, marginBottom: 8 }]}>
            Choose when cover pics appear on calendar dates. Tapping a date always shows all logs.
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {(
              [
                { key: 'start', label: 'Starting' },
                { key: 'complete', label: 'Completed' },
                { key: 'both', label: 'Both' },
              ] as { key: CalendarCoverDisplay; label: string }[]
            ).map((opt) => {
              const active = calendarCoverMode === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  onPress={async () => {
                    setCalendarCoverMode(opt.key);
                    await setCalendarCoverDisplay(opt.key);
                  }}
                  style={{
                    flex: 1,
                    paddingVertical: 9,
                    borderRadius: 10,
                    alignItems: 'center',
                    borderWidth: 1,
                    borderColor: active ? theme.primary : theme.border,
                    backgroundColor: active ? theme.primary : theme.cardAlt,
                  }}
                >
                  <Text
                    style={{
                      color: active ? '#FFF' : theme.text,
                      fontWeight: '700',
                      fontSize: 12,
                    }}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>

      {progressText ? (
        <View style={[styles.card, { backgroundColor: theme.primaryLight, borderColor: theme.primary }]}>
          <Text style={{ color: theme.primary, fontWeight: '700', textAlign: 'center' }}>{progressText}</Text>
          {canCancelImport ? (
            <TouchableOpacity
              onPress={() => {
                importControlRef.current.cancelled = true;
                setProgressText('Cancelling...');
              }}
              style={[styles.outlineBtn, { borderColor: theme.danger, marginTop: 10 }]}
            >
              <Ionicons name="close-circle-outline" size={18} color={theme.danger} />
              <Text style={{ color: theme.danger, fontWeight: '700' }}>Cancel Import</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <Text style={[styles.section, { color: theme.text }]}>Import Covers & Soft Copies (Auto WebP)</Text>
        <Text style={[styles.sub, { color: theme.textMuted, marginBottom: 10 }]}>
          Images imported from Phone/Google Drive folder or GitHub are automatically resized & compressed to WebP to save space.
        </Text>

        <TouchableOpacity
          disabled={busy}
          onPress={() => openGitHubModal('bookImages')}
          style={[styles.btn, { backgroundColor: theme.primary }]}
        >
          <Ionicons name="logo-github" size={18} color="#FFF" />
          <Text style={styles.btnText}>Import bookImages from GitHub</Text>
        </TouchableOpacity>

        <TouchableOpacity
          disabled={busy}
          onPress={() => openGitHubModal('authorImage')}
          style={[styles.btn, { backgroundColor: theme.primary, marginTop: 8 }]}
        >
          <Ionicons name="logo-github" size={18} color="#FFF" />
          <Text style={styles.btnText}>Import authorImage from GitHub</Text>
        </TouchableOpacity>

        <TouchableOpacity
          disabled={busy}
          onPress={() => openGitHubModal('epubs')}
          style={[styles.btn, { backgroundColor: theme.primary, marginTop: 8 }]}
        >
          <Ionicons name="logo-github" size={18} color="#FFF" />
          <Text style={styles.btnText}>Import epubs / PDFs from GitHub</Text>
        </TouchableOpacity>

        <TouchableOpacity
          disabled={busy}
          onPress={() => runFolderImport('bookImages')}
          style={[styles.outlineBtn, { borderColor: theme.primary, marginTop: 10 }]}
        >
          <Ionicons name="images-outline" size={18} color={theme.primary} />
          <Text style={{ color: theme.primary, fontWeight: '700' }}>Pick bookImages Folder (Phone / Drive)</Text>
        </TouchableOpacity>

        <TouchableOpacity
          disabled={busy}
          onPress={() => runFolderImport('authorImage')}
          style={[styles.outlineBtn, { borderColor: theme.primary, marginTop: 8 }]}
        >
          <Ionicons name="person-circle-outline" size={18} color={theme.primary} />
          <Text style={{ color: theme.primary, fontWeight: '700' }}>Pick authorImage Folder (Phone / Drive)</Text>
        </TouchableOpacity>

        <TouchableOpacity
          disabled={busy}
          onPress={() => runFolderImport('epubs')}
          style={[styles.outlineBtn, { borderColor: theme.primary, marginTop: 8 }]}
        >
          <Ionicons name="book-outline" size={18} color={theme.primary} />
          <Text style={{ color: theme.primary, fontWeight: '700' }}>Pick epubs / PDFs Folder</Text>
        </TouchableOpacity>
      </View>

      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <Text style={[styles.section, { color: theme.text }]}>Backup & Restore</Text>
        <View style={[styles.row, { marginBottom: 12 }]}>
          <View style={{ flex: 1, marginRight: 10 }}>
            <Text style={[styles.title, { color: theme.text }]}>Include EPUB / PDF in Backup</Text>
            <Text style={[styles.sub, { color: theme.textMuted }]}>
              Off by default to keep backup small
            </Text>
          </View>
          <Switch
            value={includeSoftCopiesInBackup}
            onValueChange={setIncludeSoftCopiesInBackup}
          />
        </View>
        <TouchableOpacity
          disabled={busy}
          onPress={handleExportBackup}
          style={[styles.btn, { backgroundColor: theme.primary }]}
        >
          <Ionicons name="download-outline" size={18} color="#FFF" />
          <Text style={styles.btnText}>Export Full Backup (DB + Images .zip)</Text>
        </TouchableOpacity>

        <TouchableOpacity
          disabled={busy}
          onPress={handleExportJsonBackup}
          style={[styles.outlineBtn, { borderColor: theme.primary, marginTop: 10 }]}
        >
          <Ionicons name="code-download-outline" size={18} color={theme.primary} />
          <Text style={{ color: theme.primary, fontWeight: '700' }}>Export Database Only (.json)</Text>
        </TouchableOpacity>

        <TouchableOpacity
          disabled={busy}
          onPress={handleRestoreBackup}
          style={[styles.outlineBtn, { borderColor: theme.primary, marginTop: 10 }]}
        >
          <Ionicons name="cloud-upload-outline" size={18} color={theme.primary} />
          <Text style={{ color: theme.primary, fontWeight: '700' }}>Restore Backup (.zip / .json)</Text>
        </TouchableOpacity>

        <TouchableOpacity
          disabled={busy}
          onPress={() => setSqlModalOpen(true)}
          style={[styles.outlineBtn, { borderColor: theme.primary, marginTop: 10 }]}
        >
          <Ionicons name="document-text-outline" size={18} color={theme.primary} />
          <Text style={{ color: theme.primary, fontWeight: '700' }}>Import PostgreSQL (.sql)</Text>
        </TouchableOpacity>

        <TouchableOpacity
          disabled={busy}
          onPress={handleClearDb}
          style={[styles.outlineBtn, { borderColor: theme.danger, marginTop: 10 }]}
        >
          <Ionicons name="trash-outline" size={18} color={theme.danger} />
          <Text style={{ color: theme.danger, fontWeight: '700' }}>Clear All Data</Text>
        </TouchableOpacity>
      </View>

      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <Text style={[styles.section, { color: theme.text }]}>Cloud Books Storage</Text>
        <Text style={[styles.sub, { color: theme.textMuted, marginBottom: 10 }]}>
          {supaConfigured || driveFolderUrls.length > 0
            ? `Connected: ${[
                driveFolderUrls.length > 0 ? `${driveFolderUrls.length} Drive Folder${driveFolderUrls.length > 1 ? 's' : ''}` : '',
                supaConfigured ? `Supabase (${supaBucket})` : '',
              ]
                .filter(Boolean)
                .join(' + ')}`
            : 'Save Google Drive Folder links or a Supabase Bucket once to search & read books directly.'}
        </Text>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
          <TouchableOpacity
            onPress={() => setDriveFolderModalOpen(true)}
            style={[styles.outlineBtn, { borderColor: theme.primary, flex: 1 }]}
          >
            <Ionicons name="folder-open-outline" size={16} color={theme.primary} />
            <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 12 }}>
              {driveFolderUrls.length > 0 ? `Drive Folders (${driveFolderUrls.length})` : 'Drive Folders'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setSupaModalOpen(true)}
            style={[styles.outlineBtn, { borderColor: theme.primary, flex: 1 }]}
          >
            <Ionicons name="cloud-outline" size={16} color={theme.primary} />
            <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 12 }}>
              {supaConfigured ? 'Edit Supabase' : 'Setup Supabase'}
            </Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity
          onPress={async () => {
            await clearCloudBookCache();
            Alert.alert('Cache Cleared', 'Downloaded cloud book cache cleared.');
          }}
          style={[styles.outlineBtn, { borderColor: theme.border }]}
        >
          <Text style={{ color: theme.textMuted, fontWeight: '600', fontSize: 12 }}>Clear Cloud Reader Cache</Text>
        </TouchableOpacity>
      </View>

      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <Text style={[styles.section, { color: theme.text }]}>Database Configuration</Text>
        <Text style={[styles.sub, { color: theme.textMuted }]}>
          App Version: v{appConfig.expo.version}
        </Text>
        <Text style={[styles.sub, { color: theme.textMuted, marginTop: 4 }]}>
          Build Seed Mode: {DB_CONFIG.seedMode.toUpperCase()}
        </Text>
        <Text style={[styles.sub, { color: theme.textMuted, marginTop: 4 }]}>
          Schema Version: v{DB_CONFIG.currentSchemaVersion}
        </Text>
      </View>

      <Text style={{ color: theme.textMuted, fontSize: 12, textAlign: 'center', marginTop: 4, marginBottom: 8 }}>
        My Library v{appConfig.expo.version} • Made by Souvik
      </Text>

      {/* Google Drive Folder Config Modal */}
      <Modal visible={driveFolderModalOpen} transparent animationType="fade">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.card, maxHeight: '80%' }]}>
            <Text style={[styles.section, { color: theme.text }]}>Google Drive Books Folders</Text>
            <Text style={[styles.sub, { color: theme.textMuted, marginBottom: 10 }]}>
              Add one or more shared Google Drive folder links (&quot;Anyone with the link&quot;). Search will look across all of them.
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
              <TextInput
                value={newDriveFolderUrl}
                onChangeText={setNewDriveFolderUrl}
                placeholder="https://drive.google.com/drive/folders/..."
                placeholderTextColor={theme.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                style={[styles.input, { flex: 1, color: theme.text, borderColor: theme.border }]}
              />
              <TouchableOpacity
                onPress={async () => {
                  const u = newDriveFolderUrl.trim();
                  if (!extractGoogleDriveFolderId(u)) {
                    Alert.alert('Invalid Folder Link', 'Please paste a valid Google Drive folder URL (/drive/folders/...).');
                    return;
                  }
                  const updated = Array.from(new Set([...driveFolderUrls, u]));
                  setDriveFolderUrls(updated);
                  setNewDriveFolderUrl('');
                  await saveCloudFolderUrls(updated);
                }}
                style={[styles.btn, { backgroundColor: theme.primary, paddingHorizontal: 14 }]}
              >
                <Text style={styles.btnText}>Add</Text>
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 200 }}>
              {driveFolderUrls.map((u, idx) => (
                <View
                  key={`${u}-${idx}`}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    paddingVertical: 8,
                    borderBottomWidth: 0.5,
                    borderColor: theme.border,
                  }}
                >
                  <Ionicons name="folder-outline" size={16} color={theme.primary} />
                  <Text style={{ color: theme.text, fontSize: 12, flex: 1 }} numberOfLines={1}>
                    {u}
                  </Text>
                  <TouchableOpacity
                    onPress={async () => {
                      const updated = driveFolderUrls.filter((_, i) => i !== idx);
                      setDriveFolderUrls(updated);
                      await saveCloudFolderUrls(updated);
                    }}
                  >
                    <Ionicons name="trash-outline" size={16} color={theme.danger} />
                  </TouchableOpacity>
                </View>
              ))}
              {driveFolderUrls.length === 0 ? (
                <Text style={{ color: theme.textMuted, fontSize: 12, textAlign: 'center', paddingVertical: 12 }}>
                  No Drive folders added yet.
                </Text>
              ) : null}
            </ScrollView>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 14 }}>
              <TouchableOpacity
                onPress={() => setDriveFolderModalOpen(false)}
                style={[styles.btn, { backgroundColor: theme.primary, paddingHorizontal: 18 }]}
              >
                <Text style={styles.btnText}>Done</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Supabase Storage Config Modal */}
      <Modal visible={supaModalOpen} transparent animationType="fade">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.card }]}>
            <Text style={[styles.section, { color: theme.text }]}>Supabase Storage Setup</Text>
            <Text style={[styles.sub, { color: theme.textMuted, marginBottom: 10 }]}>
              Enter your Supabase Project URL, Anon/Service Key, and Storage Bucket name.
            </Text>
            <TextInput
              value={supaUrl}
              onChangeText={setSupaUrl}
              placeholder="https://xxxx.supabase.co"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              style={[styles.input, { color: theme.text, borderColor: theme.border }]}
            />
            <TextInput
              value={supaKey}
              onChangeText={setSupaKey}
              placeholder="Supabase Anon / API Key"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              style={[styles.input, { color: theme.text, borderColor: theme.border, marginTop: 8 }]}
            />
            <TextInput
              value={supaBucket}
              onChangeText={setSupaBucket}
              placeholder="Bucket name (e.g. books)"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              style={[styles.input, { color: theme.text, borderColor: theme.border, marginTop: 8 }]}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 12, marginTop: 16 }}>
              <TouchableOpacity onPress={() => setSupaModalOpen(false)} style={{ padding: 10 }}>
                <Text style={{ color: theme.textMuted }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={async () => {
                  if (!supaUrl.trim() || !supaKey.trim() || !supaBucket.trim()) {
                    Alert.alert('Required', 'URL, Key, and Bucket name are required.');
                    return;
                  }
                  await saveSupabaseConfig({ url: supaUrl, key: supaKey, bucket: supaBucket });
                  setSupaConfigured(true);
                  setSupaModalOpen(false);
                  Alert.alert('Saved', 'Supabase Storage configured.');
                }}
                style={[styles.btn, { backgroundColor: theme.primary, paddingHorizontal: 18 }]}
              >
                <Text style={styles.btnText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* SQL Import Modal (Drive File Picker or Drive Link) */}
      <Modal visible={sqlModalOpen} transparent animationType="fade">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.card }]}>
            <Text style={[styles.section, { color: theme.text }]}>Import PostgreSQL .sql Dump</Text>
            <TouchableOpacity
              onPress={handleImportSqlFromPicker}
              style={[styles.btn, { backgroundColor: theme.primary, marginBottom: 14 }]}
            >
              <Ionicons name="folder-open-outline" size={18} color="#FFF" />
              <Text style={styles.btnText}>Pick .sql from Google Drive / Phone</Text>
            </TouchableOpacity>

            <Text style={[styles.sub, { color: theme.textMuted, marginBottom: 6 }]}>
              Or paste Google Drive Share Link (Anyone with link):
            </Text>
            <TextInput
              value={sqlDriveUrl}
              onChangeText={setSqlDriveUrl}
              placeholder="https://drive.google.com/file/d/..."
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text, borderColor: theme.border }]}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 12, marginTop: 14 }}>
              <TouchableOpacity onPress={() => setSqlModalOpen(false)} style={{ padding: 10 }}>
                <Text style={{ color: theme.textMuted }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleImportSqlFromDriveLink}
                style={[styles.btn, { backgroundColor: theme.primary, paddingHorizontal: 18 }]}
              >
                <Text style={styles.btnText}>Import Link</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* GitHub Import Modal */}
      <Modal visible={ghModalOpen} transparent animationType="fade">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.card }]}>
            <Text style={[styles.section, { color: theme.text }]}>Import {ghKind} from GitHub</Text>
            <TextInput
              value={ghRepo}
              onChangeText={setGhRepo}
              placeholder="owner/repo or full GitHub URL"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text, borderColor: theme.border }]}
            />
            <TextInput
              value={ghPath}
              onChangeText={setGhPath}
              placeholder="Folder path in repo"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text, borderColor: theme.border, marginTop: 8 }]}
            />
            <TextInput
              value={ghBranch}
              onChangeText={setGhBranch}
              placeholder="Branch (e.g. main)"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text, borderColor: theme.border, marginTop: 8 }]}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 12, marginTop: 16 }}>
              <TouchableOpacity onPress={() => setGhModalOpen(false)} style={{ padding: 10 }}>
                <Text style={{ color: theme.textMuted }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={runGitHubImport}
                style={[styles.btn, { backgroundColor: theme.primary, paddingHorizontal: 18 }]}
              >
                <Text style={styles.btnText}>Start Import</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      {/* Backup / Restore Progress Modal */}
      <Modal visible={backupProgressMode !== null} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.card, alignItems: 'center' }]}>
            <ActivityIndicator size="large" color={theme.primary} style={{ marginBottom: 12 }} />
            <Text style={[styles.section, { color: theme.text, marginBottom: 6 }]}>
              {backupProgressMode === 'export' ? 'Creating Backup...' : 'Restoring Backup...'}
            </Text>
            <Text style={{ color: theme.textMuted, fontSize: 13, textAlign: 'center', marginBottom: 12 }}>
              {progressText || 'Please wait...'}
            </Text>
            {(() => {
              const m = progressText.match(/\((\d+)\/(\d+)\)/);
              if (!m) return null;
              const done = Number(m[1]);
              const total = Math.max(1, Number(m[2]));
              const pct = Math.min(100, Math.round((done / total) * 100));
              return (
                <View style={{ width: '100%' }}>
                  <View
                    style={{
                      height: 8,
                      borderRadius: 4,
                      backgroundColor: theme.cardAlt,
                      overflow: 'hidden',
                    }}
                  >
                    <View
                      style={{
                        width: `${pct}%`,
                        height: '100%',
                        borderRadius: 4,
                        backgroundColor: theme.primary,
                      }}
                    />
                  </View>
                  <Text style={{ color: theme.primary, fontSize: 11, fontWeight: '700', textAlign: 'right', marginTop: 4 }}>
                    {pct}%
                  </Text>
                </View>
              );
            })()}
            <TouchableOpacity
              onPress={() => {
                backupControlRef.current.cancelled = true;
                setProgressText('Cancelling...');
              }}
              style={[styles.outlineBtn, { borderColor: theme.danger, marginTop: 14, width: '100%' }]}
            >
              <Ionicons name="close-circle-outline" size={18} color={theme.danger} />
              <Text style={{ color: theme.danger, fontWeight: '700' }}>
                Cancel {backupProgressMode === 'export' ? 'Backup' : 'Restore'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  heroBanner: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    borderBottomLeftRadius: 26,
    borderBottomRightRadius: 26,
    zIndex: 0,
  },
  heroTitle: { color: '#FFFFFF', fontSize: 24, fontWeight: '800' },
  heroSub: { color: 'rgba(255,255,255,0.82)', fontSize: 12, marginTop: 2 },
  card: { borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 14 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 15, fontWeight: '700' },
  sub: { fontSize: 12, marginTop: 2 },
  section: { fontSize: 15, fontWeight: '700', marginBottom: 10 },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 10,
  },
  outlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
  },
  btnText: { color: '#FFF', fontWeight: '700' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: { borderRadius: 14, padding: 18 },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10 },
});
