// Temporary home screen: the same status lines and reminder banner App.js showed.
// Step 2 replaces this with the tab navigation.

import { Button, StyleSheet, Text, View } from "react-native";
import { toZonedTimeKey } from "../src/domain/zonedTime";
import { useStartup } from "../src/bootstrap/startupContext";

// Device check for Hermes Intl: 2026-07-01 12:00 UTC is 08:00 in Toronto (EDT)
// and 2026-12-01 12:00 UTC is 07:00 (EST).
const INTL_CHECK = [
  toZonedTimeKey(Date.UTC(2026, 6, 1, 12), "America/Toronto"),
  toZonedTimeKey(Date.UTC(2026, 11, 1, 12), "America/Toronto"),
].join(" / ");

export default function Index() {
  const { dbStatus, syncStatus, banner, openedFrom, onBannerAction, timeZone } = useStartup();

  return (
    <View style={styles.container}>
      {banner.kind !== "none" && (
        <View style={styles.banner}>
          <Text style={styles.bannerText}>{banner.message}</Text>
          <Button title={banner.actionLabel} onPress={() => onBannerAction(banner.action)} />
        </View>
      )}
      <Text>{dbStatus}</Text>
      <Text>{syncStatus}</Text>
      {openedFrom && <Text>{openedFrom}</Text>}
      <Text>Time zone: {timeZone}</Text>
      <Text>Intl check (expect 08:00 / 07:00): {INTL_CHECK}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  banner: {
    margin: 16,
    padding: 12,
    borderRadius: 8,
    backgroundColor: "#FFF4CE",
    alignItems: "center",
  },
  bannerText: {
    marginBottom: 8,
    textAlign: "center",
  },
});