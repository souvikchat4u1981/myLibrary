import React, { createContext, useContext, useEffect, useState } from 'react';
import { useColorScheme } from 'react-native';
import { getDatabase } from '../db/database';
import { AppTheme, buildTheme, lightTheme, ThemeColorKey } from '../theme/colors';

interface ThemeContextValue {
  theme: AppTheme;
  isDark: boolean;
  colorKey: ThemeColorKey;
  toggleTheme: () => void;
  setColorKey: (key: ThemeColorKey) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: lightTheme,
  isDark: false,
  colorKey: 'indigo',
  toggleTheme: () => {},
  setColorKey: () => {},
});

async function saveConfigPref(name: string, value: string) {
  try {
    const db = await getDatabase();
    const existing = await db.getFirstAsync<{ config_id: number }>(
      'SELECT config_id FROM configurations WHERE config_name = ? LIMIT 1',
      [name]
    );
    if (existing) {
      await db.runAsync('UPDATE configurations SET config_value = ? WHERE config_id = ?', [
        value,
        existing.config_id,
      ]);
    } else {
      await db.runAsync('INSERT INTO configurations (config_name, config_value) VALUES (?, ?)', [
        name,
        value,
      ]);
    }
  } catch {
    // Ignore DB errors during early boot
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [overrideDark, setOverrideDark] = useState<boolean | null>(null);
  const [colorKey, setColorKeyState] = useState<ThemeColorKey>('indigo');

  useEffect(() => {
    (async () => {
      try {
        const db = await getDatabase();
        const rows = await db.getAllAsync<{ config_name: string; config_value: string }>(
          "SELECT config_name, config_value FROM configurations WHERE config_name IN ('app_dark_mode', 'app_theme_color')"
        );
        for (const r of rows) {
          if (r.config_name === 'app_dark_mode') {
            setOverrideDark(r.config_value === 'true');
          } else if (r.config_name === 'app_theme_color') {
            setColorKeyState(r.config_value as ThemeColorKey);
          }
        }
      } catch {
        // Use defaults
      }
    })();
  }, []);

  const isDark = overrideDark ?? systemScheme === 'dark';
  const theme = buildTheme(colorKey, isDark);

  const toggleTheme = () => {
    const next = !isDark;
    setOverrideDark(next);
    saveConfigPref('app_dark_mode', String(next));
  };

  const setColorKey = (key: ThemeColorKey) => {
    setColorKeyState(key);
    saveConfigPref('app_theme_color', key);
  };

  return (
    <ThemeContext.Provider value={{ theme, isDark, colorKey, toggleTheme, setColorKey }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
