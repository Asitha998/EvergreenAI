import React, { useEffect, useState, useCallback } from 'react';
import { SafeAreaView, ScrollView, StyleSheet, Text, View, ActivityIndicator, TouchableOpacity } from 'react-native';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { apiCall } from '@/utils/api';
import ControlCard from '../../components/ControlCard';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';

const LIGHT_HOUR_PRESETS = [12, 14, 16, 18];

export default function ControlScreen() {
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme ?? 'light'];

  const [actuators, setActuators] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      fetchControls();
    }, [])
  );

  const fetchControls = async () => {
    try {
      const data = await apiCall('/api/sessions/current');
      setActuators(data.actuator_state);
    } catch {
      console.log('Failed to fetch control data');
    } finally {
      setLoading(false);
    }
  };

  const updateControl = async (payload: Record<string, any>) => {
    try {
      const response = await apiCall('/api/control', 'POST', payload);
      setActuators(response.state);
    } catch {
      console.log('Failed to update control');
    }
  };

  if (loading) {
    return (
      <View style={[styles.safeArea, { backgroundColor: theme.background, justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  const pump = !!actuators?.pump_on;
  const lights = !!actuators?.lights_on;
  const lightHours = actuators?.light_hours ?? 16;
  const lightingMode = actuators?.lighting_mode ?? 'manual';
  const plantProfile = actuators?.plant_profile ?? 'lettuce';
  const phDosingMode = actuators?.ph_dosing_mode ?? 'manual';
  const phPumpOn = !!actuators?.ph_pump_on;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <Text style={[styles.headerTitle, { color: theme.text }]}>System Controls</Text>
        </View>

        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Lighting</Text>
        </View>
        <ControlCard
          title="Main Grow Lights"
          icon="white-balance-sunny"
          initialState={lights}
          onToggle={(val) => updateControl({ lights_on: val })}
          disabled={lightingMode === 'auto'}
        >
          {/* Mode Switcher */}
          <Text style={[styles.subLabel, { color: theme.icon, marginBottom: 8 }]}>Control Mode</Text>
          <View style={styles.modeToggleRow}>
            <TouchableOpacity
              style={[
                styles.modeButton,
                {
                  borderColor: lightingMode === 'manual' ? theme.primary : theme.icon + '20',
                  backgroundColor: lightingMode === 'manual' ? theme.primary + '10' : 'transparent',
                },
              ]}
              onPress={() => updateControl({ lighting_mode: 'manual' })}
            >
              <MaterialCommunityIcons 
                name="gesture-tap-button" 
                size={16} 
                color={lightingMode === 'manual' ? theme.primary : theme.icon} 
              />
              <Text style={[styles.modeButtonText, { color: lightingMode === 'manual' ? theme.primary : theme.text }]}>
                Manual Mode
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.modeButton,
                {
                  borderColor: lightingMode === 'auto' ? theme.primary : theme.icon + '20',
                  backgroundColor: lightingMode === 'auto' ? theme.primary + '10' : 'transparent',
                },
              ]}
              onPress={() => updateControl({ lighting_mode: 'auto' })}
            >
              <MaterialCommunityIcons 
                name="brain" 
                size={16} 
                color={lightingMode === 'auto' ? theme.primary : theme.icon} 
              />
              <Text style={[styles.modeButtonText, { color: lightingMode === 'auto' ? theme.primary : theme.text }]}>
                AI Auto Mode
              </Text>
            </TouchableOpacity>
          </View>

          {/* Render Profile selectors if Auto mode is active */}
          {lightingMode === 'auto' && (
            <View style={styles.autoControlsContainer}>
              <Text style={[styles.subLabel, { color: theme.icon, marginTop: 12, marginBottom: 8 }]}>Active Crop Profile</Text>
              <View style={styles.profileRow}>
                {[
                  { key: 'lettuce', label: '🥬 Lettuce', hours: 14 },
                  { key: 'basil', label: '🌿 Basil', hours: 16 },
                  { key: 'spinach', label: '🌱 Spinach', hours: 12 },
                  { key: 'custom', label: '⚙️ Custom', hours: lightHours },
                ].map((profile) => {
                  const selected = plantProfile === profile.key;
                  return (
                    <TouchableOpacity
                      key={profile.key}
                      style={[
                        styles.profileButton,
                        {
                          borderColor: selected ? theme.primary : theme.icon + '20',
                          backgroundColor: selected ? theme.primary + '08' : theme.background,
                        },
                      ]}
                      onPress={() => updateControl({ plant_profile: profile.key, light_hours: profile.hours })}
                    >
                      <Text style={[styles.profileLabel, { color: selected ? theme.primary : theme.text }]}>
                        {profile.label}
                      </Text>
                      <Text style={[styles.profileSubText, { color: selected ? theme.primary + '99' : theme.icon }]}>
                        {profile.hours}h Target
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              
              {/* Custom Hours slider inside Auto Mode */}
              {plantProfile === 'custom' && (
                <View style={styles.customHoursContainer}>
                  <Text style={[styles.subLabel, { color: theme.icon, marginTop: 12, marginBottom: 8 }]}>Custom Schedule Target</Text>
                  <View style={styles.presetRow}>
                    {[10, 12, 14, 16, 18, 20].map((preset) => {
                      const selected = lightHours === preset;
                      return (
                        <TouchableOpacity
                          key={preset}
                          style={[
                            styles.presetButton,
                            {
                              borderColor: selected ? theme.primary : theme.icon + '20',
                              backgroundColor: selected ? `${theme.primary}22` : 'transparent',
                              marginRight: 8,
                            },
                          ]}
                          onPress={() => updateControl({ light_hours: preset })}
                        >
                          <Text style={{ color: selected ? theme.primary : theme.text, fontWeight: '600' }}>{preset}h</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* Informational Locking Warning */}
              <View style={[styles.lockedBanner, { backgroundColor: theme.primary + '08', borderColor: theme.primary + '15' }]}>
                <MaterialCommunityIcons name="information-outline" size={16} color={theme.primary} />
                <Text style={[styles.lockedBannerText, { color: theme.primary }]}>
                  Manual switch is locked. Grow lights are managed automatically based on the active daylight cycle and ambient light sensors.
                </Text>
              </View>
            </View>
          )}

          {/* Render standard manual schedules if Manual mode is active */}
          {lightingMode === 'manual' && (
            <View style={styles.manualSettingsContainer}>
              <Text style={[styles.subLabel, { color: theme.icon, marginTop: 12, marginBottom: 8 }]}>Daily Lighting Hours</Text>
              <View style={styles.presetRow}>
                {LIGHT_HOUR_PRESETS.map((preset) => {
                  const selected = lightHours === preset;
                  return (
                    <TouchableOpacity
                      key={preset}
                      style={[
                        styles.presetButton,
                        {
                          borderColor: selected ? theme.primary : theme.icon,
                          backgroundColor: selected ? `${theme.primary}22` : 'transparent',
                          marginRight: 8,
                        },
                      ]}
                      onPress={() => updateControl({ light_hours: preset })}
                    >
                      <Text style={{ color: selected ? theme.primary : theme.text, fontWeight: '600' }}>{preset}h</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}
        </ControlCard>

        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>pH Regulation</Text>
        </View>
        <ControlCard
          title="pH-Down Dosing Pump"
          icon="flask-outline"
          initialState={phDosingMode === 'auto'}
          onToggle={(val) => updateControl({ ph_dosing_mode: val ? 'auto' : 'manual' })}
        >
          {phDosingMode === 'manual' ? (
            <View style={styles.phManualContainer}>
              <Text style={[styles.subLabel, { color: theme.icon, marginBottom: 8 }]}>Manual Operation</Text>
              <TouchableOpacity
                style={[
                  styles.pulseButton,
                  {
                    backgroundColor: phPumpOn ? theme.icon + '15' : theme.primary,
                  },
                ]}
                onPress={() => updateControl({ ph_pump_on: true })}
                disabled={phPumpOn}
              >
                <MaterialCommunityIcons 
                  name={phPumpOn ? "flask-empty-outline" : "flask-outline"} 
                  size={20} 
                  color={phPumpOn ? theme.icon : theme.background} 
                  style={{ marginRight: 8 }}
                />
                <Text style={[styles.pulseButtonText, { color: phPumpOn ? theme.icon : theme.background }]}>
                  {phPumpOn ? "Dosing in progress..." : "Dispense pH-Down (3s Pulse)"}
                </Text>
              </TouchableOpacity>
              <Text style={[styles.infoText, { color: theme.icon, marginTop: 8 }]}>
                Triggers a momentary 3-second acid burst to decrease system pH.
              </Text>
            </View>
          ) : (
            <View style={styles.phAutoContainer}>
              <Text style={[styles.subLabel, { color: theme.icon, marginBottom: 8 }]}>AI Automation Status</Text>
              <View style={[styles.statusBanner, { backgroundColor: theme.primary + '08', borderColor: theme.primary + '20' }]}>
                <MaterialCommunityIcons name="shield-check-outline" size={20} color={theme.primary} />
                <View style={styles.statusBannerTextContainer}>
                  <Text style={[styles.statusBannerTitle, { color: theme.text }]}>AI Monitoring Active</Text>
                  <Text style={[styles.statusBannerDesc, { color: theme.icon }]}>
                    Continuous monitoring is active. Will dispense acid if pH exceeds 6.5.
                  </Text>
                </View>
              </View>
            </View>
          )}
        </ControlCard>

        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Irrigation</Text>
        </View>
        <ControlCard
          title="Water Pump"
          icon="water-pump"
          initialState={pump}
          onToggle={(val) => updateControl({ pump_on: val })}
        />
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
  sectionHeader: {
    paddingHorizontal: 16,
    marginTop: 24,
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  subLabel: {
    fontSize: 12,
    fontWeight: 'bold',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  presetRow: {
    flexDirection: 'row',
  },
  presetButton: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  modeToggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  modeButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
  },
  modeButtonText: {
    fontSize: 12,
    fontWeight: 'bold',
  },
  autoControlsContainer: {
    marginTop: 4,
  },
  profileRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  profileButton: {
    flex: 1,
    minWidth: '45%',
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    marginBottom: 4,
  },
  profileLabel: {
    fontSize: 13,
    fontWeight: 'bold',
    marginBottom: 2,
  },
  profileSubText: {
    fontSize: 10,
    fontWeight: '600',
  },
  customHoursContainer: {
    marginTop: 8,
  },
  manualSettingsContainer: {
    marginTop: 4,
  },
  lockedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 14,
  },
  lockedBannerText: {
    fontSize: 11,
    fontWeight: '600',
    flex: 1,
    lineHeight: 15,
  },
  phManualContainer: {
    marginTop: 4,
  },
  phAutoContainer: {
    marginTop: 4,
  },
  pulseButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginTop: 8,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 1.41,
  },
  pulseButtonText: {
    fontSize: 14,
    fontWeight: 'bold',
  },
  infoText: {
    fontSize: 11,
    lineHeight: 16,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 4,
  },
  statusBannerTextContainer: {
    flex: 1,
  },
  statusBannerTitle: {
    fontSize: 13,
    fontWeight: 'bold',
    marginBottom: 2,
  },
  statusBannerDesc: {
    fontSize: 11,
    lineHeight: 15,
  },
});
