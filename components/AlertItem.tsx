import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

type AlertItemProps = {
  message: string;
  timestamp: string;
  status: 'active' | 'resolved';
  type: 'warning' | 'danger';
};

export default function AlertItem({ message, timestamp, status, type }: AlertItemProps) {
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme ?? 'light'];

  const getAlertColor = () => {
    return type === 'danger' ? theme.danger : theme.warning;
  };

  const getIcon = () => {
    return type === 'danger' ? 'alert-circle' : 'alert';
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.card, borderLeftColor: getAlertColor() }]}>
      <View style={styles.iconContainer}>
        <MaterialCommunityIcons name={getIcon()} size={28} color={getAlertColor()} />
      </View>
      <View style={styles.content}>
        <Text style={[styles.message, { color: theme.text }]}>{message}</Text>
        <Text style={[styles.timestamp, { color: theme.icon }]}>{timestamp}</Text>
      </View>
      <View style={styles.statusContainer}>
        <Text style={[
          styles.status, 
          { color: status === 'resolved' ? theme.primary : getAlertColor() }
        ]}>
          {status.toUpperCase()}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    padding: 16,
    borderRadius: 12,
    marginHorizontal: 16,
    marginVertical: 8,
    borderLeftWidth: 4,
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    alignItems: 'center',
  },
  iconContainer: {
    marginRight: 16,
  },
  content: {
    flex: 1,
  },
  message: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
  },
  timestamp: {
    fontSize: 12,
  },
  statusContainer: {
    marginLeft: 8,
  },
  status: {
    fontSize: 12,
    fontWeight: 'bold',
  },
});
