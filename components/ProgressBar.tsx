import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

type ProgressBarProps = {
  progress: number; // 0 to 100
  label?: string;
  statusText?: string;
};

export default function ProgressBar({ progress, label, statusText }: ProgressBarProps) {
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme ?? 'light'];

  const getProgressColor = () => {
    if (progress >= 80) return theme.primary;
    if (progress >= 50) return theme.warning;
    return theme.danger;
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.card }]}>
      <View style={styles.header}>
        {label && <Text style={[styles.label, { color: theme.text }]}>{label}: {progress}%</Text>}
        {statusText && <Text style={[styles.statusText, { color: getProgressColor() }]}>{statusText}</Text>}
      </View>
      <View style={[styles.track, { backgroundColor: theme.background }]}>
        <View
          style={[
            styles.fill,
            { width: `${progress}%`, backgroundColor: getProgressColor() },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    borderRadius: 16,
    marginHorizontal: 16,
    marginVertical: 8,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  label: {
    fontSize: 16,
    fontWeight: 'bold',
  },
  statusText: {
    fontSize: 14,
    fontWeight: '600',
  },
  track: {
    height: 12,
    borderRadius: 6,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 6,
  },
});
