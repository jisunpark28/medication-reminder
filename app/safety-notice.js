// Safety & Privacy Notice (opened from Settings > Safety & Legal). Same wording as the
// first-run card in the onboarding wireframe; the texts live in src/content/safetyNotice.js.

import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { DISCLAIMER, NOTICE_CARDS } from "../src/content/safetyNotice";

export default function SafetyNoticeScreen() {
  const router = useRouter();

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={styles.heading}>
        Before you start
      </Text>
      {NOTICE_CARDS.map((card) => (
        <View key={card.title} style={styles.card}>
          <Ionicons name={card.icon} size={24} color="#1E7E73" />
          <View style={styles.cardCopy}>
            <Text style={styles.cardTitle}>{card.title}</Text>
            <Text style={styles.cardBody}>{card.body}</Text>
          </View>
        </View>
      ))}
      <Text style={styles.disclaimer}>{DISCLAIMER}</Text>
      <View style={styles.trustBar}>
        <Ionicons name="lock-closed-outline" size={20} color="#047857" />
        <Text style={styles.trustText}>Stored locally on this device</Text>
      </View>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel="Privacy Policy"
        onPress={() => router.push("/privacy-policy")}
        style={styles.linkRow}
      >
        <Text style={styles.linkText}>Privacy Policy</Text>
        <Ionicons name="chevron-forward" size={20} color="#1E7E73" />
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#FFFFFF" },
  content: { paddingHorizontal: 20, paddingVertical: 16, gap: 16 },
  heading: { fontSize: 24, lineHeight: 32, fontWeight: "700", color: "#0F172A" },
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
  },
  cardCopy: { flex: 1, gap: 4 },
  cardTitle: { fontSize: 16, lineHeight: 22, fontWeight: "600", color: "#0F172A" },
  cardBody: { fontSize: 14, lineHeight: 20, color: "#64748B" },
  disclaimer: { fontSize: 13, lineHeight: 18, color: "#64748B" },
  trustBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#ECFDF5",
  },
  trustText: { fontSize: 14, lineHeight: 20, fontWeight: "600", color: "#047857" },
  linkRow: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 48 },
  linkText: { fontSize: 16, fontWeight: "600", color: "#1E7E73" },
});
