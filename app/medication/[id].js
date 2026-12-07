// Placeholder for the Edit Medication form (Figma frame 11). Built in Step 6.

import { StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";

export default function EditMedicationScreen() {
  const { id } = useLocalSearchParams();

  return (
    <View style={styles.container}>
      <Text>Edit Medication form comes in Step 6.</Text>
      <Text>Medication id: {id}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
});
