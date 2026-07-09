import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { API_URL, apiCall } from '@/utils/api';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Image,
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

type ThresholdKey = 'temp' | 'ph' | 'ec';

const SettingItem = ({ title, subtitle, hasSwitch, value, icon, theme, onPress, onValueChange }: any) => (
  <TouchableOpacity style={styles.settingItem} activeOpacity={hasSwitch ? 1 : 0.75} onPress={onPress} disabled={hasSwitch}>
    <View style={styles.settingItemLeft}>
      <MaterialCommunityIcons name={icon} size={24} color={theme.icon} style={styles.settingIcon} />
      <View>
        <Text style={[styles.settingTitle, { color: theme.text }]}>{title}</Text>
        {subtitle && <Text style={[styles.settingSubtitle, { color: theme.icon }]}>{subtitle}</Text>}
      </View>
    </View>
    {hasSwitch ? (
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: theme.background, true: theme.primary + '80' }}
        thumbColor={value ? theme.primary : theme.icon}
      />
    ) : (
      <MaterialCommunityIcons name="chevron-right" size={24} color={theme.icon} />
    )}
  </TouchableOpacity>
);

export default function SettingsScreen() {
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme ?? 'light'];
  const router = useRouter();

  const [thresholds, setThresholds] = useState<any>(null);
  const [pushEnabled, setPushEnabled] = useState(true);
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [systemNotifications, setSystemNotifications] = useState(true);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingKey, setEditingKey] = useState<ThresholdKey>('temp');
  const [minValue, setMinValue] = useState('');
  const [maxValue, setMaxValue] = useState('');

  // Wi-Fi provisioning states
  const [wifiModalVisible, setWifiModalVisible] = useState(false);
  const [wifiSsid, setWifiSsid] = useState('');
  const [wifiPassword, setWifiPassword] = useState('');
  const [isConfiguring, setIsConfiguring] = useState(false);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);

  // Gallery states
  const [galleryModalVisible, setGalleryModalVisible] = useState(false);
  const [galleryImages, setGalleryImages] = useState<any[]>([]);
  const [loadingGallery, setLoadingGallery] = useState(false);
  const [selectedImage, setSelectedImage] = useState<any>(null);
  const [enlargedImageVisible, setEnlargedImageVisible] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [thresholdData, pushValue, emailValue, systemValue] = await Promise.all([
        apiCall('/api/settings/thresholds'),
        AsyncStorage.getItem('pref_push_notifications'),
        AsyncStorage.getItem('pref_email_reports'),
        AsyncStorage.getItem('pref_system_notifications'),
      ]);
      setThresholds(thresholdData);
      if (pushValue !== null) setPushEnabled(pushValue === 'true');
      if (emailValue !== null) setEmailEnabled(emailValue === 'true');
      if (systemValue !== null) setSystemNotifications(systemValue === 'true');
    } catch {
      Alert.alert('Error', 'Failed to load settings.');
    }
  };

  const saveNotificationPref = async (key: string, value: boolean) => {
    await AsyncStorage.setItem(key, String(value));
  };

  useEffect(() => {
    if (galleryModalVisible) {
      fetchGallery();
    }
  }, [galleryModalVisible]);

  const fetchGallery = async () => {
    setLoadingGallery(true);
    try {
      const data = await apiCall('/api/vision/gallery');
      setGalleryImages(Array.isArray(data) ? data : []);
    } catch (err) {
      console.log('⚠️ Error fetching gallery:', err);
    } finally {
      setLoadingGallery(false);
    }
  };

  const handleDeleteAllGallery = () => {
    Alert.alert(
      "Purge Gallery Media",
      "Are you sure you want to permanently delete all captured plant photos? This will free up server space. Your crop diagnostics, charts, and timeline logs will be preserved.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Purge All",
          style: "destructive",
          onPress: async () => {
            try {
              await apiCall('/api/vision/gallery', 'DELETE');
              setGalleryImages([]);
              Alert.alert("Success", "All captured gallery photos have been deleted.");
            } catch (err) {
              console.log('⚠️ Error clearing gallery:', err);
            }
          }
        }
      ]
    );
  };

  const handleDeleteSingleImage = (filename: string) => {
    Alert.alert(
      "Delete Photo",
      "Are you sure you want to delete this captured plant snapshot? The raw photo will be purged from storage while diagnostic parameters remain intact.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              await apiCall(`/api/vision/gallery/${filename}`, 'DELETE');
              await fetchGallery();
              if (selectedImage && selectedImage.id === filename) {
                setSelectedImage(null);
              }
            } catch (err) {
              console.log('⚠️ Error deleting gallery image:', err);
            }
          }
        }
      ]
    );
  };

  const groupedGallery = useMemo(() => {
    const groups: Record<string, any[]> = {};
    galleryImages.forEach((item) => {
      if (!item.image_url) return;
      const date = new Date(item.timestamp);
      const dateStr = !Number.isNaN(date.getTime())
        ? date.toLocaleDateString(undefined, {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          })
        : 'Captured Snapshots';
      if (!groups[dateStr]) {
        groups[dateStr] = [];
      }
      groups[dateStr].push(item);
    });
    return Object.entries(groups);
  }, [galleryImages]);

  const openThresholdEditor = (key: ThresholdKey) => {
    if (!thresholds) return;
    setEditingKey(key);
    if (key === 'temp') {
      setMinValue(String(thresholds.temp_min));
      setMaxValue(String(thresholds.temp_max));
    } else if (key === 'ph') {
      setMinValue(String(thresholds.ph_min));
      setMaxValue(String(thresholds.ph_max));
    } else {
      setMinValue(String(thresholds.ec_min));
      setMaxValue(String(thresholds.ec_max));
    }
    setModalVisible(true);
  };

  const saveThresholdEdit = async () => {
    if (!thresholds) return;
    const min = Number(minValue);
    const max = Number(maxValue);
    if (Number.isNaN(min) || Number.isNaN(max)) {
      Alert.alert('Invalid value', 'Please enter valid numbers.');
      return;
    }
    if (min >= max) {
      Alert.alert('Invalid range', 'Minimum must be less than maximum.');
      return;
    }

    const payload = {
      temp_min: thresholds.temp_min,
      temp_max: thresholds.temp_max,
      humidity_min: thresholds.humidity_min,
      humidity_max: thresholds.humidity_max,
      ph_min: thresholds.ph_min,
      ph_max: thresholds.ph_max,
      ec_min: thresholds.ec_min,
      ec_max: thresholds.ec_max,
    };

    if (editingKey === 'temp') {
      payload.temp_min = min;
      payload.temp_max = max;
    } else if (editingKey === 'ph') {
      payload.ph_min = min;
      payload.ph_max = max;
    } else {
      payload.ec_min = min;
      payload.ec_max = max;
    }

    try {
      const updated = await apiCall('/api/settings/thresholds', 'PUT', payload);
      setThresholds(updated);
      setModalVisible(false);
    } catch (error: any) {
      Alert.alert('Save failed', error?.message || 'Could not update threshold.');
    }
  };

  const handleLogout = async () => {
    await AsyncStorage.removeItem('userToken');
    router.replace('/(auth)/login');
  };

  const handleWifiProvisioning = async () => {
    if (!wifiSsid) {
      Alert.alert('Required', 'Please enter your Wi-Fi SSID.');
      return;
    }
    setIsConfiguring(true);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000); // 8 seconds timeout

    try {
      const response = await fetch('http://192.168.4.1/setup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ssid: wifiSsid,
          password: wifiPassword,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (response.ok) {
        Alert.alert(
          'Success',
          '✅ Wi-Fi details successfully sent to EverGreenAI! The device is rebooting. Please reconnect your phone to your home Wi-Fi.',
          [{ text: 'OK', onPress: () => setWifiModalVisible(false) }]
        );
      } else {
        Alert.alert('Error', 'Failed to save configuration. ESP32 returned an error.');
      }
    } catch (err: any) {
      clearTimeout(timeoutId);
      console.log('⚠️ Wi-Fi configuration failed:', err);
      Alert.alert(
        'Connection Failed',
        '❌ Could not reach the EverGreenAI device.\n\nMake sure your phone is connected to the "EverGreenAI-Setup" Wi-Fi hotspot and try again.'
      );
    } finally {
      setIsConfiguring(false);
    }
  };

  const tempText = thresholds ? `${thresholds.temp_min}°C - ${thresholds.temp_max}°C` : '--';
  const phText = thresholds ? `${thresholds.ph_min} - ${thresholds.ph_max}` : '--';
  const ecText = thresholds ? `${thresholds.ec_min} - ${thresholds.ec_max}` : '--';

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <Text style={[styles.headerTitle, { color: theme.text }]}>Settings</Text>
        </View>

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: theme.primary }]}>Threshold Settings</Text>
          <View style={[styles.card, { backgroundColor: theme.card }]}>
            <SettingItem title="pH Range" subtitle={phText} icon="water-percent" theme={theme} onPress={() => openThresholdEditor('ph')} />
            <SettingItem title="Temperature Range" subtitle={tempText} icon="thermometer" theme={theme} onPress={() => openThresholdEditor('temp')} />
            <SettingItem title="EC Range" subtitle={ecText} icon="leaf" theme={theme} onPress={() => openThresholdEditor('ec')} />
          </View>
        </View>

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: theme.primary }]}>Notifications</Text>
          <View style={[styles.card, { backgroundColor: theme.card }]}>
            <SettingItem
              title="Push Notifications"
              subtitle="Alerts and warnings"
              icon="bell"
              hasSwitch
              value={pushEnabled}
              onValueChange={(v: boolean) => {
                setPushEnabled(v);
                saveNotificationPref('pref_push_notifications', v);
              }}
              theme={theme}
            />
            <SettingItem
              title="System Notification Alarms"
              subtitle="Real-time banner alert pop-ups"
              icon="bell-ring"
              hasSwitch
              value={systemNotifications}
              onValueChange={(v: boolean) => {
                setSystemNotifications(v);
                saveNotificationPref('pref_system_notifications', v);
              }}
              theme={theme}
            />
            <SettingItem
              title="Email Reports"
              subtitle="Weekly summary"
              icon="email"
              hasSwitch
              value={emailEnabled}
              onValueChange={(v: boolean) => {
                setEmailEnabled(v);
                saveNotificationPref('pref_email_reports', v);
              }}
              theme={theme}
            />
          </View>
        </View>

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: theme.primary }]}>Captured Media</Text>
          <View style={[styles.card, { backgroundColor: theme.card }]}>
            <SettingItem
              title="Media Gallery"
              subtitle="View and manage captured plant photos"
              icon="camera-image"
              theme={theme}
              onPress={() => setGalleryModalVisible(true)}
            />
          </View>
        </View>

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: theme.primary }]}>System Info</Text>
          <View style={[styles.card, { backgroundColor: theme.card }]}>
            <SettingItem title="Configure Device Wi-Fi" subtitle="Provision network details" icon="wifi-cog" theme={theme} onPress={() => setWifiModalVisible(true)} />
            <SettingItem title="Device ID" subtitle="AGRI-ESP32-001" icon="identifier" theme={theme} />
            <SettingItem title="Firmware Version" subtitle="v1.2.4" icon="cellphone-arrow-down" theme={theme} />
            <SettingItem title="Network Status" subtitle="Backend Connected" icon="wifi" theme={theme} />
          </View>
        </View>

        <TouchableOpacity style={[styles.logoutButton, { borderColor: theme.danger }]} onPress={handleLogout}>
          <Text style={[styles.logoutText, { color: theme.danger }]}>Logout</Text>
        </TouchableOpacity>
      </ScrollView>

      <Modal visible={modalVisible} transparent animationType="fade" onRequestClose={() => setModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: theme.card }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>Edit {editingKey.toUpperCase()} Range</Text>
            <TextInput
              style={[styles.modalInput, { color: theme.text, borderColor: theme.icon }]}
              value={minValue}
              onChangeText={setMinValue}
              keyboardType="decimal-pad"
              placeholder="Minimum"
              placeholderTextColor={theme.icon}
            />
            <TextInput
              style={[styles.modalInput, { color: theme.text, borderColor: theme.icon }]}
              value={maxValue}
              onChangeText={setMaxValue}
              keyboardType="decimal-pad"
              placeholder="Maximum"
              placeholderTextColor={theme.icon}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity style={[styles.modalBtn, { borderColor: theme.icon }]} onPress={() => setModalVisible(false)}>
                <Text style={{ color: theme.text }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: theme.primary, borderColor: theme.primary }]} onPress={saveThresholdEdit}>
                <Text style={{ color: '#fff', fontWeight: '700' }}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={wifiModalVisible} transparent animationType="slide" onRequestClose={() => setWifiModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: theme.card }]}>
            <View style={styles.modalHeader}>
              <MaterialCommunityIcons name="wifi-cog" size={28} color={theme.primary} />
              <Text style={[styles.modalTitle, { color: theme.text, marginLeft: 8 }]}>Configure Device Wi-Fi</Text>
            </View>
            
            <Text style={[styles.instructionsText, { color: theme.icon }]}>
              1. Go to your phone settings and connect your Wi-Fi to the network:{"\n"}
              <Text style={{ fontWeight: 'bold', color: theme.text }}>&quot;EverGreenAI-Setup or EverGreenAI-CAM-Setup&quot;</Text>{"\n\n"}
              2. Enter your home/router Wi-Fi details below:
            </Text>

            <TextInput
              style={[styles.modalInput, { color: theme.text, borderColor: theme.icon }]}
              value={wifiSsid}
              onChangeText={setWifiSsid}
              placeholder="Home Wi-Fi Name (SSID)"
              placeholderTextColor={theme.icon}
              autoCapitalize="none"
              autoCorrect={false}
            />
            
            <View style={styles.passwordContainer}>
              <TextInput
                style={[styles.modalInput, { color: theme.text, borderColor: theme.icon, flex: 1, marginBottom: 0 }]}
                value={wifiPassword}
                onChangeText={setWifiPassword}
                placeholder="Wi-Fi Password"
                placeholderTextColor={theme.icon}
                secureTextEntry={!isPasswordVisible}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity style={styles.eyeIcon} onPress={() => setIsPasswordVisible(!isPasswordVisible)}>
                <MaterialCommunityIcons name={isPasswordVisible ? "eye-off" : "eye"} size={22} color={theme.icon} />
              </TouchableOpacity>
            </View>

            <View style={styles.modalActions}>
              <TouchableOpacity style={[styles.modalBtn, { borderColor: theme.icon }]} onPress={() => setWifiModalVisible(false)} disabled={isConfiguring}>
                <Text style={{ color: theme.text }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={[styles.modalBtn, { backgroundColor: theme.primary, borderColor: theme.primary, flexDirection: 'row', alignItems: 'center' }]} 
                onPress={handleWifiProvisioning}
                disabled={isConfiguring}
              >
                {isConfiguring ? (
                  <ActivityIndicator size="small" color="#fff" style={{ marginRight: 6 }} />
                ) : null}
                <Text style={{ color: '#fff', fontWeight: '700' }}>
                  {isConfiguring ? 'Connecting...' : 'Connect'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Dynamic Captured Media Gallery Modal */}
      <Modal visible={galleryModalVisible} animationType="slide" onRequestClose={() => setGalleryModalVisible(false)}>
        <SafeAreaView style={[styles.galleryContainer, { backgroundColor: theme.background }]}>
          <View style={[styles.galleryHeader, { borderBottomColor: theme.icon + '15' }]}>
            <TouchableOpacity onPress={() => setGalleryModalVisible(false)} style={styles.galleryBackBtn}>
              <MaterialCommunityIcons name="arrow-left" size={24} color={theme.text} />
            </TouchableOpacity>
            <Text style={[styles.galleryTitle, { color: theme.text }]}>Hydroponic Gallery</Text>
            {galleryImages.length > 0 ? (
              <TouchableOpacity onPress={handleDeleteAllGallery} style={styles.galleryTrashBtn}>
                <MaterialCommunityIcons name="trash-can-outline" size={24} color={theme.danger} />
              </TouchableOpacity>
            ) : (
              <View style={{ width: 24 }} />
            )}
          </View>

          {loadingGallery ? (
            <View style={styles.galleryCenter}>
              <ActivityIndicator size="large" color={theme.primary} />
            </View>
          ) : galleryImages.length === 0 ? (
            <View style={styles.galleryCenter}>
              <MaterialCommunityIcons name="camera-off-outline" size={60} color={theme.icon} />
              <Text style={[styles.noImagesText, { color: theme.text }]}>No Captured Photos</Text>
              <Text style={[styles.noImagesSub, { color: theme.icon }]}>
                Snapshots captured by the ESP32-CAM will appear here.
              </Text>
            </View>
          ) : (
            <ScrollView contentContainerStyle={styles.galleryScroll}>
              {groupedGallery.map(([dateGroup, items]) => (
                <View key={dateGroup} style={styles.dateGroupContainer}>
                  <View style={styles.dateGroupHeader}>
                    <MaterialCommunityIcons name="calendar" size={16} color={theme.primary} />
                    <Text style={[styles.dateGroupTitle, { color: theme.text }]}>{dateGroup}</Text>
                  </View>
                  <View style={styles.imagesGrid}>
                    {items.map((item) => {
                      const completeUrl = item.image_url
                        ? `${API_URL}${item.image_url.startsWith('/') ? item.image_url : '/' + item.image_url}`
                        : null;
                      if (!completeUrl) return null;
                      return (
                        <TouchableOpacity
                          key={item.id}
                          style={styles.gridImageContainer}
                          onPress={() => setSelectedImage(item)}
                        >
                          <Image source={{ uri: completeUrl }} style={styles.gridImage} />
                          
                          {/* Top-Right: Quick Zoom Trigger */}
                          <TouchableOpacity
                            style={styles.zoomCornerBtn}
                            onPress={() => {
                              setSelectedImage(item);
                              setEnlargedImageVisible(true);
                            }}
                          >
                            <MaterialCommunityIcons name="magnify" size={14} color="#FFF" />
                          </TouchableOpacity>

                          {/* Bottom-Right: Single Image Delete */}
                          <TouchableOpacity
                            style={styles.trashCornerBtn}
                            onPress={() => handleDeleteSingleImage(item.id)}
                          >
                            <MaterialCommunityIcons name="delete" size={14} color="#FFF" />
                          </TouchableOpacity>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              ))}
            </ScrollView>
          )}
        </SafeAreaView>
      </Modal>

      {/* Floating High-Resolution Image Preview Modal */}
      <Modal visible={selectedImage !== null} transparent animationType="fade" onRequestClose={() => setSelectedImage(null)}>
        <View style={styles.fullscreenOverlay}>
          {selectedImage && (
            <View style={[styles.fullscreenCard, { backgroundColor: theme.card }]}>
              <View style={styles.fullscreenHeader}>
                <Text style={[styles.fullscreenTitle, { color: theme.text }]}>Plant Diagnostics</Text>
                <TouchableOpacity onPress={() => setSelectedImage(null)} style={styles.closeBtn}>
                  <MaterialCommunityIcons name="close" size={24} color={theme.text} />
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={styles.imagePreviewWrapper}
                onPress={() => setEnlargedImageVisible(true)}
                activeOpacity={0.9}
              >
                <Image
                  source={{
                    uri: `${API_URL}${selectedImage.image_url.startsWith('/') ? selectedImage.image_url : '/' + selectedImage.image_url}`
                  }}
                  style={styles.fullscreenImage}
                  resizeMode="cover"
                />
                <View style={styles.zoomHelperTag}>
                  <MaterialCommunityIcons name="magnify-plus-outline" size={14} color="#FFF" />
                  <Text style={styles.zoomHelperText}>Tap to Enlarge</Text>
                </View>
              </TouchableOpacity>

              {selectedImage.canopy_coverage !== null && selectedImage.canopy_coverage !== undefined ? (
                <View style={styles.galleryMetricsBox}>
                  <View style={styles.galleryMetricRow}>
                    <MaterialCommunityIcons name="leaf" size={18} color="#22C55E" />
                    <Text style={[styles.galleryMetricText, { color: theme.text }]}>
                      Canopy Coverage: <Text style={{ fontWeight: 'bold' }}>{selectedImage.canopy_coverage}%</Text>
                    </Text>
                  </View>
                  <View style={styles.galleryMetricRow}>
                    <MaterialCommunityIcons name="alert-decagram-outline" size={18} color={theme.warning} />
                    <Text style={[styles.galleryMetricText, { color: theme.text }]}>
                      Yellow Leaves: <Text style={{ fontWeight: 'bold' }}>{selectedImage.chlorosis_ratio}%</Text>
                    </Text>
                  </View>
                  <View style={styles.galleryMetricRow}>
                    <MaterialCommunityIcons name="alert-octagon-outline" size={18} color={theme.danger} />
                    <Text style={[styles.galleryMetricText, { color: theme.text }]}>
                      Necrotic Spots: <Text style={{ fontWeight: 'bold' }}>{selectedImage.necrosis_ratio}%</Text>
                    </Text>
                  </View>
                </View>
              ) : (
                <View style={[styles.noDiagnosticsBadge, { backgroundColor: theme.background + '80', borderColor: theme.icon + '25' }]}>
                  <MaterialCommunityIcons name="database-off-outline" size={22} color={theme.icon} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.noDiagnosticsText, { color: theme.text }]}>
                      Raw Snapshot Captured
                    </Text>
                    <Text style={[styles.noDiagnosticsSubText, { color: theme.icon }]}>
                      Diagnostics cleared from DB, but the physical file is preserved in uploads.
                    </Text>
                  </View>
                </View>
              )}

              <TouchableOpacity
                style={[styles.galleryDeleteBtn, { backgroundColor: theme.danger }]}
                onPress={() => handleDeleteSingleImage(selectedImage.id)}
              >
                <MaterialCommunityIcons name="trash-can-outline" size={18} color="#FFF" />
                <Text style={styles.galleryDeleteBtnText}>Delete Captured Image</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </Modal>

      {/* Dynamic Enlarged View Zoom Modal */}
      <Modal visible={enlargedImageVisible} transparent animationType="slide" onRequestClose={() => setEnlargedImageVisible(false)}>
        <View style={styles.enlargedOverlay}>
          {selectedImage && (
            <View style={styles.enlargedCard}>
              <View style={styles.enlargedHeader}>
                <View style={{ flex: 1, marginRight: 16 }}>
                  <Text style={styles.enlargedTitle}>Enlarged Canopy View</Text>
                  <Text style={styles.enlargedSubtitle}>
                    {new Date(selectedImage.timestamp).toLocaleString(undefined, {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </Text>
                </View>
                <TouchableOpacity onPress={() => setEnlargedImageVisible(false)} style={styles.enlargedCloseBtn}>
                  <MaterialCommunityIcons name="close-circle" size={32} color="#FFF" />
                </TouchableOpacity>
              </View>
              <Image
                source={{
                  uri: `${API_URL}${selectedImage.image_url.startsWith('/') ? selectedImage.image_url : '/' + selectedImage.image_url}`
                }}
                style={styles.enlargedImage}
                resizeMode="contain"
              />
            </View>
          )}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  container: { paddingVertical: 16 },
  header: { paddingHorizontal: 16, marginBottom: 24 },
  headerTitle: { fontSize: 28, fontWeight: 'bold' },
  section: { marginBottom: 24 },
  sectionTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    textTransform: 'uppercase',
    paddingHorizontal: 32,
    marginBottom: 8,
  },
  card: {
    marginHorizontal: 16,
    borderRadius: 16,
    overflow: 'hidden',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  settingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(150, 150, 150, 0.1)',
  },
  settingItemLeft: { flexDirection: 'row', alignItems: 'center' },
  settingIcon: { marginRight: 16 },
  settingTitle: { fontSize: 16, fontWeight: '500' },
  settingSubtitle: { fontSize: 14, marginTop: 2 },
  logoutButton: {
    marginHorizontal: 16,
    marginTop: 16,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    marginBottom: 32,
  },
  logoutText: { fontSize: 16, fontWeight: 'bold' },
  modalOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.35)' },
  modalCard: { width: '86%', borderRadius: 14, padding: 16 },
  modalTitle: { fontSize: 18, fontWeight: '700', marginBottom: 12 },
  modalInput: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 10 },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 8 },
  modalBtn: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8, marginLeft: 8 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  instructionsText: { fontSize: 14, lineHeight: 20, marginBottom: 20 },
  passwordContainer: { flexDirection: 'row', alignItems: 'center', position: 'relative', marginBottom: 12 },
  eyeIcon: { position: 'absolute', right: 12, height: '100%', justifyContent: 'center' },

  // Media Gallery custom styles
  galleryContainer: { flex: 1 },
  galleryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  galleryBackBtn: { padding: 4 },
  galleryTitle: { fontSize: 20, fontWeight: 'bold' },
  galleryTrashBtn: { padding: 4 },
  galleryCenter: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  noImagesText: { fontSize: 18, fontWeight: 'bold', marginTop: 12, marginBottom: 4 },
  noImagesSub: { fontSize: 14, textAlign: 'center', opacity: 0.8 },
  galleryScroll: { paddingVertical: 16 },
  dateGroupContainer: { marginBottom: 24, paddingHorizontal: 16 },
  dateGroupHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 },
  dateGroupTitle: { fontSize: 15, fontWeight: 'bold' },
  imagesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  gridImageContainer: {
    width: (Dimensions.get('window').width - 32 - 16) / 3,
    height: (Dimensions.get('window').width - 32 - 16) / 3,
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#00000010',
  },
  gridImage: { width: '100%', height: '100%' },
  trashCornerBtn: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    backgroundColor: 'rgba(239, 68, 68, 0.85)',
    padding: 6,
    borderRadius: 8,
  },
  zoomCornerBtn: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    padding: 6,
    borderRadius: 8,
  },
  noDiagnosticsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 16,
  },
  noDiagnosticsText: {
    fontSize: 14,
    fontWeight: 'bold',
  },
  noDiagnosticsSubText: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  fullscreenOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  fullscreenCard: {
    width: '90%',
    borderRadius: 20,
    padding: 16,
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
  },
  fullscreenHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  fullscreenTitle: { fontSize: 18, fontWeight: 'bold' },
  closeBtn: { padding: 4 },
  fullscreenImage: { width: '100%', height: 240, borderRadius: 12, marginBottom: 16 },
  galleryMetricsBox: { gap: 10, marginBottom: 16 },
  galleryMetricRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  galleryMetricText: { fontSize: 14 },
  galleryDeleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
  },
  galleryDeleteBtnText: { color: '#FFF', fontWeight: 'bold', fontSize: 14 },

  // Enlarged view styles
  imagePreviewWrapper: { position: 'relative', width: '100%', borderRadius: 12, overflow: 'hidden', marginBottom: 16 },
  zoomHelperTag: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  zoomHelperText: { color: '#FFF', fontSize: 10, fontWeight: 'bold' },
  enlargedOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.95)', justifyContent: 'center', alignItems: 'center' },
  enlargedCard: { width: '100%', height: '100%', justifyContent: 'space-between', paddingVertical: 40 },
  enlargedHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    width: '100%',
  },
  enlargedTitle: { color: '#FFF', fontSize: 18, fontWeight: 'bold' },
  enlargedSubtitle: { color: 'rgba(255, 255, 255, 0.6)', fontSize: 13, marginTop: 2 },
  enlargedCloseBtn: { padding: 4 },
  enlargedImage: { width: '100%', flex: 1, marginVertical: 20 },
});
