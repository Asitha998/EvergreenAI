import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, Image, SafeAreaView, ActivityIndicator, TouchableOpacity, Alert } from 'react-native';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { apiCall, API_URL } from '@/utils/api';
import SensorCard from '../../components/SensorCard';
import ProgressBar from '../../components/ProgressBar';
import ControlCard from '../../components/ControlCard';
import VisionCard from '../../components/VisionCard';
import GrowLightCard from '../../components/GrowLightCard';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter, useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';


export default function DashboardScreen() {
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme ?? 'light'];
  const router = useRouter();

  const [sensorData, setSensorData] = useState<any>(null);
  const [prediction, setPrediction] = useState<any>(null);
  const [actuatorState, setActuatorState] = useState<any>(null);
  const [isOnline, setIsOnline] = useState(false);
  const [deviceOnline, setDeviceOnline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [visionHistory, setVisionHistory] = useState<any[]>([]);
  const [cameraStatus, setCameraStatus] = useState<'active' | 'sleeping' | 'offline'>('offline');
  const [capturing, setCapturing] = useState(false);
  const [expandedHistory, setExpandedHistory] = useState(false);
  const [thresholds, setThresholds] = useState<any>(null);
  const notifiedAlerts = useRef<Set<string>>(new Set());

  const fetchVisionHistoryOnly = async () => {
    try {
      const history = await apiCall('/api/vision/history');
      setVisionHistory(history);
    } catch (err) {
      console.log('⚠️ Error fetching vision history:', err);
    }
  };

  const handleClearAllHistory = () => {
    Alert.alert(
      "Clear History",
      "Are you sure you want to permanently clear all growth scan history?",
      [
        { text: "Cancel", style: "cancel" },
        { 
          text: "Clear All", 
          style: "destructive", 
          onPress: async () => {
            try {
              await apiCall('/api/vision/history', 'DELETE');
              setVisionHistory([]);
            } catch (err) {
              console.log('⚠️ Error clearing vision history:', err);
            }
          }
        }
      ]
    );
  };

  const handleDeleteRecord = (recordId: number) => {
    Alert.alert(
      "Delete Scan",
      "Are you sure you want to delete this specific growth diagnostic scan?",
      [
        { text: "Cancel", style: "cancel" },
        { 
          text: "Delete", 
          style: "destructive", 
          onPress: async () => {
            try {
              await apiCall(`/api/vision/history/${recordId}`, 'DELETE');
              await fetchVisionHistoryOnly();
            } catch (err) {
              console.log('⚠️ Error deleting vision record:', err);
            }
          }
        }
      ]
    );
  };

  const handleManualCapture = async () => {
    setCapturing(true);
    try {
      await apiCall('/api/vision/capture', 'POST');
      // Wait 3.5 seconds for the camera to snap, flash, and upload, then fetch new data
      setTimeout(async () => {
        await fetchDashboardData();
        setCapturing(false);
      }, 3500);
    } catch (err) {
      console.log('⚠️ Error triggering manual capture:', err);
      setCapturing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      fetchDashboardData();
    }, [])
  );

  useEffect(() => {

    // Dynamically derive WebSocket URL from API Base URL
    const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
    const wsUrl = `${API_URL.replace(/^http/, 'ws')}/ws/live`;
    
    let ws: WebSocket | null = null;
    let reconnectTimeout: any = null;
    let deviceOfflineTimeout: any = null;
    let cameraSleepTimeout: any = null;

    const resetDeviceTimeout = () => {
      if (deviceOfflineTimeout) {
        clearTimeout(deviceOfflineTimeout);
      }
      // If we don't receive device telemetry within 25 seconds, mark device offline
      deviceOfflineTimeout = setTimeout(() => {
        console.log('⚠️ Telemetry heartbeat timeout: Device marked offline.');
        setDeviceOnline(false);
      }, 25000);
    };

    const connectWebSocket = () => {
      console.log(`📡 Connecting to WebSocket at: ${wsUrl}`);
      ws = new WebSocket(wsUrl);

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          console.log('📥 Received real-time WS telemetry:', data);
          if (data.sensors) {
            setSensorData({
              temperature: data.sensors.temperature,
              humidity: data.sensors.humidity,
              water_level: data.sensors.water_level,
              ec_value: data.sensors.ec_value,
              ph_value: data.sensors.ph_value,
              light_lux: data.sensors.light_lux,
              water_temp: data.sensors.water_temp,
              gas_level: data.sensors.gas_level,
            });
            setIsOnline(true);
            setDeviceOnline(true);
            resetDeviceTimeout();
            
            // Check and trigger real-time system alerts popups if enabled in settings
            triggerRealtimeNotifications(data.sensors);
          }
          if (data.prediction) {
            setPrediction((prev: any) => {
              // If the new prediction is telemetry-only (no image), preserve the previous vision metrics
              if (!data.prediction.image_url && prev && prev.image_url) {
                return {
                  ...data.prediction,
                  image_url: prev.image_url,
                  canopy_coverage: prev.canopy_coverage,
                  chlorosis_ratio: prev.chlorosis_ratio,
                  necrosis_ratio: prev.necrosis_ratio,
                };
              }
              return data.prediction;
            });
            if (data.prediction.canopy_coverage !== undefined && data.prediction.canopy_coverage !== null) {
              fetchVisionHistoryOnly();
              setCameraStatus('active');
              if (cameraSleepTimeout) clearTimeout(cameraSleepTimeout);
              cameraSleepTimeout = setTimeout(() => {
                setCameraStatus('sleeping');
              }, 60000); // Transitions to sleep after 60s
            }
          }
        } catch (err) {
          console.log('⚠️ Error parsing WS message:', err);
        }
      };

      ws.onopen = () => {
        console.log('🔌 WebSocket connection opened successfully!');
      };

      ws.onerror = (e: any) => {
        console.log('⚠️ WebSocket error event details:', e.message || JSON.stringify(e));
      };

      ws.onclose = (e) => {
        console.log('🔌 WebSocket disconnected. Retrying in 5 seconds...', e.reason);
        reconnectTimeout = setTimeout(connectWebSocket, 5000);
      };
    };

    connectWebSocket();

    return () => {
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
      if (reconnectTimeout) {
        clearTimeout(reconnectTimeout);
      }
      if (deviceOfflineTimeout) {
        clearTimeout(deviceOfflineTimeout);
      }
      if (cameraSleepTimeout) {
        clearTimeout(cameraSleepTimeout);
      }
    };
  }, []);

  const triggerRealtimeNotifications = async (sensors: any, currentThresholds?: any) => {
    try {
      const systemVal = await AsyncStorage.getItem('pref_system_notifications');
      const systemEnabled = systemVal === null ? true : systemVal === 'true';
      if (!systemEnabled) return;

      const t = currentThresholds || thresholds || {
        temp_min: 22,
        temp_max: 30,
        humidity_min: 50,
        humidity_max: 85,
        ph_min: 5.5,
        ph_max: 7.0,
        ec_min: 1.0,
        ec_max: 3.0,
      };

      const triggerAlert = (id: string, message: string) => {
        if (!notifiedAlerts.current.has(id)) {
          notifiedAlerts.current.add(id);
          Alert.alert(
            "🚨 EverGreenAI Notification",
            message,
            [{ text: "Acknowledge", style: "default" }]
          );
        }
      };

      if (sensors.temperature > t.temp_max) triggerAlert('temp_high', `Temperature is above safe range (>${t.temp_max}°C)`);
      if (sensors.temperature < t.temp_min) triggerAlert('temp_low', `Temperature is below safe range (<${t.temp_min}°C)`);
      if (sensors.humidity > t.humidity_max) triggerAlert('humidity_high', `Humidity is high (>${t.humidity_max}%)`);
      if (sensors.humidity < t.humidity_min) triggerAlert('humidity_low', `Humidity is low (<${t.humidity_min}%)`);
      if (sensors.ph_value < t.ph_min || sensors.ph_value > t.ph_max) triggerAlert('ph_out', `pH out of range (${sensors.ph_value})`);
      if (sensors.ec_value < t.ec_min || sensors.ec_value > t.ec_max) triggerAlert('ec_out', `EC out of range (${sensors.ec_value})`);
      if (!sensors.water_level) triggerAlert('water_low', 'Water level is low - refill immediately');
      
      if (sensors.water_temp !== undefined && sensors.water_temp !== null) {
        if (sensors.water_temp > 28) triggerAlert('watertemp_high', `Water Temperature is high (${sensors.water_temp}°C)`);
        else if (sensors.water_temp < 15) triggerAlert('watertemp_low', `Water Temperature is low (${sensors.water_temp}°C)`);
      }

      if (sensors.gas_level !== undefined && sensors.gas_level !== null && sensors.gas_level > 400) {
        triggerAlert('gas_high', `Air Quality warning: Gas level is elevated (${sensors.gas_level} ppm)`);
      }
    } catch (err) {
      console.log('⚠️ Error triggering live alert notification:', err);
    }
  };

  const fetchDashboardData = async () => {
    try {
      await apiCall('/health');
      const data = await apiCall('/api/sessions/current');
      setSensorData(data.latest_reading);
      setPrediction(data.latest_prediction);
      setActuatorState(data.actuator_state);
      setIsOnline(true);
      setDeviceOnline(!!data.device_online);
      setCameraStatus(data.camera_status || 'offline');

      // Load visual canopy history for growth trend chart
      const history = await apiCall('/api/vision/history');
      setVisionHistory(history);

      // Fetch dynamic thresholds from the settings table
      const thresholdData = await apiCall('/api/settings/thresholds');
      setThresholds(thresholdData);

      // Inspect active thresholds immediately on startup load
      if (data.latest_reading) {
        triggerRealtimeNotifications(data.latest_reading, thresholdData);
      }
    } catch {
      console.log('Failed to fetch dashboard data');
      setIsOnline(false);
      setDeviceOnline(false);
    } finally {
      setLoading(false);
    }
  };

  const updateControl = async (key: string, value: boolean) => {
    try {
      const response = await apiCall('/api/control', 'POST', { [key]: value });
      setActuatorState(response.state);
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

  const t = sensorData?.temperature || 0;
  const h = sensorData?.humidity || 0;
  const ph = sensorData?.ph_value || 0;
  const ec = sensorData?.ec_value || 0;
  const lux = sensorData?.light_lux || 0;
  const wt = sensorData?.water_temp !== undefined && sensorData?.water_temp !== null ? sensorData?.water_temp : '--';
  const gas = sensorData?.gas_level !== undefined && sensorData?.gas_level !== null ? sensorData?.gas_level : '--';

  const healthScore = prediction?.health_score || 0;
  const growthStage = prediction?.growth_stage || 'No Prediction';

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <View style={styles.logoContainer}>
            <Image
              source={require('../../assets/images/Evergreen_logo.png')}
              style={styles.logo}
              resizeMode="contain"
            />
            <Text style={[styles.headerTitle, { color: theme.primary }]}>EverGreenAI</Text>
          </View>
          <View style={styles.statusGroup}>
            <View style={[styles.statusTag, { backgroundColor: isOnline ? 'rgba(34, 197, 94, 0.1)' : 'rgba(239, 68, 68, 0.1)' }]}>
              <View style={[styles.statusDot, { backgroundColor: isOnline ? '#22C55E' : theme.danger }]} />
              <Text style={[styles.statusText, { color: isOnline ? '#22C55E' : theme.danger }]}>Server</Text>
            </View>
            <View style={[styles.statusTag, { backgroundColor: deviceOnline ? 'rgba(34, 197, 94, 0.1)' : 'rgba(150, 150, 150, 0.1)' }]}>
              <View style={[styles.statusDot, { backgroundColor: deviceOnline ? '#22C55E' : '#9CA3AF' }]} />
              <Text style={[styles.statusText, { color: deviceOnline ? '#22C55E' : theme.icon }]}>Device</Text>
            </View>
            <View style={[
              styles.statusTag, 
              { 
                backgroundColor: 
                  cameraStatus === 'active' ? 'rgba(34, 197, 94, 0.1)' : 
                  cameraStatus === 'sleeping' ? 'rgba(56, 189, 248, 0.1)' : 
                  'rgba(150, 150, 150, 0.1)' 
              }
            ]}>
              <View style={[
                styles.statusDot, 
                { 
                  backgroundColor: 
                    cameraStatus === 'active' ? '#22C55E' : 
                    cameraStatus === 'sleeping' ? '#38BDF8' : 
                    '#9CA3AF' 
                }
              ]} />
              <Text style={[
                styles.statusText, 
                { 
                  color: 
                    cameraStatus === 'active' ? '#22C55E' : 
                    cameraStatus === 'sleeping' ? '#38BDF8' : 
                    theme.icon 
                }
              ]}>
                {cameraStatus === 'sleeping' ? 'CAM IDLE' : 'CAM'}
              </Text>
            </View>
          </View>
        </View>

        <ProgressBar progress={healthScore} label="Growth Score" statusText={growthStage} />

        {/* Smart Grow Light Card */}
        <GrowLightCard
          lux={sensorData?.light_lux !== undefined ? sensorData.light_lux : 0}
          lightsOn={!!actuatorState?.lights_on}
          lightHours={actuatorState?.light_hours ?? 16}
          lightingMode={actuatorState?.lighting_mode ?? 'manual'}
          plantProfile={actuatorState?.plant_profile ?? 'lettuce'}
          onAdjustPress={() => router.push('/(tabs)/control')}
        />

        {/* Atmosphere Section */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Atmosphere & Lighting</Text>
        </View>
        <View style={styles.grid}>
          <View style={styles.column}>
            <SensorCard title="Air Temp" value={t.toString()} unit="°C" icon="thermometer" status={t > 30 ? 'danger' : 'success'} />
            <SensorCard title="Light Level" value={lux.toString()} unit="lux" icon="white-balance-sunny" status="success" />
          </View>
          <View style={styles.column}>
            <SensorCard title="Humidity" value={h.toString()} unit="%" icon="water" status={h > 85 || h < 50 ? 'warning' : 'success'} />
            <SensorCard title="Air Quality" value={gas.toString()} unit="ppm" icon="weather-windy" status={gas !== '--' && Number(gas) > 400 ? 'warning' : 'success'} />
          </View>
        </View>

        {/* Nutrient Solution Section */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Hydroponic Solution</Text>
        </View>
        <View style={styles.grid}>
          <View style={styles.column}>
            <SensorCard title="pH Level" value={ph.toString()} unit="" icon="water-percent" status={ph < 5.5 || ph > 7 ? 'warning' : 'success'} />
            <SensorCard title="Water Temp" value={wt.toString()} unit="°C" icon="thermometer" status={wt !== '--' && Number(wt) > 28 ? 'warning' : 'success'} />
          </View>
          <View style={styles.column}>
            <SensorCard title="EC Value" value={ec.toString()} unit="mS" icon="leaf" status={ec < 1 || ec > 3 ? 'warning' : 'success'} />
            <SensorCard title="Water Level" value={sensorData?.water_level ? 'OK' : 'LOW'} unit="" icon="water-pump" status={sensorData?.water_level ? 'success' : 'danger'} />
          </View>
        </View>

        {/* Vision Analytics Section */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Computer Vision Diagnostics</Text>
        </View>
        <VisionCard
          canopyCoverage={prediction?.canopy_coverage !== undefined ? prediction.canopy_coverage : null}
          chlorosisRatio={prediction?.chlorosis_ratio !== undefined ? prediction.chlorosis_ratio : null}
          necrosisRatio={prediction?.necrosis_ratio !== undefined ? prediction.necrosis_ratio : null}
          imageUrl={prediction?.image_url || null}
          recommendations={prediction?.recommendations || []}
          healthScore={prediction?.health_score !== undefined ? prediction.health_score : null}
          onCapturePress={handleManualCapture}
          capturing={capturing}
        />

        {/* Canopy Growth Trend list (Growth Progress Tracking Graph) */}
        {visionHistory.length > 0 && (() => {
          // Sort in reverse chronological order (newest first) to show latest diagnostic scans first
          const sortedHistory = [...visionHistory].reverse();
          const visibleHistory = expandedHistory ? sortedHistory : sortedHistory.slice(0, 3);
          
          // Group visible items by date
          const groups: { [dateKey: string]: any[] } = {};
          visibleHistory.forEach(item => {
            const dateObj = new Date(item.timestamp);
            const dateKey = dateObj.toLocaleDateString(undefined, {
              weekday: 'long',
              month: 'short',
              day: 'numeric',
              year: 'numeric'
            });
            if (!groups[dateKey]) {
              groups[dateKey] = [];
            }
            groups[dateKey].push(item);
          });

          return (
            <View style={[styles.timelineCard, { backgroundColor: theme.card }]}>
              <View style={styles.timelineHeaderRow}>
                <View style={styles.timelineHeaderLeft}>
                  <MaterialCommunityIcons name="trending-up" size={20} color={theme.primary} />
                  <Text style={[styles.timelineTitle, { color: theme.text }]}>Growth Scan History</Text>
                </View>
                <TouchableOpacity onPress={handleClearAllHistory} style={styles.clearAllButton}>
                  <MaterialCommunityIcons name="delete-sweep-outline" size={20} color={theme.danger} />
                </TouchableOpacity>
              </View>
              <View style={styles.timelineList}>
                {Object.keys(groups).map((dateKey) => (
                  <View key={dateKey} style={styles.dateGroupContainer}>
                    {/* Date Header Badge */}
                    <View style={styles.dateHeaderRow}>
                      <View style={[styles.dateDividerLine, { backgroundColor: theme.icon + '15' }]} />
                      <View style={[styles.dateBadge, { backgroundColor: theme.primary + '10', borderColor: theme.primary + '20', borderWidth: 1 }]}>
                        <MaterialCommunityIcons name="calendar-month" size={14} color={theme.primary} />
                        <Text style={[styles.dateHeaderText, { color: theme.primary }]}>{dateKey}</Text>
                      </View>
                      <View style={[styles.dateDividerLine, { backgroundColor: theme.icon + '15' }]} />
                    </View>

                    {/* Scans for this specific date */}
                    {groups[dateKey].map((item: any, idx: number) => {
                      const dateObj = new Date(item.timestamp);
                      const timeStr = dateObj.toLocaleTimeString(undefined, {
                        hour: 'numeric',
                        minute: '2-digit'
                      });
                      const fullThumbUrl = item.image_url
                        ? `${API_URL}${item.image_url.startsWith('/') ? item.image_url : '/' + item.image_url}`
                        : null;

                      return (
                        <View key={item.id || idx} style={styles.timelineRow}>
                          <View style={styles.timelineDotColumn}>
                            <View style={[styles.timelineDot, { backgroundColor: theme.primary }]} />
                            {idx < groups[dateKey].length - 1 && (
                              <View style={[styles.timelineLine, { backgroundColor: theme.primary + '20' }]} />
                            )}
                          </View>
                          <View style={styles.timelineContentColumn}>
                            <View style={styles.timelineDataRow}>
                              <Text style={[styles.timelineDateText, { color: theme.text, fontWeight: 'bold' }]}>
                                Scan at {timeStr}
                              </Text>
                              <View style={styles.timelineDataRight}>
                                <Text style={[styles.timelinePercentText, { color: theme.primary, fontWeight: 'bold', marginRight: 4 }]}>
                                  Health: {item.health_score !== undefined ? `${item.health_score}%` : '--'}
                                </Text>
                                <TouchableOpacity onPress={() => handleDeleteRecord(item.id)} style={styles.rowDeleteButton}>
                                  <MaterialCommunityIcons name="trash-can-outline" size={14} color={theme.danger} />
                                </TouchableOpacity>
                              </View>
                            </View>

                            <View style={styles.historyDetailRow}>
                              {fullThumbUrl && (
                                <Image
                                  source={{ uri: fullThumbUrl }}
                                  style={styles.historyThumbnail}
                                  resizeMode="cover"
                                />
                              )}
                              <View style={styles.historyStatsContainer}>
                                <View style={styles.miniBadgeRow}>
                                  <View style={[styles.miniBadge, { backgroundColor: '#22C55E12' }]}>
                                    <Text style={[styles.miniBadgeText, { color: '#22C55E' }]}>Canopy: {item.canopy_coverage}%</Text>
                                  </View>
                                  <View style={[styles.miniBadge, { backgroundColor: theme.warning + '12' }]}>
                                    <Text style={[styles.miniBadgeText, { color: theme.warning }]}>Yellow: {item.chlorosis_ratio}%</Text>
                                  </View>
                                  <View style={[styles.miniBadge, { backgroundColor: theme.danger + '12' }]}>
                                    <Text style={[styles.miniBadgeText, { color: theme.danger }]}>Brown: {item.necrosis_ratio}%</Text>
                                  </View>
                                </View>
                                <View style={[styles.timelineBarBg, { backgroundColor: theme.background, marginTop: 8 }]}>
                                  <View style={[styles.timelineBarFill, { width: `${item.canopy_coverage}%`, backgroundColor: theme.primary }]} />
                                </View>
                              </View>
                            </View>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                ))}
              </View>

              {/* Show All / Show Less Toggle Button */}
              {visionHistory.length > 3 && (
                <TouchableOpacity
                  style={[styles.expandButton, { borderColor: theme.primary + '35', backgroundColor: theme.background }]}
                  onPress={() => setExpandedHistory(!expandedHistory)}
                >
                  <Text style={[styles.expandButtonText, { color: theme.primary }]}>
                    {expandedHistory ? 'Show Less History' : `Show All Scans (${visionHistory.length})`}
                  </Text>
                  <MaterialCommunityIcons 
                    name={expandedHistory ? "chevron-up" : "chevron-down"} 
                    size={18} 
                    color={theme.primary} 
                  />
                </TouchableOpacity>
              )}
            </View>
          );
        })()}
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
  logoContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  logo: {
    width: 32,
    height: 32,
    marginRight: 8,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
  },
  statusGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  statusTag: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    marginRight: 8,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  grid: {
    flexDirection: 'row',
    paddingHorizontal: 8,
    marginTop: 8,
  },
  column: {
    flex: 1,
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
  timelineCard: {
    marginHorizontal: 16,
    padding: 20,
    borderRadius: 24,
    marginVertical: 12,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
  },
  timelineHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  timelineTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    marginLeft: 8,
  },
  timelineList: {
    gap: 12,
  },
  timelineRow: {
    flexDirection: 'row',
  },
  timelineDotColumn: {
    alignItems: 'center',
    marginRight: 12,
    width: 16,
  },
  timelineDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 4,
  },
  timelineLine: {
    width: 2,
    flex: 1,
    marginTop: 4,
    marginBottom: -16, // overlap to connect lines
  },
  timelineContentColumn: {
    flex: 1,
    paddingBottom: 16,
  },
  timelineDataRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  timelineDateText: {
    fontSize: 13,
  },
  timelinePercentText: {
    fontSize: 13,
  },
  timelineBarBg: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    width: '100%',
  },
  timelineBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  historyDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 6,
  },
  historyThumbnail: {
    width: 60,
    height: 45,
    borderRadius: 8,
    backgroundColor: '#00000010',
  },
  historyStatsContainer: {
    flex: 1,
    justifyContent: 'center',
  },
  miniBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  miniBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  miniBadgeText: {
    fontSize: 10,
    fontWeight: 'bold',
  },
  dateHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 16,
    gap: 8,
  },
  dateDividerLine: {
    height: 1,
    flex: 1,
  },
  dateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  dateHeaderText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  dateGroupContainer: {
    marginBottom: 8,
  },
  expandButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 10,
    marginTop: 14,
    gap: 6,
  },
  expandButtonText: {
    fontSize: 13,
    fontWeight: 'bold',
  },
  timelineHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  timelineHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  clearAllButton: {
    padding: 6,
    borderRadius: 8,
  },
  timelineDataRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rowDeleteButton: {
    padding: 4,
    marginLeft: 2,
  },
});

