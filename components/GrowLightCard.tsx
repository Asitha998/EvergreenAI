import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

type GrowLightCardProps = {
  lux: number;
  lightsOn: boolean;
  lightHours: number;
  lightingMode: string;
  plantProfile: string;
  onAdjustPress: () => void;
};

export default function GrowLightCard({
  lux,
  lightsOn,
  lightHours,
  lightingMode = 'manual',
  plantProfile = 'lettuce',
  onAdjustPress,
}: GrowLightCardProps) {
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme ?? 'light'];

  const profileDisplayNames: Record<string, string> = {
    lettuce: '🥬 Lettuce Profile',
    basil: '🌿 Basil Profile',
    spinach: '🌱 Spinach Profile',
    custom: '⚙️ Custom Hours',
  };

  const currentProfileName = profileDisplayNames[plantProfile.toLowerCase()] || 'Crop Profile';

  // Determine current active scheduling phase based on server time
  const currentHour = new Date().hour || new Date().getHours();
  const inActiveWindow = 6 <= currentHour < (6 + lightHours);

  // Generate status text
  let statusText = '';
  let statusIcon = '';
  let statusColor = '';

  if (lightingMode === 'auto') {
    if (inActiveWindow) {
      if (lightsOn) {
        statusText = 'Low Light Compensation Active';
        statusIcon = 'brightness-5';
        statusColor = theme.primary;
      } else {
        statusText = 'Ambient Sunlight Sufficient (Energy Saver)';
        statusIcon = 'white-balance-sunny';
        statusColor = '#22C55E';
      }
    } else {
      statusText = 'Dark Rest Phase Active (Grow Light OFF)';
      statusIcon = 'moon-waning-crescent';
      statusColor = '#38BDF8';
    }
  } else {
    statusText = lightsOn ? 'Manual Override: Light ON' : 'Manual Override: Light OFF';
    statusIcon = lightsOn ? 'power' : 'power-off';
    statusColor = lightsOn ? theme.primary : theme.icon;
  }

  return (
    <View style={[styles.card, { backgroundColor: theme.card }]}>
      <View style={styles.cardHeader}>
        <View style={styles.titleRow}>
          <MaterialCommunityIcons name="white-balance-sunny" size={22} color={lightsOn ? theme.primary : theme.icon} />
          <Text style={[styles.cardTitle, { color: theme.text }]}>Smart Grow Lighting</Text>
        </View>
        <View
          style={[
            styles.modeBadge,
            { backgroundColor: lightingMode === 'auto' ? theme.primary + '15' : theme.icon + '15' },
          ]}
        >
          <Text style={[styles.modeBadgeText, { color: lightingMode === 'auto' ? theme.primary : theme.text }]}>
            {lightingMode === 'auto' ? 'AI AUTO' : 'MANUAL'}
          </Text>
        </View>
      </View>

      {/* Grid displaying Lux and plant schedules */}
      <View style={styles.gridRow}>
        <View style={[styles.statBox, { backgroundColor: theme.background }]}>
          <Text style={[styles.statLabel, { color: theme.icon }]}>Ambient Light</Text>
          <Text style={[styles.statValue, { color: theme.text }]}>{lux} <Text style={styles.statUnit}>Lux</Text></Text>
          <Text style={[styles.statHelper, { color: lux < 250 ? theme.primary : '#22C55E' }]}>
            {lux < 250 ? 'Low Intensity' : lux > 500 ? 'High Intensity' : 'Optimal'}
          </Text>
        </View>

        <View style={[styles.statBox, { backgroundColor: theme.background }]}>
          <Text style={[styles.statLabel, { color: theme.icon }]}>Target Exposure</Text>
          <Text style={[styles.statValue, { color: theme.text }]}>{lightHours}h <Text style={styles.statUnit}>/ Day</Text></Text>
          <Text style={[styles.statHelper, { color: theme.primary }]}>{currentProfileName}</Text>
        </View>
      </View>

      {/* Glowing Status Banner */}
      <View style={[styles.statusBanner, { backgroundColor: statusColor + '10', borderColor: statusColor + '20' }]}>
        <MaterialCommunityIcons name={statusIcon as any} size={16} color={statusColor} />
        <Text style={[styles.statusBannerText, { color: statusColor }]}>{statusText}</Text>
        {lightingMode === 'auto' && inActiveWindow && lightsOn && (
          <View style={styles.pulseDot} />
        )}
      </View>

      {/* Footer Navigation Link */}
      <TouchableOpacity
        style={[styles.footerLink, { borderTopColor: theme.icon + '15' }]}
        onPress={onAdjustPress}
      >
        <Text style={[styles.footerLinkText, { color: theme.primary }]}>Configure Schedules & Crop Profiles</Text>
        <MaterialCommunityIcons name="chevron-right" size={18} color={theme.primary} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    padding: 16,
    borderRadius: 24,
    marginVertical: 8,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: 'bold',
  },
  modeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  modeBadgeText: {
    fontSize: 9,
    fontWeight: 'bold',
    letterSpacing: 0.5,
  },
  gridRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 12,
  },
  statBox: {
    flex: 1,
    padding: 12,
    borderRadius: 16,
  },
  statLabel: {
    fontSize: 10,
    fontWeight: 'bold',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 4,
  },
  statValue: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  statUnit: {
    fontSize: 11,
    fontWeight: 'normal',
  },
  statHelper: {
    fontSize: 9,
    fontWeight: 'bold',
    marginTop: 4,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 4,
  },
  statusBannerText: {
    fontSize: 11,
    fontWeight: '600',
    flex: 1,
  },
  pulseDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#EF4444',
  },
  footerLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  footerLinkText: {
    fontSize: 12,
    fontWeight: 'bold',
  },
});
