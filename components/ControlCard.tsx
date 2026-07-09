import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Switch } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

type ControlCardProps = {
  title: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  initialState?: boolean;
  onToggle?: (value: boolean) => void;
  children?: React.ReactNode;
  disabled?: boolean;
};

export default function ControlCard({ title, icon, initialState = false, onToggle, children, disabled = false }: ControlCardProps) {
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme ?? 'light'];
  const [isEnabled, setIsEnabled] = useState(initialState);

  useEffect(() => {
    setIsEnabled(initialState);
  }, [initialState]);

  const toggleSwitch = () => {
    if (disabled) return;
    const newValue = !isEnabled;
    setIsEnabled(newValue);
    if (onToggle) onToggle(newValue);
  };

  return (
    <View style={[styles.card, { backgroundColor: theme.card, opacity: disabled ? 0.85 : 1 }]}>
      <View style={styles.header}>
        <View style={styles.titleContainer}>
          <MaterialCommunityIcons name={icon} size={24} color={isEnabled ? theme.primary : theme.icon} />
          <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
        </View>
        <Switch
          trackColor={{ false: theme.background, true: theme.primary + '80' }}
          thumbColor={isEnabled ? theme.primary : theme.icon}
          onValueChange={toggleSwitch}
          value={isEnabled}
          disabled={disabled}
        />
      </View>
      {children && <View style={styles.content}>{children}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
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
    alignItems: 'center',
  },
  titleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  title: {
    fontSize: 18,
    fontWeight: 'bold',
    marginLeft: 12,
  },
  content: {
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(150, 150, 150, 0.1)',
  },
});
