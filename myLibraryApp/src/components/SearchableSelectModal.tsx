import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { ELEVATION, TOUCH } from '../theme/tokens';
import { ScalePressable } from './ScalePressable';

export interface SelectOption {
  label: string;
  category?: string;
  description?: string;
}

interface Props {
  visible: boolean;
  title: string;
  value: string;
  options: SelectOption[];
  categories?: string[];
  searchPlaceholder?: string;
  onSelect: (value: string) => void;
  onAddNew?: (value: string) => void;
  onClose: () => void;
}

export function SearchableSelectModal({
  visible,
  title,
  value,
  options,
  categories,
  searchPlaceholder = 'Search or type to add...',
  onSelect,
  onAddNew,
  onClose,
}: Props) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  useEffect(() => {
    if (visible) {
      setQuery('');
      setSelectedCategory('All');
    }
  }, [visible]);

  const trimmed = query.trim();

  const filtered = useMemo(() => {
    const q = trimmed.toLowerCase();
    return options.filter((opt) => {
      if (selectedCategory !== 'All' && opt.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        opt.label.toLowerCase().includes(q) ||
        (opt.category ?? '').toLowerCase().includes(q) ||
        (opt.description ?? '').toLowerCase().includes(q)
      );
    });
  }, [options, selectedCategory, trimmed]);

  const exactExists = useMemo(() => {
    if (!trimmed) return true;
    const lower = trimmed.toLowerCase();
    return options.some((o) => o.label.trim().toLowerCase() === lower);
  }, [options, trimmed]);

  const handleCreateInline = () => {
    if (!trimmed) return;
    onAddNew?.(trimmed);
    onSelect(trimmed);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View
        style={[
          styles.container,
          {
            backgroundColor: theme.bg,
            paddingTop: 16 + insets.top,
            paddingBottom: 16 + insets.bottom,
          },
        ]}
      >
        <View style={styles.header}>
          <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
          <TouchableOpacity onPress={onClose} hitSlop={TOUCH.hitSlop}>
            <Ionicons name="close" size={24} color={theme.text} />
          </TouchableOpacity>
        </View>

        <View
          style={[
            styles.searchBox,
            { backgroundColor: theme.card, borderColor: theme.border },
          ]}
        >
          <Ionicons name="search" size={18} color={theme.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={searchPlaceholder}
            placeholderTextColor={theme.textMuted}
            style={[styles.searchInput, { color: theme.text }]}
            autoCorrect={false}
          />
          {query.length > 0 ? (
            <TouchableOpacity onPress={() => setQuery('')}>
              <Ionicons name="close-circle" size={18} color={theme.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>

        {categories && categories.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ flexGrow: 0, marginBottom: 10 }}
            contentContainerStyle={{ gap: 6, paddingVertical: 2 }}
          >
            {['All', ...categories].map((cat) => {
              const active = selectedCategory === cat;
              return (
                <TouchableOpacity
                  key={cat}
                  onPress={() => setSelectedCategory(cat)}
                  style={[
                    styles.catChip,
                    {
                      backgroundColor: active ? theme.primary : theme.card,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: active ? '#FFF' : theme.text,
                      fontSize: 12,
                      fontWeight: '600',
                    }}
                  >
                    {cat}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        ) : null}

        {!exactExists && trimmed.length > 0 ? (
          <TouchableOpacity
            onPress={handleCreateInline}
            style={[
              styles.addNewBtn,
              { backgroundColor: theme.primaryLight, borderColor: theme.primary },
            ]}
          >
            <Ionicons name="add-circle" size={20} color={theme.primary} />
            <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 14, flex: 1 }}>
              Add &quot;{trimmed}&quot;
            </Text>
            <Text style={{ color: theme.primary, fontSize: 11, fontWeight: '600' }}>New</Text>
          </TouchableOpacity>
        ) : null}

        <FlatList
          data={filtered}
          keyExtractor={(item, idx) => `${item.label}-${idx}`}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const isSelected = value.trim().toLowerCase() === item.label.trim().toLowerCase();
            return (
              <ScalePressable
                haptic="light"
                onPress={() => {
                  onSelect(item.label);
                  onClose();
                }}
                style={[
                  styles.optionRow,
                  ELEVATION.card,
                  {
                    backgroundColor: isSelected ? theme.primaryLight : theme.card,
                    borderColor: isSelected ? theme.primary : theme.border,
                  },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <Text
                      style={{
                        color: isSelected ? theme.primary : theme.text,
                        fontWeight: '700',
                        fontSize: 14,
                      }}
                    >
                      {item.label}
                    </Text>
                    {item.category ? (
                      <View
                        style={[
                          styles.badge,
                          { backgroundColor: theme.cardAlt, borderColor: theme.border },
                        ]}
                      >
                        <Text style={{ color: theme.textMuted, fontSize: 10, fontWeight: '600' }}>
                          {item.category}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  {item.description ? (
                    <Text
                      style={{ color: theme.textMuted, fontSize: 12, marginTop: 3 }}
                      numberOfLines={2}
                    >
                      {item.description}
                    </Text>
                  ) : null}
                </View>
                {isSelected ? (
                  <Ionicons name="checkmark-circle" size={20} color={theme.primary} />
                ) : null}
              </ScalePressable>
            );
          }}
          ListEmptyComponent={
            <Text style={{ color: theme.textMuted, textAlign: 'center', marginTop: 32 }}>
              {trimmed
                ? 'No matching items. Tap "Add" above to use it.'
                : 'No options yet. Type above to add one.'}
            </Text>
          }
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 16 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  title: { fontSize: 18, fontWeight: '700' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 10,
  },
  searchInput: { flex: 1, fontSize: 14, paddingVertical: 2 },
  catChip: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  addNewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    marginBottom: 10,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },
  badge: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
});
