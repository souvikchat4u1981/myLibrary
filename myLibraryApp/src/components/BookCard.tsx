import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { ELEVATION, RADIUS, TOUCH } from '../theme/tokens';
import { ScalePressable } from './ScalePressable';
import type { Book, ReadingStatus } from '../types/library';
import { getBookCoverUri } from '../utils/mediaPaths';

interface Props {
  book: Book;
  onPress: (bookId: number) => void;
  onReadPress?: (bookId: number) => void;
  variant?: 'list' | 'grid';
}

function getStatusMeta(status: ReadingStatus | undefined, hasReadingLog: boolean, theme: any) {
  switch (status) {
    case 'reading':
      return { label: 'Reading', bg: theme.warningLight, fg: theme.warning };
    case 'completed':
      return { label: 'Completed', bg: theme.successLight, fg: theme.success };
    case 'paused':
      return { label: 'Paused', bg: theme.pausedLight, fg: theme.paused };
    case 'gave_up':
      return { label: 'Gave Up', bg: theme.dangerLight, fg: theme.danger };
    default:
      return hasReadingLog
        ? { label: 'To Read', bg: theme.cardAlt, fg: theme.textMuted }
        : null;
  }
}

export const BookCard = React.memo(function BookCard({
  book,
  onPress,
  onReadPress,
  variant = 'list',
}: Props) {
  const { theme } = useTheme();
  const [imgFailed, setImgFailed] = useState(false);
  const coverUri = getBookCoverUri(book.image);

  useEffect(() => {
    setImgFailed(false);
  }, [coverUri]);
  const hasLocalSoftCopy = Boolean(book.digital_file_uri);
  const hasCloudSoftCopy = Boolean(book.cloud_file_url);
  const hasReadableSoftCopy = hasLocalSoftCopy || hasCloudSoftCopy;
  const hasAnySoftCopy = hasReadableSoftCopy || Boolean(book.digital_file_name);
  const fileType = book.digital_file_type?.toUpperCase();

  const statusMeta = getStatusMeta(
    book.reading_status,
    Boolean(book.has_reading_log ?? book.last_reading_date),
    theme
  );
  const shelfPath = book.parent_shelf_name
    ? `${book.parent_shelf_name} › ${book.shelf_name || ''}`
    : book.shelf_name || '';

  if (variant === 'grid') {
    return (
      <ScalePressable
        onPress={() => onPress(book.book_id)}
        haptic="light"
        scaleTo={0.97}
        style={[styles.gridCard, ELEVATION.card, { backgroundColor: theme.cardAlt, borderColor: theme.border }]}
      >
        {coverUri && !imgFailed ? (
          <Image
            source={{ uri: coverUri }}
            onError={() => setImgFailed(true)}
            resizeMode="cover"
            style={styles.gridFullCover}
          />
        ) : (
          <View style={[styles.gridFullCover, { backgroundColor: theme.primaryLight, alignItems: 'center', justifyContent: 'center' }]}>
            <Ionicons name={hasLocalSoftCopy ? 'book' : 'book-outline'} size={42} color={theme.primary} />
          </View>
        )}

        {/* Top badges over cover */}
        <View style={styles.gridTopRow}>
          {statusMeta ? (
            <View style={[styles.overlayBadge, { backgroundColor: statusMeta.bg }]}>
              <Text style={[styles.badgeText, { color: statusMeta.fg }]} numberOfLines={1}>
                {statusMeta.label}
              </Text>
            </View>
          ) : (
            <View />
          )}
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {fileType ? (
              <View style={[styles.overlayBadge, { backgroundColor: 'rgba(15,23,42,0.78)' }]}>
                <Text style={[styles.badgeText, { color: '#FFF' }]}>{fileType}</Text>
              </View>
            ) : null}
            {hasReadableSoftCopy && onReadPress ? (
              <TouchableOpacity
                onPress={() => onReadPress(book.book_id)}
                hitSlop={TOUCH.hitSlop}
                style={[styles.gridReadBtn, { backgroundColor: theme.primary }]}
              >
                <Ionicons name="reader-outline" size={13} color="#FFF" />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {/* Bottom text overlay on cover with smooth gradient scrim */}
        <LinearGradient
          colors={['transparent', 'rgba(15,23,42,0.72)', 'rgba(15,23,42,0.95)']}
          locations={[0, 0.45, 1]}
          style={styles.gridBottomOverlay}
        >
          <Text style={styles.gridOverlayTitle} numberOfLines={2}>
            {book.book_name}
          </Text>
          <Text style={styles.gridOverlayAuthor} numberOfLines={1}>
            {book.author || 'Unknown Author'}
          </Text>
          {shelfPath ? (
            <Text style={styles.gridOverlayShelf} numberOfLines={1}>
              {shelfPath}
            </Text>
          ) : null}
        </LinearGradient>
      </ScalePressable>
    );
  }

  return (
    <ScalePressable
      onPress={() => onPress(book.book_id)}
      haptic="light"
      scaleTo={0.98}
      style={[styles.card, ELEVATION.card, { backgroundColor: theme.card, borderColor: theme.border }]}
    >
      <View style={styles.row}>
        {coverUri && !imgFailed ? (
          <Image
            source={{ uri: coverUri }}
            onError={() => setImgFailed(true)}
            style={[styles.avatar, { backgroundColor: theme.cardAlt }]}
          />
        ) : (
          <View style={[styles.avatar, { backgroundColor: theme.primaryLight }]}>
            <Ionicons
              name={hasLocalSoftCopy ? 'book' : 'book-outline'}
              size={22}
              color={theme.primary}
            />
          </View>
        )}
        <View style={styles.body}>
          <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>
            {book.book_name}
          </Text>
          {book.book_name_in_english ? (
            <Text style={[styles.subTitle, { color: theme.textMuted }]} numberOfLines={1}>
              {book.book_name_in_english}
            </Text>
          ) : null}
          <Text style={[styles.meta, { color: theme.textMuted }]} numberOfLines={1}>
            {book.author || 'Unknown Author'}
            {book.publication ? ` • ${book.publication}` : ''}
          </Text>
          {shelfPath ? (
            <Text style={[styles.shelfMeta, { color: theme.primary }]} numberOfLines={1}>
              {shelfPath}
            </Text>
          ) : null}

          <View style={styles.badges}>
            {statusMeta ? (
              <View style={[styles.badge, { backgroundColor: statusMeta.bg }]}>
                <Text style={[styles.badgeText, { color: statusMeta.fg }]}>
                  {statusMeta.label}
                  {book.last_reading_date && book.reading_status !== 'unread'
                    ? ` • ${book.last_reading_date.slice(0, 10)}`
                    : ''}
                </Text>
              </View>
            ) : null}

            {fileType ? (
              <View
                style={[
                  styles.badge,
                  { backgroundColor: hasLocalSoftCopy ? theme.primaryLight : theme.cardAlt },
                ]}
              >
                <Text
                  style={[
                    styles.badgeText,
                    { color: hasLocalSoftCopy ? theme.primary : theme.textMuted },
                  ]}
                >
                  {fileType}{' '}
                  {hasLocalSoftCopy ? '• Offline' : hasCloudSoftCopy ? '• Cloud' : '• Web'}
                </Text>
              </View>
            ) : hasAnySoftCopy ? (
              <View style={[styles.badge, { backgroundColor: theme.cardAlt }]}>
                <Text style={[styles.badgeText, { color: theme.textMuted }]}>Soft Copy</Text>
              </View>
            ) : null}

            {book.is_borrowed ? (
              <View style={[styles.badge, { backgroundColor: theme.dangerLight }]}>
                <Text style={[styles.badgeText, { color: theme.danger }]}>Borrowed</Text>
              </View>
            ) : null}

            {book.genere ? (
              <View style={[styles.badge, { backgroundColor: theme.cardAlt }]}>
                <Text style={[styles.badgeText, { color: theme.textMuted }]}>{book.genere}</Text>
              </View>
            ) : null}
          </View>
        </View>

        {hasReadableSoftCopy && onReadPress ? (
          <TouchableOpacity
            onPress={() => onReadPress(book.book_id)}
            hitSlop={TOUCH.hitSlop}
            style={[styles.readBtn, { backgroundColor: theme.primary }]}
          >
            <Ionicons name="reader-outline" size={18} color="#FFFFFF" />
          </TouchableOpacity>
        ) : null}
      </View>
    </ScalePressable>
  );
});

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: 12,
    marginHorizontal: 14,
    marginBottom: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 46,
    height: 62,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
  },
  subTitle: {
    fontSize: 12,
    marginTop: 1,
  },
  meta: {
    fontSize: 12,
    marginTop: 2,
  },
  shelfMeta: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  readBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridCard: {
    flex: 1,
    height: 235,
    borderWidth: 1,
    borderRadius: 12,
    marginBottom: 10,
    overflow: 'hidden',
    position: 'relative',
  },
  gridFullCover: {
    width: '100%',
    height: '100%',
  },
  gridTopRow: {
    position: 'absolute',
    top: 8,
    left: 8,
    right: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  overlayBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  gridReadBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridBottomOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    paddingHorizontal: 9,
    paddingVertical: 8,
  },
  gridOverlayTitle: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  gridOverlayAuthor: {
    color: '#E2E8F0',
    fontSize: 11,
    marginTop: 1,
  },
  gridOverlayShelf: {
    color: '#A5B4FC',
    fontSize: 10,
    fontWeight: '600',
    marginTop: 2,
  },
});
