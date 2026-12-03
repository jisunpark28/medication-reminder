// It’s a one-way startup flow that initializes SQLite to version one from the DDL (Data Definition Language)
// and updates the UI state in App.js.

import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { getDatabase } from "./src/db/database";
import { toZonedTimeKey } from "./src/domain/zonedTime";

// Device check for Hermes Intl: 2026-07-01 12:00 UTC is 08:00 in Toronto (EDT)
// and 2026-12-01 12:00 UTC is 07:00 (EST).
const DEVICE_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const INTL_CHECK = [
  toZonedTimeKey(Date.UTC(2026, 6, 1, 12), "America/Toronto"),
  toZonedTimeKey(Date.UTC(2026, 11, 1, 12), "America/Toronto"),
].join(" / ");

export default function App() {
  const [dbStatus, setDbStatus] = useState("Initializing DB...");

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const db = await getDatabase();
        const row = await db.getFirstAsync("PRAGMA user_version;");
        if (active) {
          setDbStatus(`DB ready (user_version: ${row?.user_version ?? 0})`);
        }
      } catch (err) {
        if (active) {
          setDbStatus(`DB error: ${err.message}`);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  return (
    <View style={styles.container}>
      <Text>{dbStatus}</Text>
      <Text>Time zone: {DEVICE_ZONE}</Text>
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
});
