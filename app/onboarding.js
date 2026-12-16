// First-launch Safety & Privacy Notice (wireframe 01, US-01).
// Shown before the main tabs until the user taps "Agree & Continue".
// It never asks for notification permission, battery guidance, or caregiver sharing.
// Step 4 decides when this screen is the first screen. Until then it is only a route.

import { useRef, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { NOTICE_CARDS } from "../src/content/safetyNotice";
import { useStartup } from "../src/bootstrap/startupContext";
import { agreeAndContinue } from "../src/ui/onboardingAgree";

const MASCOT = require("../assets/capsule.png");

export default function OnboardingScreen() {
  const router = useRouter();
  const { onboardingService } = useStartup();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const busyRef = useRef(false);

  const onAgree = async () => {
    if (busyRef.current) {
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError(null);
    const result = await agreeAndContinue({
      accept: onboardingService ? () => onboardingService.accept() : null,
      goToToday: () => router.replace("/today"),
    });
    if (!result.ok) {
      setError(result.message);
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Image
          source={MASCOT}
          style={styles.mascot}
          resizeMode="contain"
          accessibilityRole="image"
          accessibilityLabel="Smiling capsule mascot"
        />
        <Text accessibilityRole="header" style={styles.heading}>
          Before you start
        </Text>
        {NOTICE_CARDS.map((card) => (
          <View key={card.title} style={styles.card}>
            <Text style={styles.cardTitle}>{card.title}</Text>
            <Text style={styles.cardBody}>{card.body}</Text>
          </View>
        ))}
        <Pressable
          accessibilityRole="link"
          accessibilityLabel="Privacy Policy"
          onPress={() => router.push("/privacy-policy")}
          style={styles.linkRow}
        >
          <Text style={styles.linkText}>Privacy Policy</Text>
        </Pressable>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Agree & Continue"
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={onAgree}
          style={({ pressed }) => [
            styles.primaryButton,
            pressed && styles.primaryButtonPressed,
            busy && styles.primaryButtonBusy,
          ]}
        >
          <Text style={styles.primaryButtonText}>Agree & Continue</Text>
        </Pressable>
      </ScrollView>
      <View style={styles.trustBar}>
        <Ionicons name="lock-closed-outline" size={18} color="#047857" />
        <Text style={styles.trustText}>Stored locally on this device</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#FFFFFF" },
  content: {
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 16,
    gap: 16,
    alignItems: "stretch",
  },
  mascot: { width: 140, height: 160, alignSelf: "center" },
  heading: {
    fontSize: 28,
    lineHeight: 36,
    fontWeight: "700",
    color: "#0F172A",
    textAlign: "center",
  },
  card: {
    gap: 6,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
  },
  cardTitle: { fontSize: 16, lineHeight: 22, fontWeight: "700", color: "#0F172A" },
  cardBody: { fontSize: 15, lineHeight: 22, color: "#64748B" },
  linkRow: { minHeight: 48, alignItems: "center", justifyContent: "center" },
  linkText: { fontSize: 16, fontWeight: "600", color: "#1E7E73" },
  error: { fontSize: 14, lineHeight: 20, color: "#DC2626", textAlign: "center" },
  primaryButton: {
    minHeight: 52,
    borderRadius: 12,
    backgroundColor: "#2A9D8F",
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonPressed: { backgroundColor: "#1E7E73" },
  primaryButtonBusy: { opacity: 0.6 },
  primaryButtonText: { fontSize: 17, lineHeight: 24, fontWeight: "700", color: "#FFFFFF" },
  trustBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    backgroundColor: "#ECFDF5",
  },
  trustText: { fontSize: 14, lineHeight: 20, fontWeight: "600", color: "#047857" },
});