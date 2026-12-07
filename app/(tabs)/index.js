// Medications tab. The list and add/edit form come in later steps.

import { StyleSheet, Text, View } from "react-native";

export default function MedicationsScreen() {
  return (
    <View style={styles.container}>
      <Text>Medications list comes in a later step.</Text>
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
