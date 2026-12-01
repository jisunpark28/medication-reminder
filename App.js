// It’s a one-way startup flow that initializes SQLite to version one from the DDL (Data Definition Language)
// and updates the UI state in App.js.

import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { getDatabase } from "./src/db/database";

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
