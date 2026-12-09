// Privacy Policy screen (opened from Settings > Safety & Legal). It renders the data in
// src/content/privacyPolicy.js, which a test keeps identical to docs/privacy-policy.md.

import { ScrollView, StyleSheet, Text, View } from "react-native";
import { PRIVACY_POLICY } from "../src/content/privacyPolicy";

export default function PrivacyPolicyScreen() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={styles.title}>
        {PRIVACY_POLICY.title}
      </Text>
      <Text style={styles.updated}>Last updated: {PRIVACY_POLICY.updated}</Text>
      <Text style={styles.body} selectable>
        {PRIVACY_POLICY.intro}
      </Text>
      {PRIVACY_POLICY.sections.map((section) => (
        <View key={section.heading} style={styles.section}>
          <Text accessibilityRole="header" style={styles.heading}>
            {section.heading}
          </Text>
          {(section.paragraphs || []).map((paragraph) => (
            <Text key={paragraph} style={styles.body} selectable>
              {paragraph}
            </Text>
          ))}
          {(section.bullets || []).map((item) => (
            <View key={item} style={styles.bullet}>
              <Text style={styles.bulletMark}>{"\u2022"}</Text>
              <Text style={[styles.body, styles.bulletText]} selectable>
                {item}
              </Text>
            </View>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#FFFFFF" },
  content: { paddingHorizontal: 20, paddingVertical: 16, gap: 12 },
  title: { fontSize: 24, lineHeight: 32, fontWeight: "700", color: "#0F172A" },
  updated: { fontSize: 13, lineHeight: 18, color: "#64748B" },
  section: { gap: 8, marginTop: 8 },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: "600", color: "#0F172A" },
  body: { fontSize: 15, lineHeight: 22, color: "#0F172A" },
  bullet: { flexDirection: "row", gap: 8 },
  bulletMark: { fontSize: 15, lineHeight: 22, color: "#64748B" },
  bulletText: { flex: 1 },
});
