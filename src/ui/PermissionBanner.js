// Small banner for a missing reminder permission, shown above the Medications
// list. The text and action come from getReminderBanner (src/notifications).

import { Pressable, StyleSheet, Text, View } from "react-native";

/**
 * @param {{ banner: { kind: string, message?: string, actionLabel?: string, action?: string },
 *   onAction: (action: string) => void }} props
 */
export default function PermissionBanner({ banner, onAction }) {
  if (!banner || banner.kind === "none") {
    return null;
  }
  return (
    <View style={styles.banner} accessibilityRole="alert">
      <Text style={styles.message}>{banner.message}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={banner.actionLabel}
        onPress={() => onAction(banner.action)}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <Text style={styles.action}>{banner.actionLabel}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    marginHorizontal: 20,
    marginTop: 8,
    padding: 12,
    gap: 6,
    borderRadius: 12,
    backgroundColor: "#FEF5E7",
  },
  message: { fontSize: 13, lineHeight: 18, color: "#0F172A" },
  action: { fontSize: 13, lineHeight: 18, fontWeight: "600", color: "#1E7E73" },
});
