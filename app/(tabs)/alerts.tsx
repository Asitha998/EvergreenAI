import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, FlatList, SafeAreaView, ActivityIndicator, Alert } from 'react-native';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import AlertItem from '../../components/AlertItem';
import { apiCall } from '@/utils/api';
import { useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';

type AlertRow = {
  id: string;
  message: string;
  timestamp: string;
  status: 'active' | 'resolved';
  type: 'warning' | 'danger';
};

function formatTimeLabel(dateStr?: string): string {
  if (!dateStr) return 'Now';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return 'Now';
  return date.toLocaleString();
}

export default function AlertsScreen() {
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme ?? 'light'];
  const [loading, setLoading] = useState(true);
  const [current, setCurrent] = useState<any>(null);
  const [thresholds, setThresholds] = useState<any>(null);

  // Track which alerts have already triggered local system notifications to avoid spamming
  const notifiedAlerts = useRef<Set<string>>(new Set());

  // Refetch alerts and settings thresholds on screen focus to prevent caching
  useFocusEffect(
    useCallback(() => {
      fetchData();
    }, [])
  );

  const fetchData = async () => {
    try {
      const [sessionData, thresholdData] = await Promise.all([
        apiCall('/api/sessions/current'),
        apiCall('/api/settings/thresholds'),
      ]);
      setCurrent(sessionData);
      setThresholds(thresholdData);
    } catch {
      console.log('Failed to fetch alerts data');
      setCurrent(null);
      setThresholds(null);
    } finally {
      setLoading(false);
    }
  };

  const checkNotificationsAndNotify = async (activeAlerts: AlertRow[]) => {
    try {
      const systemVal = await AsyncStorage.getItem('pref_system_notifications');
      // System Notification Alarms is enabled by default (null or 'true')
      const systemEnabled = systemVal === null ? true : systemVal === 'true';
      if (!systemEnabled) return;

      activeAlerts.forEach((alert) => {
        if (alert.status === 'active' && alert.id !== 'all_good') {
          if (!notifiedAlerts.current.has(alert.id)) {
            notifiedAlerts.current.add(alert.id);
            Alert.alert(
              "🚨 EverGreenAI Notification",
              alert.message,
              [{ text: "Acknowledge", style: "default" }]
            );
          }
        }
      });
    } catch (err) {
      console.log('⚠️ Error verifying notification preferences:', err);
    }
  };

  const alerts = useMemo(() => {
    const rows: AlertRow[] = [];
    const reading = current?.latest_reading;
    const prediction = current?.latest_prediction;
    const timestamp = formatTimeLabel(reading?.timestamp || prediction?.timestamp);
    const t = thresholds || {
      temp_min: 22,
      temp_max: 30,
      humidity_min: 50,
      humidity_max: 85,
      ph_min: 5.5,
      ph_max: 7.0,
      ec_min: 1.0,
      ec_max: 3.0,
    };

    if (reading) {
      if (reading.temperature > t.temp_max) rows.push({ id: 'temp_high', message: `Temperature is above safe range (>${t.temp_max}°C)`, timestamp, status: 'active', type: 'warning' });
      if (reading.temperature < t.temp_min) rows.push({ id: 'temp_low', message: `Temperature is below safe range (<${t.temp_min}°C)`, timestamp, status: 'active', type: 'warning' });
      if (reading.humidity > t.humidity_max) rows.push({ id: 'humidity_high', message: `Humidity is high (>${t.humidity_max}%)`, timestamp, status: 'active', type: 'warning' });
      if (reading.humidity < t.humidity_min) rows.push({ id: 'humidity_low', message: `Humidity is low (<${t.humidity_min}%)`, timestamp, status: 'active', type: 'warning' });
      if (reading.ph_value < t.ph_min || reading.ph_value > t.ph_max) rows.push({ id: 'ph_out', message: `pH out of range (${reading.ph_value})`, timestamp, status: 'active', type: 'danger' });
      if (reading.ec_value < t.ec_min || reading.ec_value > t.ec_max) rows.push({ id: 'ec_out', message: `EC out of range (${reading.ec_value})`, timestamp, status: 'active', type: 'warning' });
      if (!reading.water_level) rows.push({ id: 'water_low', message: 'Water level is low', timestamp, status: 'active', type: 'danger' });
      
      if (reading.water_temp !== undefined && reading.water_temp !== null) {
        if (reading.water_temp > 28) {
          rows.push({ id: 'watertemp_high', message: `Water Temperature is high (${reading.water_temp}°C)`, timestamp, status: 'active', type: 'warning' });
        } else if (reading.water_temp < 15) {
          rows.push({ id: 'watertemp_low', message: `Water Temperature is low (${reading.water_temp}°C)`, timestamp, status: 'active', type: 'warning' });
        }
      }

      if (reading.gas_level !== undefined && reading.gas_level !== null && reading.gas_level > 400) {
        rows.push({ id: 'gas_high', message: `Air Quality warning: Gas level is elevated (${reading.gas_level} ppm)`, timestamp, status: 'active', type: 'danger' });
      }
    }

    const recs: string[] = Array.isArray(prediction?.recommendations) ? prediction.recommendations : [];
    recs.forEach((rec, i) => {
      // Eliminate high-technical technical words like "ML:" to keep messages user-friendly
      rows.push({
        id: `rec_${i}`,
        message: rec.replace(/^ml:\s*/i, ''), 
        timestamp: formatTimeLabel(prediction?.timestamp),
        status: 'active',
        type: rec.toLowerCase().includes('low') || rec.toLowerCase().includes('high') ? 'warning' : 'danger',
      });
    });

    if (!rows.length) {
      rows.push({
        id: 'all_good',
        message: 'No active alerts. System parameters are currently stable.',
        timestamp: formatTimeLabel(reading?.timestamp),
        status: 'resolved',
        type: 'warning',
      });
    }
    return rows;
  }, [current, thresholds]);

  // Handle local notification popup triggers for active alerts
  useEffect(() => {
    if (alerts && alerts.length > 0) {
      checkNotificationsAndNotify(alerts);
    }
  }, [alerts]);

  if (loading) {
    return (
      <View style={[styles.safeArea, { backgroundColor: theme.background, justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <Text style={[styles.headerTitle, { color: theme.text }]}>System Alerts</Text>
      </View>
      <FlatList
        data={alerts}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <AlertItem
            message={item.message}
            timestamp={item.timestamp}
            status={item.status}
            type={item.type}
          />
        )}
        contentContainerStyle={styles.listContainer}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: 'bold',
  },
  listContainer: {
    paddingBottom: 16,
  },
});
