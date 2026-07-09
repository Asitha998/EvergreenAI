import React from 'react';
import { View, Text, StyleSheet, Image, ActivityIndicator, TouchableOpacity } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { API_URL } from '@/utils/api';
import ProgressBar from './ProgressBar';

type VisionCardProps = {
  canopyCoverage: number | null;
  chlorosisRatio: number | null;
  necrosisRatio: number | null;
  imageUrl: string | null;
  recommendations: string[];
  healthScore: number | null;
  loading?: boolean;
  onCapturePress?: () => void;
  capturing?: boolean;
};

export default function VisionCard({
  canopyCoverage,
  chlorosisRatio,
  necrosisRatio,
  imageUrl,
  recommendations,
  healthScore,
  loading = false,
  onCapturePress,
  capturing = false,
}: VisionCardProps) {
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme ?? 'light'];

  // Clean and construct the complete image URL
  const fullImageUrl = imageUrl
    ? `${API_URL}${imageUrl.startsWith('/') ? imageUrl : '/' + imageUrl}`
    : null;

  return (
    <View style={[styles.card, { backgroundColor: theme.card }]}>
      <View style={styles.cardHeader}>
        <View style={styles.headerTitleContainer}>
          <MaterialCommunityIcons name="eye-outline" size={24} color={theme.primary} />
          <Text style={[styles.cardTitle, { color: theme.text }]}>Plant Vision Diagnostics</Text>
        </View>
        {healthScore !== null && (
          <View style={[styles.scoreBadge, { backgroundColor: theme.primary + '15' }]}>
            <Text style={[styles.scoreLabel, { color: theme.primary }]}>Fused Health</Text>
            <Text style={[styles.scoreValue, { color: theme.primary }]}>{healthScore}%</Text>
          </View>
        )}
      </View>

      {/* Snapshot Section */}
      <View style={styles.imageContainer}>
        {loading ? (
          <View style={styles.placeholderContainer}>
            <ActivityIndicator size="large" color={theme.primary} />
            <Text style={[styles.placeholderText, { color: theme.icon, marginTop: 12 }]}>
              Analyzing snapshot...
            </Text>
          </View>
        ) : fullImageUrl ? (
          <View style={styles.snapshotWrapper}>
            <Image
              source={{ uri: fullImageUrl }}
              style={styles.snapshotImage}
              resizeMode="cover"
            />
            {/* AI HUD Focus Brackets */}
            <View style={[styles.hudCorner, styles.hudTopLeft]} />
            <View style={[styles.hudCorner, styles.hudTopRight]} />
            <View style={[styles.hudCorner, styles.hudBottomLeft]} />
            <View style={[styles.hudCorner, styles.hudBottomRight]} />
            
            {/* Active Neon Laser Scanner line */}
            <View style={styles.hudScanLine} />

            {/* Glowing Live AI Overlay tag */}
            <View style={styles.hudOverlayTag}>
              <View style={styles.hudPulseDot} />
              <Text style={styles.hudTagText}>LIVE DIAGNOSTICS ACTIVE</Text>
            </View>

          </View>
        ) : (
          <View style={[styles.placeholderContainer, { backgroundColor: theme.background }]}>
            <MaterialCommunityIcons name="camera-off-outline" size={40} color={theme.icon} />
            <Text style={[styles.placeholderText, { color: theme.text, marginTop: 8 }]}>
              No snapshots uploaded yet
            </Text>
            <Text style={[styles.placeholderSubtext, { color: theme.icon, marginBottom: 4 }]}>
              ESP32-CAM will transmit canopy photos automatically
            </Text>
          </View>
        )}
      </View>

      {/* Unified Action Capture Button below the preview */}
      {onCapturePress && (
        <TouchableOpacity
          style={[
            styles.actionCaptureButton,
            { backgroundColor: theme.primary },
            (capturing || loading) && styles.disabledButton,
          ]}
          onPress={onCapturePress}
          disabled={capturing || loading}
        >
          {capturing ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <View style={styles.actionCaptureButtonContent}>
              <MaterialCommunityIcons name="camera-iris" size={18} color="#FFFFFF" />
              <Text style={styles.actionCaptureButtonText}>
                {fullImageUrl ? 'Capture & Run AI Diagnostics' : 'Trigger Initial Snapshot'}
              </Text>
            </View>
          )}
        </TouchableOpacity>
      )}

      {/* Key Metrics Section */}
      <View style={styles.metricsContainer}>
        {/* Canopy Coverage Circular Card */}
        <View style={[styles.metricRow, { backgroundColor: theme.background }]}>
          <View style={styles.metricTextContainer}>
            <View style={styles.metricTitleRow}>
              <MaterialCommunityIcons name="leaf" size={20} color="#22C55E" />
              <Text style={[styles.metricTitle, { color: theme.text }]}>Canopy Coverage</Text>
            </View>
            <Text style={[styles.metricDescription, { color: theme.icon }]}>
              Foliage space divided by container area
            </Text>
          </View>
          <View style={styles.canopyCircleContainer}>
            <Text style={[styles.canopyPercent, { color: '#22C55E' }]}>
              {canopyCoverage !== null ? `${canopyCoverage}%` : '--'}
            </Text>
          </View>
        </View>

        {/* Chlorosis Index */}
        <View style={styles.gaugeContainer}>
          <View style={styles.gaugeHeader}>
            <View style={styles.gaugeTitleRow}>
              <MaterialCommunityIcons name="alert-decagram-outline" size={16} color={theme.warning} />
              <Text style={[styles.gaugeLabel, { color: theme.text }]}>Chlorosis Index (Yellowing)</Text>
            </View>
            <Text style={[styles.gaugePercent, { color: theme.warning }]}>
              {chlorosisRatio !== null ? `${chlorosisRatio}%` : '0%'}
            </Text>
          </View>
          <ProgressBar
            progress={chlorosisRatio !== null ? chlorosisRatio / 100 : 0}
            color={theme.warning}
          />
          {chlorosisRatio !== null && chlorosisRatio > 5 && (
            <Text style={[styles.warningText, { color: theme.warning }]}>
              ⚠️ High yellowing detected! Inspect nutrient EC and pH solution stability.
            </Text>
          )}
        </View>

        {/* Necrosis Index */}
        <View style={styles.gaugeContainer}>
          <View style={styles.gaugeHeader}>
            <View style={styles.gaugeTitleRow}>
              <MaterialCommunityIcons name="alert-octagon-outline" size={16} color={theme.danger} />
              <Text style={[styles.gaugeLabel, { color: theme.text }]}>Necrosis Index (Spots/Burns)</Text>
            </View>
            <Text style={[styles.gaugePercent, { color: theme.danger }]}>
              {necrosisRatio !== null ? `${necrosisRatio}%` : '0%'}
            </Text>
          </View>
          <ProgressBar
            progress={necrosisRatio !== null ? necrosisRatio / 100 : 0}
            color={theme.danger}
          />
          {necrosisRatio !== null && necrosisRatio > 2 && (
            <Text style={[styles.dangerText, { color: theme.danger }]}>
              🚨 Dead tissue spots detected! Inspect leaf surfaces for heat or chemical burns.
            </Text>
          )}
        </View>
      </View>

      {/* Recommendations */}
      {recommendations.length > 0 && (
        <View style={[styles.recsBox, { backgroundColor: theme.background, borderColor: theme.icon + '15' }]}>
          <View style={styles.recsHeaderRow}>
            <MaterialCommunityIcons name="lightbulb-on-outline" size={18} color={theme.primary} />
            <Text style={[styles.recsHeader, { color: theme.text }]}>AI Diagnostic Recommendations</Text>
          </View>
          {recommendations.map((rec, index) => (
            <View key={index} style={styles.recItem}>
              <MaterialCommunityIcons name="check-circle-outline" size={16} color="#22C55E" />
              <Text style={[styles.recText, { color: theme.text }]}>{rec}</Text>
            </View>
          ))}
        </View>
      )}

    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 20,
    borderRadius: 24,
    marginVertical: 12,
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
  headerTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginLeft: 8,
  },
  scoreBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    alignItems: 'center',
  },
  scoreLabel: {
    fontSize: 10,
    fontWeight: 'bold',
    textTransform: 'uppercase',
  },
  scoreValue: {
    fontSize: 14,
    fontWeight: 'bold',
  },
  imageContainer: {
    height: 200,
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 20,
    position: 'relative',
  },
  snapshotImage: {
    width: '100%',
    height: '100%',
  },
  placeholderContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  placeholderText: {
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  placeholderSubtext: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 4,
  },
  metricsContainer: {
    gap: 16,
    marginBottom: 16,
  },
  metricRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderRadius: 16,
  },
  metricTextContainer: {
    flex: 1,
  },
  metricTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  metricTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    marginLeft: 6,
  },
  metricDescription: {
    fontSize: 11,
  },
  canopyCircleContainer: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 4,
    borderColor: '#22C55E',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#22C55E10',
  },
  canopyPercent: {
    fontSize: 12,
    fontWeight: 'bold',
  },
  gaugeContainer: {
    gap: 6,
  },
  gaugeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  gaugeTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  gaugeLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 6,
  },
  gaugePercent: {
    fontSize: 12,
    fontWeight: 'bold',
  },
  warningText: {
    fontSize: 10,
    fontWeight: '500',
    marginTop: 4,
  },
  dangerText: {
    fontSize: 10,
    fontWeight: '500',
    marginTop: 4,
  },
  recsBox: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    marginTop: 12,
  },
  recsHeader: {
    fontSize: 13,
    fontWeight: 'bold',
    marginLeft: 6,
  },
  recsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  recItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 4,
    paddingRight: 12,
  },
  recText: {
    fontSize: 12,
    marginLeft: 6,
    flex: 1,
  },
  disabledButton: {
    opacity: 0.6,
  },
  snapshotWrapper: {
    width: '100%',
    height: '100%',
    position: 'relative',
    overflow: 'hidden',
  },
  hudCorner: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderColor: '#22C55E',
    borderWidth: 0,
  },
  hudTopLeft: {
    top: 12,
    left: 12,
    borderTopWidth: 3,
    borderLeftWidth: 3,
    borderTopLeftRadius: 4,
  },
  hudTopRight: {
    top: 12,
    right: 12,
    borderTopWidth: 3,
    borderRightWidth: 3,
    borderTopRightRadius: 4,
  },
  hudBottomLeft: {
    bottom: 12,
    left: 12,
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderBottomLeftRadius: 4,
  },
  hudBottomRight: {
    bottom: 12,
    right: 12,
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderBottomRightRadius: 4,
  },
  hudScanLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '40%',
    height: 2,
    backgroundColor: '#22C55E',
    opacity: 0.6,
    shadowColor: '#22C55E',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 6,
    elevation: 3,
  },
  hudOverlayTag: {
    position: 'absolute',
    top: 16,
    left: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.3)',
  },
  hudPulseDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#22C55E',
  },
  hudTagText: {
    color: '#22C55E',
    fontSize: 9,
    fontWeight: 'bold',
    letterSpacing: 0.8,
  },
  actionCaptureButton: {
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 4,
  },
  actionCaptureButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  actionCaptureButtonText: {
    color: '#FFFFFF',
    fontWeight: 'bold',
    fontSize: 14,
    letterSpacing: 0.5,
  },
});
