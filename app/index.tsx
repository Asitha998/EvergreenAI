import React, { useEffect, useRef } from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

export default function Index() {
  const router = useRouter();
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme ?? 'light'];
  const hasRestoredSession = useRef(false);

  useEffect(() => {
    if (hasRestoredSession.current) return;
    hasRestoredSession.current = true;

    const checkLoginStatus = async () => {
      try {
        console.log('Checking AsyncStorage for userToken...');
        const token = await AsyncStorage.getItem('userToken');
        console.log('Stored token lookup result:', token ? 'FOUND' : 'NOT_FOUND');
        router.replace(token ? '/(tabs)' : '/(auth)/onboarding');
      } catch (e) {
        console.error('Error checking login status in AsyncStorage:', e);
        router.replace('/(auth)/onboarding');
      }
    };

    checkLoginStatus();
  }, [router]);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ActivityIndicator size="large" color={theme.primary} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
