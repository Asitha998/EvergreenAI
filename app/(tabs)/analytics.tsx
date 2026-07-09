import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, SafeAreaView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { apiCall } from '@/utils/api';

type HistoryPoint = {
  id: number;
  timestamp: string;
  temperature: number;
  humidity: number;
  ph_value: number;
  light_lux: number;
};

type Range = '24h' | '7d' | '30d';

const RANGE_TO_LIMIT: Record<Range, number> = {
  '24h': 24,
  '7d': 84,
  '30d': 200,
};

function average(values: number[]): number {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function MiniBarChart({ title, color, values }: { title: string; color: string; values: number[] }) {
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme ?? 'light'];
  const max = Math.max(...values, 1);

  return (
    <View style={[styles.chartCard, { backgroundColor: theme.card }]}>
      <Text style={[styles.chartTitle, { color: theme.text }]}>{title}</Text>
      <View style={styles.chartContainer}>
        {values.map((value, index) => (
          <View key={index} style={styles.barContainer}>
            <View style={[styles.bar, { height: `${Math.max((value / max) * 100, 2)}%`, backgroundColor: color }]} />
          </View>
        ))}
      </View>
    </View>
  );
}

export default function AnalyticsScreen() {
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme ?? 'light'];
  const [range, setRange] = useState<Range>('24h');
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchHistory(range);
  }, [range]);

  const fetchHistory = async (selected: Range) => {
    setLoading(true);
    try {
      const response = await apiCall(`/api/history?limit=${RANGE_TO_LIMIT[selected]}`);
      setHistory(Array.isArray(response) ? response : []);
    } catch {
      console.log('Failed to fetch analytics history');
      setHistory([]);
    } finally {
      setLoading(false);
    }
  };

  const latestHistory = useMemo(() => [...history].reverse().slice(-14), [history]);

  const temperatureValues = latestHistory.map((point) => point.temperature ?? 0);
  const phValues = latestHistory.map((point) => point.ph_value ?? 0);
  const lightValues = latestHistory.map((point) => point.light_lux ?? 0);
  const humidityValues = latestHistory.map((point) => point.humidity ?? 0);

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <Text style={[styles.headerTitle, { color: theme.text }]}>Analytics</Text>
        </View>

        <View style={styles.filtersContainer}>
          {(['24h', '7d', '30d'] as Range[]).map((item) => {
            const selected = item === range;
            return (
              <TouchableOpacity
                key={item}
                style={[styles.filterButton, { backgroundColor: selected ? theme.primary : theme.card }]}
                onPress={() => setRange(item)}
              >
                <Text style={[styles.filterText, { color: selected ? '#fff' : theme.text }]}>{item}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {loading ? (
          <ActivityIndicator size="large" color={theme.primary} />
        ) : history.length === 0 ? (
          <Text style={[styles.emptyText, { color: theme.icon }]}>No telemetry history available yet.</Text>
        ) : (
          <>
            <View style={[styles.summaryCard, { backgroundColor: theme.card }]}>
              <Text style={[styles.summaryTitle, { color: theme.text }]}>Averages</Text>
              <Text style={[styles.summaryLine, { color: theme.icon }]}>Temperature: {average(temperatureValues).toFixed(1)}°C</Text>
              <Text style={[styles.summaryLine, { color: theme.icon }]}>Humidity: {average(humidityValues).toFixed(1)}%</Text>
              <Text style={[styles.summaryLine, { color: theme.icon }]}>pH: {average(phValues).toFixed(2)}</Text>
              <Text style={[styles.summaryLine, { color: theme.icon }]}>Light: {average(lightValues).toFixed(0)} lux</Text>
            </View>

            <MiniBarChart title="Temperature (°C)" color={theme.primary} values={temperatureValues} />
            <MiniBarChart title="pH Level" color={theme.secondary} values={phValues} />
            <MiniBarChart title="Light (lux)" color={theme.warning} values={lightValues} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  container: {
    paddingVertical: 16,
  },
  header: {
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: 'bold',
  },
  filtersContainer: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  filterButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    marginRight: 8,
  },
  filterText: {
    fontWeight: '600',
  },
  summaryCard: {
    padding: 16,
    borderRadius: 16,
    marginHorizontal: 16,
    marginBottom: 12,
  },
  summaryTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  summaryLine: {
    fontSize: 14,
    marginBottom: 2,
  },
  chartCard: {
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
  chartTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 16,
  },
  chartContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 150,
  },
  barContainer: {
    alignItems: 'center',
    flex: 1,
    marginHorizontal: 1,
  },
  bar: {
    width: '70%',
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    minHeight: 2,
  },
  emptyText: {
    textAlign: 'center',
    fontSize: 14,
    paddingHorizontal: 16,
    marginTop: 24,
  },
});
